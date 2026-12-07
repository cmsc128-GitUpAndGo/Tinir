-- FR9, FR10: photo order. The first photo is the cover. New photos go after the others, removing one closes
-- the gap, and owners can rearrange a listing's photos with reorder_photos.

-- Moving photos swaps positions, so the one-photo-per-position rule is checked when the change is complete.
do $$
declare constraint_name text;
begin
 select c.conname into constraint_name from pg_constraint c
  where c.conrelid='app_private.listing_photos'::regclass and c.contype='u'
   and (select array_agg(a.attname::text order by a.attname) from pg_attribute a
        where a.attrelid=c.conrelid and a.attnum=any(c.conkey))=array['listing_id','sort_order'];
 if constraint_name is not null then
  execute format('alter table app_private.listing_photos drop constraint %I',constraint_name);
 end if;
end $$;
alter table app_private.listing_photos add constraint listing_photos_listing_sort_order_key
 unique(listing_id,sort_order) deferrable initially deferred;

-- Numbers a listing's photos 0, 1, 2, … in their current order, closing gaps left by removed photos.
create function app_private.compact_photos(target uuid) returns void
language sql set search_path='' as $$
 update app_private.listing_photos p set sort_order=r.n from (
  select x.id,(row_number() over (order by x.sort_order,x.created_at,x.id)-1)::smallint n
  from app_private.listing_photos x where x.listing_id=target
 ) r where p.id=r.id and p.sort_order<>r.n;
$$;
revoke all on function app_private.compact_photos(uuid) from public,anon,authenticated;

-- Existing listings may already have gaps.
select app_private.compact_photos(id) from app_private.listings;

create or replace function public.tinir_write(operation text, args jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=app_private.actor(); l app_private.listings; inquiry app_private.inquiries; result_id uuid; a uuid;
 listing_fields constant jsonb:='{
  "title":"string","property_type":"string","address":"string","description":"string","area":"string",
  "house_rules":"string","latitude":"number?","longitude":"number?","price_amount":"integer?",
  "price_visible":"boolean","price_period":"string","available_slots":"integer?",
  "availability_status":"string","amenity_ids":"uuids"
 }';
