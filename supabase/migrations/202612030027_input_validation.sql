-- NFR6: check operation-specific request fields before casting or changing application records.
create function app_private.validate_rpc_args(args jsonb, fields jsonb, required text[] default '{}')
returns void language plpgsql immutable set search_path='' as $$
declare field record; expected text; actual text; valid boolean;
begin
 if args is null or jsonb_typeof(args)<>'object' then
  perform app_private.fail('INVALID_INPUT','Expected an object.');
 end if;
 if not (args ?& required) then
  perform app_private.fail('INVALID_INPUT','Check the required fields and try again.');
 end if;
 for field in select key, value from jsonb_each(args) loop
  expected := fields->>field.key;
  if expected is null then
   perform app_private.fail('INVALID_INPUT','Remove unsupported fields and try again.');
  end if;
  actual := jsonb_typeof(field.value);
  -- A trailing question mark marks an explicitly nullable value, not an optional key.
  if right(expected,1)='?' then
   if actual='null' then continue; end if;
   expected := left(expected,-1);
  end if;
  valid := case expected
   when 'integer' then actual='number' and pg_input_is_valid(args->>field.key,'integer')
   when 'uuid' then actual='string' and pg_input_is_valid(args->>field.key,'uuid')
   when 'strings' then actual='array' and not exists (
    select 1 from jsonb_array_elements(case when actual='array' then field.value else '[]'::jsonb end) item
    where jsonb_typeof(item)<>'string'
   )
   when 'uuids' then actual='array' and not exists (
    select 1 from jsonb_array_elements(case when actual='array' then field.value else '[]'::jsonb end) item
    where jsonb_typeof(item)<>'string' or not coalesce(pg_input_is_valid(item#>>'{}','uuid'),false)
   )
   else actual=expected
  end;
  if not coalesce(valid,false) then
   perform app_private.fail('INVALID_INPUT',format('Invalid value for %s.',field.key));
  end if;
 end loop;
end $$;
revoke all on function app_private.validate_rpc_args(jsonb,jsonb,text[]) from public,anon,authenticated;

-- Supabase may attach other metadata to the account. The application validates only its own profile fields.
create or replace function app_private.new_profile() returns trigger
language plpgsql security definer set search_path='' as $$
declare meta jsonb:=coalesce(new.raw_user_meta_data,'{}'); profile_fields jsonb; chosen text;
begin
 if jsonb_typeof(meta)<>'object' then perform app_private.fail('INVALID_INPUT','Expected profile fields.'); end if;
 select coalesce(jsonb_object_agg(key,value),'{}') into profile_fields from jsonb_each(meta)
  where key in ('role','full_name','contact_number','college_program');
 perform app_private.validate_rpc_args(profile_fields,
  '{"role":"string","full_name":"string","contact_number":"string?","college_program":"string?"}',array['role','full_name']);
 chosen := profile_fields->>'role';
 insert into app_private.profiles(id,role,full_name,contact_number,college_program)
 values(new.id,chosen,trim(profile_fields->>'full_name'),nullif(trim(profile_fields->>'contact_number'),''),
  case when chosen='student' then nullif(trim(profile_fields->>'college_program'),'') end);
 return new;
end $$;

create or replace function public.tinir_read(operation text, args jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid; record_listing app_private.listings; result jsonb; campus app_private.campuses;
 page_no integer; page_size integer; min_price integer; max_price integer;
 page_fields constant jsonb:='{"page":"integer?","page_size":"integer?"}';
begin
 case operation
  when 'profile' then who:=app_private.actor(null,false);
  when 'saved_listing_status', 'saved_listings', 'student_inquiries', 'distance' then
   who:=app_private.actor();
   perform app_private.actor('student');
  when 'owner_listings', 'owner_inquiries', 'reminders' then
   who:=app_private.actor();
   perform app_private.actor('owner');
  else null;
 end case;
 case operation
  when 'listings' then
   perform app_private.validate_rpc_args(args,page_fields||'{"q":"string?","type":"string?","min_price":"integer?","max_price":"integer?","amenities":"strings"}');
  when 'listing', 'saved_listing_status' then
   perform app_private.validate_rpc_args(args,'{"id":"uuid"}',array['id']);
  when 'distance' then
   perform app_private.validate_rpc_args(args,'{"id":"uuid","campus_id":"uuid"}',array['id','campus_id']);
  when 'student_inquiries', 'owner_inquiries' then
   perform app_private.validate_rpc_args(args,page_fields||'{"listing_id":"uuid?","status":"string?"}');
  when 'owner_listings', 'saved_listings', 'reminders' then
   perform app_private.validate_rpc_args(args,page_fields);
  when 'amenities', 'campuses', 'profile' then
   perform app_private.validate_rpc_args(args,'{}');
  else perform app_private.fail('INVALID_INPUT','Unknown read operation.');
 end case;
 page_no := coalesce((args->>'page')::integer,1);
 page_size := coalesce((args->>'page_size')::integer,20);
 min_price := (args->>'min_price')::integer;
 max_price := (args->>'max_price')::integer;
 if page_no < 1 or page_no > 100000 or page_size < 1 or page_size > 50 then perform app_private.fail('INVALID_INPUT','Invalid pagination.'); end if;
 if min_price < 0 or max_price < 0 or min_price > max_price or length(coalesce(args->>'q','')) > 200 then perform app_private.fail('INVALID_INPUT','Invalid search filters.'); end if;
 if args->>'type' not in ('bedspace','room','apartment') then
  perform app_private.fail('INVALID_INPUT','Choose a valid property type.');
 end if;
 if args->>'status' not in ('pending','accepted','rejected') then
  perform app_private.fail('INVALID_INPUT','Choose a valid inquiry decision.');
 end if;
 if operation='amenities' then
   return coalesce((select jsonb_agg(to_jsonb(a) order by a.name) from app_private.amenities a),'[]'::jsonb);
 elsif operation='campuses' then
   return coalesce((select jsonb_agg(to_jsonb(c) order by c.name) from app_private.campuses c),'[]'::jsonb);
 elsif operation='listings' then
   select coalesce(jsonb_agg(app_private.listing_json(x)),'[]'::jsonb) into result from (
    select * from app_private.listings l where l.status='published'
     and (args->>'type' is null or l.property_type=args->>'type')
     and (min_price is null or l.price_visible and l.price_amount>=min_price)
     and (max_price is null or l.price_visible and l.price_amount<=max_price)
     and (nullif(args->>'q','') is null or position(lower(args->>'q') in lower(concat_ws(' ',l.title,l.address,l.area))) > 0)
     and not exists(select 1 from jsonb_array_elements_text(coalesce(args->'amenities','[]'::jsonb)) wanted(name)
       where not exists(select 1 from app_private.listing_amenities la join app_private.amenities a on a.id=la.amenity_id where la.listing_id=l.id and a.name=wanted.name))
    order by l.created_at desc,l.id limit page_size offset (page_no-1)*page_size
   ) x;
   return jsonb_build_object('items',result,'page',page_no,'page_size',page_size);
 elsif operation='listing' then
   select * into record_listing from app_private.listings where id=(args->>'id')::uuid and status='published';
   if record_listing.id is null then perform app_private.fail('NOT_FOUND','Listing not found.'); end if;
   return app_private.listing_json(record_listing,false,true);
 elsif operation='profile' then
   return (select to_jsonb(p)||jsonb_build_object('email',u.email,'email_verified',u.email_confirmed_at is not null)
     from app_private.profiles p join auth.users u on u.id=p.id where p.id=who);
 end if;
 if operation='owner_listings' then
   select coalesce(jsonb_agg(app_private.listing_json(x,true)),'[]'::jsonb) into result from (
     select * from app_private.listings where owner_id=who order by created_at desc,id limit page_size offset (page_no-1)*page_size) x;
 elsif operation='saved_listing_status' then
   select * into record_listing from app_private.listings where id=(args->>'id')::uuid and status='published';
   if record_listing.id is null then perform app_private.fail('NOT_FOUND','Listing not found.'); end if;
   return jsonb_build_object('saved',exists(
     select 1 from app_private.saved_listings where student_id=who and listing_id=record_listing.id
   ));
 elsif operation='saved_listings' then
   select coalesce(jsonb_agg(app_private.listing_json(x)),'[]'::jsonb) into result from (
     select l.* from app_private.listings l join app_private.saved_listings s on s.listing_id=l.id
     where s.student_id=who and l.status='published' order by s.created_at desc,l.id limit page_size offset (page_no-1)*page_size) x;
 elsif operation in ('student_inquiries','owner_inquiries') then
   select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into result from (
    select i.*,l.title as listing_title from app_private.inquiries i join app_private.listings l on l.id=i.listing_id
     where (case when operation='student_inquiries' then i.student_id=who else l.owner_id=who end)
      and (args->>'listing_id' is null or i.listing_id=(args->>'listing_id')::uuid)
      and (args->>'status' is null or i.status=args->>'status')
    order by i.created_at desc,i.id limit page_size offset (page_no-1)*page_size) x;
 elsif operation='reminders' then
   select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into result from (
    select r.*,l.title from app_private.listing_reminders r join app_private.listings l on l.id=r.listing_id
     where l.owner_id=who and l.status='published' and r.dismissed_at is null
      and exists(select 1 from app_private.semesters s where s.id=r.semester_id and now()>=s.starts_at and now()<s.ends_at)
    order by r.created_at desc,r.listing_id limit page_size offset (page_no-1)*page_size) x;
 elsif operation='distance' then
   select * into record_listing from app_private.listings where id=(args->>'id')::uuid and status='published';
   if record_listing.id is null then perform app_private.fail('NOT_FOUND','Listing not found.'); end if;
   select * into campus from app_private.campuses where id=(args->>'campus_id')::uuid;
   if campus.id is null then return jsonb_build_object('distance_km',null,'reason','CAMPUS_NOT_CONFIGURED','method','straight_line'); end if;
   return jsonb_build_object('campus_id',campus.id,'distance_km',app_private.distance_km(record_listing.latitude,record_listing.longitude,campus.latitude,campus.longitude),'method','straight_line');
 else perform app_private.fail('INVALID_INPUT','Unknown read operation.');
 end if;
 return jsonb_build_object('items',result,'page',page_no,'page_size',page_size);
exception
 when sqlstate 'P0001' then raise;
 when others then perform app_private.fail('REQUEST_FAILED','The operation could not be completed. Try again.');
end $$;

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
