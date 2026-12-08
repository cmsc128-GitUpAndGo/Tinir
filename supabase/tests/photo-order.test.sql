begin;
create extension if not exists pgtap with schema extensions;
set search_path=public,extensions;
select plan(21);

create temporary table order_fixtures (name text primary key, id uuid default gen_random_uuid());
insert into order_fixtures(name) values('owner'),('other'),('student'),('listing'),('other_listing');
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
 select id,id::text||'@example.test',now(),jsonb_build_object('role',case when name='student' then 'student' else 'owner' end,'full_name','Photo order fixture','contact_number','09000000000')
 from order_fixtures where name in ('owner','other','student');
insert into auth.sessions(id,user_id) select gen_random_uuid(),id from order_fixtures where name in ('owner','other','student');
create function pg_temp.login_as(fixture text) returns text language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('sub',s.user_id,'session_id',s.id)::text,true)
 from auth.sessions s join order_fixtures f on f.id=s.user_id where f.name=fixture
$$;
select pg_temp.login_as('owner');

insert into app_private.listings(id,owner_id,title,property_type,address)
 select id,auth.uid(),'Photo order fixture','room','Synthetic address' from order_fixtures where name='listing';

-- Uploads photos a, b, c, d in that order.
create temporary table order_photos (name text primary key, id uuid);
create function pg_temp.upload(photo_name text) returns void language plpgsql as $$
declare listing uuid:=(select id from order_fixtures where name='listing'); reserved jsonb;
begin
 reserved:=public.tinir_media('reserve',auth.uid(),jsonb_build_object('listing_id',listing));
 perform public.tinir_media('finalize',auth.uid(),jsonb_build_object('listing_id',listing,'id',reserved->>'id'));
 insert into order_photos values(photo_name,(reserved->>'id')::uuid);
end $$;
select pg_temp.upload('a');
select pg_temp.upload('b');
select pg_temp.upload('c');
select pg_temp.upload('d');

create function pg_temp.photo_order() returns text language sql as $$
 select string_agg(o.name,'' order by p.sort_order) from app_private.listing_photos p join order_photos o on o.id=p.id
 where p.listing_id=(select id from order_fixtures where name='listing')
$$;
create function pg_temp.ids(names text) returns jsonb language sql as $$
 select jsonb_agg(o.id order by position(o.name in names)) from order_photos o where position(o.name in names)>0
$$;
create function pg_temp.reorder(photo_ids jsonb) returns jsonb language sql as $$
 select public.tinir_write('reorder_photos',jsonb_build_object('id',(select id from order_fixtures where name='listing'),'photo_ids',photo_ids))
$$;

select is(pg_temp.photo_order(),'abcd','Photos keep the order they were uploaded in');

select public.tinir_media('delete',auth.uid(),jsonb_build_object('listing_id',(select id from order_fixtures where name='listing'),'id',(select id from order_photos where name='a')));
select is(pg_temp.photo_order(),'bcd','Removing the cover closes the gap, so the next photo becomes the cover');
select is((select array_agg(sort_order order by sort_order) from app_private.listing_photos where listing_id=(select id from order_fixtures where name='listing')),
 array[0,1,2]::smallint[],'Positions stay numbered from 0 with no gaps');

select pg_temp.upload('e');
select is(pg_temp.photo_order(),'bcde','A new photo goes after the others instead of taking the cover''s place');

select is(jsonb_path_query_array(pg_temp.reorder(pg_temp.ids('dbce'))->'photos','$[*].id'),pg_temp.ids('dbce'),'Reordering returns the photos in the new order');
select is(pg_temp.photo_order(),'dbce','The new order is stored, with the chosen photo as the cover');
select lives_ok('set constraints all immediate','Swapping positions leaves one photo per position');
set constraints all deferred;