begin
 perform app_private.take_limit(case when operation='send_inquiry' then 'inquiry' else 'mutation' end,
   case when operation='send_inquiry' then 10 else 30 end);
 begin
 if operation in ('create_listing','update_listing','publish_listing','archive_listing','reconfirm_listing') then
  perform app_private.actor('owner');
  case operation
   when 'create_listing' then
    perform app_private.validate_rpc_args(args,listing_fields,array['title','property_type','address']);
   when 'update_listing' then
    perform app_private.validate_rpc_args(args,listing_fields||'{"id":"uuid"}',array['id']);
   else
    perform app_private.validate_rpc_args(args,'{"id":"uuid"}',array['id']);
  end case;
  if abs((args->>'latitude')::numeric)>90 or abs((args->>'longitude')::numeric)>180 then
   perform app_private.fail('INVALID_INPUT','Latitude must be within ±90° and longitude within ±180°.');
  end if;
  if operation='create_listing' then
   insert into app_private.listings(owner_id,title,property_type,address) values(who,args->>'title',args->>'property_type',args->>'address') returning * into l;
  else l:=app_private.owned_listing((args->>'id')::uuid); end if;
  if operation in ('create_listing','update_listing') then
   if l.status='archived' then perform app_private.fail('INVALID_INPUT','Archived listings cannot be edited.'); end if;
   update app_private.listings set
    title=case when args?'title' then args->>'title' else title end,
    property_type=case when args?'property_type' then args->>'property_type' else property_type end,
    address=case when args?'address' then args->>'address' else address end,
    description=case when args?'description' then args->>'description' else description end,
    area=case when args?'area' then args->>'area' else area end,
    house_rules=case when args?'house_rules' then args->>'house_rules' else house_rules end,
    latitude=case when args?'latitude' then (args->>'latitude')::numeric else latitude end,
    longitude=case when args?'longitude' then (args->>'longitude')::numeric else longitude end,
    price_amount=case when args?'price_amount' then (args->>'price_amount')::integer else price_amount end,
    price_visible=case when args?'price_visible' then (args->>'price_visible')::boolean else price_visible end,
    price_period=case when args?'price_period' then args->>'price_period' else price_period end,
    available_slots=case when args?'available_slots' then (args->>'available_slots')::integer else available_slots end,
    availability_status=case when args?'availability_status' then args->>'availability_status' else availability_status end
    where id=l.id returning * into l;
   if args?'amenity_ids' then
    delete from app_private.listing_amenities where listing_id=l.id;
    for a in select value::uuid from jsonb_array_elements_text(args->'amenity_ids') loop
      insert into app_private.listing_amenities values(l.id,a) on conflict do nothing;
    end loop;
   end if;
  elsif operation='publish_listing' then
   if l.status <> 'draft' then perform app_private.fail('INVALID_INPUT','Only a draft can be published.'); end if;
   if not exists(select 1 from app_private.listing_photos where listing_id=l.id and state='ready') then perform app_private.fail('INVALID_INPUT','Upload at least one photo before publishing.'); end if;
   update app_private.listings set status='published',last_confirmed_at=now() where id=l.id returning * into l;
  elsif operation='archive_listing' then
   update app_private.listings set status='archived' where id=l.id returning * into l;
  elsif operation='reconfirm_listing' then
   if l.status<>'published' then perform app_private.fail('INVALID_INPUT','Only a published listing can be reconfirmed.'); end if;
   update app_private.listings set last_confirmed_at=now() where id=l.id returning * into l;
   update app_private.listing_reminders set dismissed_at=now() where listing_id=l.id and dismissed_at is null;
  end if;
  return app_private.listing_json(l,true);
 elsif operation='reorder_photos' then
  perform app_private.actor('owner');
  perform app_private.validate_rpc_args(args,'{"id":"uuid","photo_ids":"uuids"}',array['id','photo_ids']);
  l:=app_private.owned_listing((args->>'id')::uuid);
  if l.status='archived' then perform app_private.fail('INVALID_INPUT','Archived listings cannot be edited.'); end if;
  -- owned_listing locks the listing, as uploads do, so no photo arrives while the order changes.
  perform 1 from app_private.listing_photos where listing_id=l.id for update;
  -- The new order names every ready photo exactly once; photos still uploading keep their places after them.
  if (select count(*) from jsonb_array_elements_text(args->'photo_ids'))
     <> (select count(distinct v::uuid) from jsonb_array_elements_text(args->'photo_ids') v)
   or (select count(distinct v::uuid) from jsonb_array_elements_text(args->'photo_ids') v)
     <> (select count(*) from app_private.listing_photos where listing_id=l.id and state='ready')
   or exists(select 1 from jsonb_array_elements_text(args->'photo_ids') v where not exists(
     select 1 from app_private.listing_photos p where p.listing_id=l.id and p.state='ready' and p.id=v::uuid)) then
   perform app_private.fail('INVALID_INPUT','Include each photo once and try again.');
  end if;
  update app_private.listing_photos p set sort_order=r.n from (
   select o.id,(row_number() over (order by o.rank)-1)::smallint n from (
    select t.v::uuid id,t.ord rank from jsonb_array_elements_text(args->'photo_ids') with ordinality as t(v,ord)
    union all
    select x.id,100+x.sort_order from app_private.listing_photos x where x.listing_id=l.id and x.state='pending'
   ) o
  ) r where p.id=r.id and p.sort_order<>r.n;
  update app_private.listings set updated_at=now() where id=l.id returning * into l;
  return app_private.listing_json(l,true);
 elsif operation='send_inquiry' then
  perform app_private.actor('student');
  perform app_private.validate_rpc_args(args,'{"listing_id":"uuid","type":"string","message":"string?"}',array['listing_id','type']);
  if length(args->>'message')>4000 then
   perform app_private.fail('INVALID_INPUT','Keep the inquiry message within 4,000 characters.');
  end if;
  select * into l from app_private.listings where id=(args->>'listing_id')::uuid and status='published' for share;
  if l.id is null then perform app_private.fail('NOT_FOUND','Listing not found.'); end if;
  -- Serialize duplicate interest requests per user; second retry returns the existing record.
  perform pg_advisory_xact_lock(hashtextextended(who::text,0));
  if args->>'type'='interest' then
   select id into result_id from app_private.inquiries where listing_id=l.id and student_id=who and type='interest' and status='pending';
   if result_id is not null then return jsonb_build_object('id',result_id); end if;
  end if;
  insert into app_private.inquiries(listing_id,student_id,type,message) values(l.id,who,args->>'type',args->>'message') returning id into result_id;
  return jsonb_build_object('id',result_id);
 elsif operation='update_inquiry' then
  perform app_private.actor('owner');
  perform app_private.validate_rpc_args(args,'{"id":"uuid","status":"string","mark_read":"boolean"}',array['id']);
  select * into inquiry from app_private.inquiries where id=(args->>'id')::uuid for update;
  if inquiry.id is null then perform app_private.fail('NOT_FOUND','Inquiry not found.'); end if;
  l:=app_private.owned_listing(inquiry.listing_id);
  if args?'status' then
   if args->>'status' not in ('pending','accepted','rejected') or args->>'status' is null then perform app_private.fail('INVALID_INPUT','Invalid decision.'); end if;
   if inquiry.status<>'pending' and args->>'status'<>inquiry.status and args->>'status'<>'pending' then perform app_private.fail('INVALID_INPUT','Return the decision to Pending before changing it.'); end if;
  end if;
  update app_private.inquiries set status=coalesce(args->>'status',status),
   status_updated_at=case when args?'status' then now() else status_updated_at end,
   read_at=case when coalesce((args->>'mark_read')::boolean,false) then coalesce(read_at,now()) else read_at end
   where id=inquiry.id returning * into inquiry;
  return to_jsonb(inquiry);
 elsif operation='save_listing' then
  perform app_private.actor('student');
  perform app_private.validate_rpc_args(args,'{"id":"uuid","saved":"boolean?"}',array['id']);
  if coalesce((args->>'saved')::boolean,true) then
   perform 1 from app_private.listings where id=(args->>'id')::uuid and status='published' for share;
   if not found then perform app_private.fail('NOT_FOUND','Listing not found.'); end if;
   insert into app_private.saved_listings values(who,(args->>'id')::uuid,now()) on conflict do nothing;
  else delete from app_private.saved_listings where student_id=who and listing_id=(args->>'id')::uuid; end if;
  return jsonb_build_object('saved',coalesce((args->>'saved')::boolean,true));
 else perform app_private.fail('INVALID_INPUT','Unknown write operation.'); end if;
 exception when others then return app_private.rpc_error(SQLSTATE,SQLERRM);
 end;
