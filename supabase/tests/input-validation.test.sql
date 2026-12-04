begin;
create extension if not exists pgtap with schema extensions;
set search_path=public,extensions;
select plan(17);

select ok(not has_function_privilege('authenticated','app_private.validate_rpc_args(jsonb,jsonb,text[])','EXECUTE'),
 'Request validator is private');
select throws_ok($$select public.tinir_read('listings','{"page":"first"}')$$,'P0001',
 '{"code": "INVALID_INPUT", "message": "Invalid value for page."}','A nonnumeric page returns a safe field error');
select throws_ok($$select public.tinir_read('listings','{"amenities":[5]}')$$,'P0001',
 '{"code": "INVALID_INPUT", "message": "Invalid value for amenities."}','Amenities must be text values');
select throws_ok($$select public.tinir_read('listings','{"type":"other"}')$$,'P0001',
 '{"code": "INVALID_INPUT", "message": "Choose a valid property type."}','An unknown property type is rejected');
select throws_ok($$select public.tinir_read('listing','{"id":"invalid-id"}')$$,'P0001',
 '{"code": "INVALID_INPUT", "message": "Invalid value for id."}','A malformed listing identifier returns a safe field error');
select throws_ok($$select public.tinir_read('listings','{"page_size":51}')$$,'P0001',
 '{"code": "INVALID_INPUT", "message": "Invalid pagination."}','Pagination bounds are enforced');
select is(public.tinir_read('listings','{"page":1,"amenities":["Wi-Fi"],"min_price":null}')->>'page','1',
 'Valid list filters retain their response shape');
select throws_ok($$select public.tinir_read('distance','{}')$$,'P0001',
 '{"code": "UNAUTHENTICATED", "message": "Please log in."}','Guest distance access requires login before validation');
select throws_ok($$select public.tinir_read('saved_listing_status','{}')$$,'P0001',
 '{"code": "UNAUTHENTICATED", "message": "Please log in."}','Guest bookmark access requires login before validation');
select throws_ok($$insert into auth.users(id,email,raw_user_meta_data)
 values(gen_random_uuid(),'invalid-validation-fixture@example.test','{"role":"student","full_name":{"name":"Student"}}')$$,'P0001',
 '{"code": "INVALID_INPUT", "message": "Invalid value for full_name."}', 'Registration validates the profile name type');

create temporary table input_owner (id uuid default gen_random_uuid());
insert into input_owner default values;
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
 select id,id::text||'@example.test',now(),'{"role":"owner","full_name":"Validation fixture","contact_number":"09000000000","email_verified":true}'
 from input_owner;
insert into auth.sessions(id,user_id) select gen_random_uuid(),id from input_owner;
select set_config('request.jwt.claims',jsonb_build_object('sub',s.user_id,'session_id',s.id)::text,true)
 from auth.sessions s join input_owner f on f.id=s.user_id;

select throws_ok($$select public.tinir_read('saved_listing_status','{}')$$,'P0001',
 '{"code": "FORBIDDEN", "message": "This action is not available for your role."}','Protected reads check the role before validation');
select is(public.tinir_write('create_listing','{"title":"Sample room","property_type":"room","address":"Test","price_visible":"false"}')->'error'->>'message',
 'Invalid value for price_visible.','String values cannot stand in for JSON booleans');
select is(public.tinir_write('create_listing','{"title":"Sample room","property_type":"room","address":"Test","latitude":90.0000001}')->'error'->>'code',
 'INVALID_INPUT','Coordinates are checked before database rounding');
select is(public.tinir_write('create_listing','{"title":"Sample room","property_type":"room","address":"Test","status":"published"}')->'error'->>'message',
 'Remove unsupported fields and try again.','The client cannot submit a lifecycle state when creating a listing');
select is((select count(*) from app_private.listings where owner_id=auth.uid()),0::bigint,
 'Invalid writes leave no listing records');
select is(public.tinir_write('create_listing',jsonb_build_object('title','Owner''s <room>','property_type','room','address','Test','latitude',null))->>'title',
 'Owner''s <room>','Valid listing text is stored literally, including punctuation and angle brackets');
select is((select full_name from app_private.profiles where id=auth.uid()),'Validation fixture',
 'Provider metadata does not interfere with a valid application profile');
select * from finish();
rollback;
