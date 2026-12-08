-- NFR5: archived listings cannot have photos deleted, while cancel remains allowed so an in-flight
-- upload whose finalize fails mid-archive can still release its pending reservation.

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
   if operation='delete' and l.status='archived' then
    perform app_private.fail('INVALID_INPUT','Archived listings cannot be edited.');
   end if;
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

revoke all on function public.tinir_media(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.tinir_media(text,uuid,jsonb) to service_role;