end $$;

create or replace function public.tinir_media(operation text, actor_id uuid, args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare l app_private.listings; photo app_private.listing_photos; photo_id uuid; slot smallint;
begin
 if operation='read' then
  select p.* into photo from app_private.listing_photos p join app_private.listings x on x.id=p.listing_id
   where p.id=(args->>'id')::uuid and p.state='ready' and (x.status='published' or x.owner_id=actor_id);
  if photo.id is null then perform app_private.fail('NOT_FOUND','Photo not found.'); end if;
  return jsonb_build_object('storage_key',photo.storage_key);
 end if;
 perform app_private.require_actor(actor_id,'owner');
 if operation='reserve' then perform app_private.consume_limit(actor_id,'upload',10); end if;
 begin
 select * into l from app_private.listings where id=(args->>'listing_id')::uuid and owner_id=actor_id for update;
 if l.id is null then perform app_private.fail('NOT_FOUND','Listing not found.'); end if;
 if operation='cleanup' then
  return coalesce((select jsonb_agg(to_jsonb(x)) from (
   select storage_key from app_private.photo_cleanup where listing_id=l.id order by created_at,storage_key limit 50
  ) x),'[]'::jsonb);
 elsif operation='cleanup_done' then
  delete from app_private.photo_cleanup where listing_id=l.id and storage_key in (select jsonb_array_elements_text(args->'storage_keys'));
  return jsonb_build_object('cleaned',true);
 elsif operation='reserve' then
  if l.status='archived' then perform app_private.fail('INVALID_INPUT','Archived listings cannot receive photos.'); end if;
  -- Deletion queues expired object keys durably for retryable Storage cleanup.
  delete from app_private.listing_photos where listing_id=l.id and state='pending' and created_at<now()-interval '10 minutes';
  perform app_private.compact_photos(l.id);
  -- A new photo goes after the others, so it never takes the cover's place.
  select count(*)::smallint into slot from app_private.listing_photos where listing_id=l.id;
  if slot>9 then perform app_private.fail('INVALID_INPUT','A listing can have at most 10 photos.'); end if;
  photo_id:=gen_random_uuid();
  insert into app_private.listing_photos(id,listing_id,storage_key,sort_order) values(photo_id,l.id,l.id::text||'/'||photo_id::text||'.webp',slot) returning * into photo;
 elsif operation in ('finalize','cancel','delete') then
  select * into photo from app_private.listing_photos where id=(args->>'id')::uuid and listing_id=l.id for update;
  if photo.id is null then perform app_private.fail('NOT_FOUND','Photo not found.'); end if;
  if operation='finalize' then
   if l.status='archived' then perform app_private.fail('INVALID_INPUT','Listing was archived during upload.'); end if;
   update app_private.listing_photos set state='ready' where id=photo.id;
   update app_private.listings set updated_at=now() where id=l.id;
  else
   if photo.state='ready' and l.status='published' and (select count(*) from app_private.listing_photos where listing_id=l.id and state='ready')<=1 then
     perform app_private.fail('INVALID_INPUT','A published listing needs at least one photo.'); end if;
   delete from app_private.listing_photos where id=photo.id;
   perform app_private.compact_photos(l.id);
   update app_private.listings set updated_at=now() where id=l.id;
  end if;
 else perform app_private.fail('INVALID_INPUT','Unknown media operation.'); end if;
 return to_jsonb(photo);
 exception when others then return app_private.rpc_error(SQLSTATE,SQLERRM);
 end;
end $$;
