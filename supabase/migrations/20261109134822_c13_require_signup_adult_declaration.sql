-- C13: require an explicit JSON boolean 18+ self-declaration for NEW Auth users.
-- Apply after the two pinned C13 migrations; do not rewrite those artifacts.
-- Existing users/confirmations are untouched. This is self-declaration, not
-- verified age or proof that the caller used the HolyHub signup form.
begin;

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_attribute
    where attrelid = pg_catalog.to_regclass('public.profiles')
      and attname = 'age_18_plus_confirmed_at'
      and not attisdropped
      and atttypid = 'pg_catalog.timestamptz'::pg_catalog.regtype
  ) then
    raise exception 'C13 prerequisite missing: apply 20261028222500_c13_age_assurance.sql first.';
  end if;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Keep JSON type information: text extraction would also accept "true".
  -- IS DISTINCT FROM rejects SQL NULL (missing key/metadata) and JSON null.
  -- Raise before either insert; the surrounding Auth insertion rolls back too.
  if (new.raw_user_meta_data -> 'age_18_plus_confirmed')
       is distinct from 'true'::jsonb then
    raise exception using
      errcode = '23514',
      message = 'An explicit 18+ self-declaration is required to create an account.';
  end if;

  insert into public.profiles (id, full_name, age_18_plus_confirmed_at)
  values (
    new.id,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''),
    now()
  );

  insert into public.user_roles (user_id, role)
  values (new.id, 'customer');

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
-- Preserve the existing AFTER INSERT trigger and narrow profile-column grants.
-- No UPDATE trigger: confirmation, recovery and metadata edits remain available.
commit;
