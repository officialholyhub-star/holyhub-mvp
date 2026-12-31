-- Review only, after pilot-continuity. Preserve all existing ledger rows.
-- Reconcile historical balances before cutover. Never replay the original seed.
begin;
create or replace function private.record_listing_usage() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.review_status = 'approved' then
  insert into public.listing_usage(user_id,product_id)
    values(new.lister_user_id,new.id) on conflict do nothing;
 end if;
 return new;
end $$;
revoke all on function private.record_listing_usage() from public,anon,authenticated,service_role;
commit;