select is(pg_temp.reorder(pg_temp.ids('dbc'))->'error'->>'code','INVALID_INPUT','The new order must include every photo');
select is(pg_temp.reorder(pg_temp.ids('dbce')||pg_temp.ids('d'))->'error'->>'code','INVALID_INPUT','A photo can''t be listed twice');
select is(pg_temp.reorder(pg_temp.ids('dbc')||jsonb_build_array(gen_random_uuid()))->'error'->>'code','INVALID_INPUT','Photos from elsewhere are refused');

select pg_temp.login_as('other');
select is(pg_temp.reorder(pg_temp.ids('bcde'))->'error'->>'code','NOT_FOUND','Only the listing''s owner can reorder its photos');
select pg_temp.login_as('student');
select is(pg_temp.reorder(pg_temp.ids('bcde'))->'error'->>'code','FORBIDDEN','Students cannot reorder photos');
select pg_temp.login_as('owner');
update auth.users set email_confirmed_at=null where id=(select id from order_fixtures where name='owner');
select throws_ok($$select pg_temp.reorder(pg_temp.ids('bcde'))$$,'P0001','{"code": "EMAIL_UNVERIFIED", "message": "Verify your email before continuing."}','Unverified owners cannot reorder photos');
update auth.users set email_confirmed_at=now() where id=(select id from order_fixtures where name='owner');

-- A ready photo from another listing owned by the same owner is still refused.
insert into app_private.listings(id,owner_id,title,property_type,address)
 select id,auth.uid(),'Other photo order fixture','room','Synthetic address' from order_fixtures where name='other_listing';
insert into order_fixtures(name,id)
 select 'foreign_photo',(public.tinir_media('reserve',auth.uid(),jsonb_build_object('listing_id',(select id from order_fixtures where name='other_listing')))->>'id')::uuid;
select public.tinir_media('finalize',auth.uid(),jsonb_build_object('listing_id',(select id from order_fixtures where name='other_listing'),'id',(select id from order_fixtures where name='foreign_photo')));
select is(pg_temp.reorder(pg_temp.ids('dbc')||jsonb_build_array((select id from order_fixtures where name='foreign_photo')))->'error'->>'code','INVALID_INPUT','Ready photos from another listing are refused');
select is(pg_temp.photo_order(),'dbce','Refused requests leave the order unchanged');

-- Pending uploads stay after ready photos and cannot be named in reorder_photos.
insert into order_photos(name,id)
 select 'p',(public.tinir_media('reserve',auth.uid(),jsonb_build_object('listing_id',(select id from order_fixtures where name='listing')))->>'id')::uuid;
select is(pg_temp.reorder(pg_temp.ids('dbcep'))->'error'->>'code','INVALID_INPUT','Pending photos cannot be included in reorder_photos');
select is(jsonb_path_query_array(pg_temp.reorder(pg_temp.ids('ebcd'))->'photos','$[*].id'),pg_temp.ids('ebcd'),'Reordering ready photos succeeds while a pending upload exists');
select is(pg_temp.photo_order(),'ebcdp','Pending photos stay after ready photos when reordering');

-- Archived listings reject photo reorders and deletes, while cancel can still release a pending upload.
select public.tinir_write('archive_listing',jsonb_build_object('id',(select id from order_fixtures where name='listing')));
select is(pg_temp.reorder(pg_temp.ids('dbce'))->'error'->>'code','INVALID_INPUT','Archived listings cannot have their photos reordered');
select is(public.tinir_media('delete',auth.uid(),jsonb_build_object('listing_id',(select id from order_fixtures where name='listing'),'id',(select id from order_photos where name='e')))->'error'->>'code','INVALID_INPUT','Archived listings cannot have photos deleted');
select is(public.tinir_media('cancel',auth.uid(),jsonb_build_object('listing_id',(select id from order_fixtures where name='listing'),'id',(select id from order_photos where name='p')))->>'state','pending','Pending uploads can still be cancelled after a listing is archived');

select * from finish();
rollback;
