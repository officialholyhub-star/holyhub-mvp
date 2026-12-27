-- C13 Option A: permissions required by the existing confirmAge server action.
-- SELECT(id) already exists from 019_order_delivery_address.sql.
-- Filters read account_status and age_18_plus_confirmed_at; only the age
-- timestamp is updated. No browser-role grants, RLS or data changes.
begin;

grant select (account_status, age_18_plus_confirmed_at)
  on public.profiles to service_role;
grant update (age_18_plus_confirmed_at)
  on public.profiles to service_role;

commit;
