-- Risk 1 (#34): a reminder and its owner's reconfirmation must agree on the same listing state.
create or replace function app_private.generate_reminders() returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 insert into app_private.listing_reminders(listing_id,semester_id)
 select l.id,s.id
  from app_private.listings l
  join app_private.semesters s on now()>=s.starts_at and now()<s.ends_at
  where l.status='published' and (l.last_confirmed_at is null or l.last_confirmed_at<s.starts_at)
    and not exists(select 1 from app_private.listing_reminders r where r.listing_id=l.id and r.semester_id=s.id)
  -- A listing write may be reconfirming or archiving this listing. Skip it until the next run.
  for no key update of l skip locked
  on conflict do nothing;
 get diagnostics n=row_count;
 delete from app_private.request_limits where window_start < now()-interval '1 day';
 return n;
end $$;
