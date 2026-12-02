begin;
create extension if not exists pgtap with schema extensions;
set search_path=public,extensions;
select plan(10);

create temporary table reminder_fixtures (name text primary key, id uuid default gen_random_uuid());
insert into reminder_fixtures(name)
values ('owner'),('other-owner'),('listing'),('draft'),('first-semester'),('next-semester');

insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
 select id,id::text||'@example.test',now(),
        '{"role":"owner","full_name":"Reminder fixture","contact_number":"09000000000"}'::jsonb
 from reminder_fixtures where name in ('owner','other-owner');
insert into auth.sessions(id,user_id)
 select gen_random_uuid(),id from reminder_fixtures where name in ('owner','other-owner');

create function pg_temp.login_for_reminders(fixture text) returns text language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('sub',s.user_id,'session_id',s.id)::text,true)
 from auth.sessions s join reminder_fixtures f on f.id=s.user_id where f.name=fixture
$$;

insert into app_private.listings(id,owner_id,title,property_type,address,latitude,longitude,
                                 status,price_amount,last_confirmed_at)
 select f.id,o.id,'Reminder fixture','room','Synthetic address',10,120,
        case when f.name='draft' then 'draft' else 'published' end,100000,now()-interval '2 days'
 from reminder_fixtures f cross join reminder_fixtures o
 where f.name in ('listing','draft') and o.name='owner';

insert into app_private.semesters(id,starts_at,ends_at)
 select id::text,now()-interval '1 day',now()+interval '10 days'
 from reminder_fixtures where name='first-semester';

select pg_temp.login_for_reminders('owner');
select public.tinir_write('update_listing',jsonb_build_object(
 'id',(select id from reminder_fixtures where name='listing'),'price_amount',150000));
select is((select last_confirmed_at from app_private.listings where id=(select id from reminder_fixtures where name='listing')),
          now()-interval '2 days','Changing the price does not reconfirm availability');

select app_private.generate_reminders();
select app_private.generate_reminders();
select is((select count(*) from app_private.listing_reminders
 where listing_id=(select id from reminder_fixtures where name='listing')
 and semester_id=(select id::text from reminder_fixtures where name='first-semester')),
 1::bigint,'Retrying generation produces one reminder for the published listing');
select is((select count(*) from app_private.listing_reminders
 where listing_id=(select id from reminder_fixtures where name='draft')),
 0::bigint,'Draft listings receive no reminders');

select ok(exists(select 1 from jsonb_array_elements(public.tinir_read('reminders','{}')->'items') r
 where r->>'semester_id'=(select id::text from reminder_fixtures where name='first-semester')),
 'The owner sees their reminder');

select pg_temp.login_for_reminders('other-owner');
select is(jsonb_array_length(public.tinir_read('reminders','{}')->'items'),0,'Other owners cannot see the reminder');
select is(public.tinir_write('reconfirm_listing',jsonb_build_object('id',(select id from reminder_fixtures where name='listing')))
 ->'error'->>'code','NOT_FOUND','Other owners cannot reconfirm the listing');

select pg_temp.login_for_reminders('owner');
select public.tinir_write('reconfirm_listing',jsonb_build_object('id',(select id from reminder_fixtures where name='listing')));
select is((select last_confirmed_at from app_private.listings where id=(select id from reminder_fixtures where name='listing')),
 now(),'Reconfirmation records the current time');
select is((select price_amount from app_private.listings where id=(select id from reminder_fixtures where name='listing')),
 150000,'Reconfirmation preserves the price');
select app_private.generate_reminders();
select ok(not exists(select 1 from jsonb_array_elements(public.tinir_read('reminders','{}')->'items') r
 where r->>'semester_id'=(select id::text from reminder_fixtures where name='first-semester')),
 'Reconfirmation dismisses the current reminder even after generation retries');

-- Move the confirmation and semester dates back to simulate entering the next semester.
update app_private.listings set last_confirmed_at=last_confirmed_at-interval '20 days'
 where id=(select id from reminder_fixtures where name='listing');
update app_private.semesters set starts_at=starts_at-interval '30 days',ends_at=ends_at-interval '20 days'
 where id=(select id::text from reminder_fixtures where name='first-semester');
insert into app_private.semesters(id,starts_at,ends_at)
 select id::text,now()-interval '1 day',now()+interval '10 days'
 from reminder_fixtures where name='next-semester';
select app_private.generate_reminders();
select ok(exists(select 1 from jsonb_array_elements(public.tinir_read('reminders','{}')->'items') r
 where r->>'semester_id'=(select id::text from reminder_fixtures where name='next-semester')),
 'The same listing receives a fresh reminder in the next semester');

select * from finish();
rollback;
