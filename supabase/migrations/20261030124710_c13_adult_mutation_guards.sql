-- C13: adult confirmation for authenticated direct mutations.
-- Local review only. No backfill; prerequisite age-assurance migration required.
begin;

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_attribute a
    where a.attrelid = pg_catalog.to_regclass('public.profiles')
      and a.attname = 'age_18_plus_confirmed_at'
      and not a.attisdropped
      and a.atttypid = 'pg_catalog.timestamptz'::pg_catalog.regtype
  ) then
    raise exception 'C13 prerequisite missing: apply 20261028222500_c13_age_assurance.sql before adult mutation guards.';
  end if;
  if pg_catalog.to_regprocedure('private.replace_product_gallery(uuid,text[])') is null
     or pg_catalog.to_regprocedure('public.accept_current_lister_terms(text)') is null then
    raise exception 'C13 prerequisite missing: existing gallery and Lister Terms functions are required.';
  end if;
end;
$$;

-- A-173: self-bound boolean evaluated with caller privileges and profile RLS.
-- Own-profile SELECT remains available for confirmation/bootstrap.
create function private.c13_adult_confirmed()
returns boolean
language sql stable security invoker
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.account_status = 'active'
      and p.age_18_plus_confirmed_at is not null
      and pg_catalog.isfinite(p.age_18_plus_confirmed_at)
  );
$$;
alter function private.c13_adult_confirmed() owner to postgres;
revoke all on function private.c13_adult_confirmed()
  from public, anon, authenticated, service_role;
grant execute on function private.c13_adult_confirmed() to authenticated;

-- Restrictive policies AND with the existing permissive ownership/role rules.
-- No SELECT policies, existing privileges or MFA role predicates are broadened.

create policy c13_adult_update on public.profiles
as restrictive for update to authenticated
using ((select private.c13_adult_confirmed()) or (select private.has_role('admin')))
with check ((select private.c13_adult_confirmed()) or (select private.has_role('admin')));

create policy c13_adult_insert on public.lister_applications
as restrictive for insert to authenticated
with check ((select private.c13_adult_confirmed()));

create policy c13_adult_insert on public.lister_storefronts
as restrictive for insert to authenticated
with check ((select private.c13_adult_confirmed()));

create policy c13_adult_update on public.lister_storefronts
as restrictive for update to authenticated
using ((select private.c13_adult_confirmed()))
with check ((select private.c13_adult_confirmed()));

create policy c13_adult_insert on public.products
as restrictive for insert to authenticated
with check ((select private.c13_adult_confirmed()));

create policy c13_adult_update on public.products
as restrictive for update to authenticated
using ((select private.c13_adult_confirmed()) or (select private.has_role('admin')))
with check ((select private.c13_adult_confirmed()) or (select private.has_role('admin')));

create policy c13_adult_delete on public.products
as restrictive for delete to authenticated
using ((select private.c13_adult_confirmed()));

create policy c13_adult_insert on public.product_variants
as restrictive for insert to authenticated
with check ((select private.c13_adult_confirmed()));

create policy c13_adult_update on public.product_variants
as restrictive for update to authenticated
using ((select private.c13_adult_confirmed()))
with check ((select private.c13_adult_confirmed()));

create policy c13_adult_delete on public.product_variants
as restrictive for delete to authenticated
using ((select private.c13_adult_confirmed()));

create policy c13_adult_insert on public.favourites
as restrictive for insert to authenticated
with check ((select private.c13_adult_confirmed()));

create policy c13_adult_delete on public.favourites
as restrictive for delete to authenticated
using ((select private.c13_adult_confirmed()));

create policy c13_adult_update on public.seller_orders
as restrictive for update to authenticated
using ((select private.c13_adult_confirmed()))
with check ((select private.c13_adult_confirmed()));

-- Only marketplace buckets are restricted; unrelated bucket policies are unchanged.
create policy c13_adult_marketplace_insert on storage.objects
as restrictive for insert to authenticated
with check (
  (bucket_id is distinct from 'product-images'
   and bucket_id is distinct from 'lister-logos')
  or (select private.c13_adult_confirmed())
);
create policy c13_adult_marketplace_delete on storage.objects
as restrictive for delete to authenticated
using (
  (bucket_id is distinct from 'product-images'
   and bucket_id is distinct from 'lister-logos')
  or (select private.c13_adult_confirmed())
);

-- The parked feature must not become writable through direct browser API calls.
-- Do not create its table when the optional historical schema is absent.
do $$
begin
  if pg_catalog.to_regclass('public.church_profiles') is not null then
    execute 'revoke insert, update on public.church_profiles from authenticated';
  end if;
end;
$$;

-- Existing privileged writer: only the adult safeguard is added.
create or replace function private.replace_product_gallery(p_product_id uuid, p_images text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  product_row public.products;
  previous_images text[];
begin
  if not (select private.c13_adult_confirmed()) then
    raise exception 'Adult confirmation is required.' using errcode = '42501';
  end if;
  if auth.uid() is null or not (select private.has_role('lister')) then
    raise exception 'Lister access is required.';
  end if;
  select * into product_row from public.products
  where id = p_product_id and lister_user_id = auth.uid() for update;
  if not found then raise exception 'Product not found.'; end if;
  select coalesce(array_agg(image_url order by sort_order),
    case when product_row.image_url is null then array[]::text[] else array[product_row.image_url] end)
  into previous_images from public.product_images where product_id = p_product_id;
  if p_images is null or cardinality(p_images) > 5
    or cardinality(p_images) <> (select count(distinct url) from unnest(p_images) url)
    or exists (select 1 from unnest(p_images) url where url is null or char_length(url) not between 1 and 500
      or (not (url = any(previous_images)) and url !~ (
        '^https?://[^/]+/storage/v1/object/public/product-images/' || auth.uid()::text || '/[A-Za-z0-9_.-]+$')))
    or (product_row.is_published and cardinality(p_images) = 0) then
    raise exception 'Choose up to five owned images; submission requires an image.';
  end if;
  if previous_images is distinct from p_images then
    -- Capture the old gallery before replacing rows, including changes beyond
    -- the cover. The existing trigger retains the first approved snapshot.
    update public.products set image_url = p_images[1], gallery_revision = gallery_revision + 1,
      updated_at = now() where id = p_product_id;
  end if;
  delete from public.product_images where product_id = p_product_id;
  insert into public.product_images(product_id, image_url, sort_order)
  select p_product_id, url, ordinal - 1 from unnest(p_images) with ordinality as images(url, ordinal);
end;
$$;

-- Existing privileged writer: only the adult safeguard is added.
create or replace function public.accept_current_lister_terms(p_source text default 'lister_portal')
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_terms public.lister_terms_versions;
  accepting_user uuid := (select auth.uid());
  saved_hash text;
begin
  if not (select private.c13_adult_confirmed()) then
    raise exception 'Adult confirmation is required.' using errcode = '42501';
  end if;
  if accepting_user is null or not (select private.has_role('lister')) then
    raise exception 'Lister access is required.' using errcode = '42501';
  end if;
  if p_source <> 'lister_portal' then
    raise exception 'Invalid acceptance source.';
  end if;

  select * into current_terms
  from public.lister_terms_versions v
  where v.status = 'active'
    and v.content_sha256 is not null
    and v.activated_at is not null
    and v.activated_at <= now()
  order by v.activated_at desc, v.version desc
  limit 1;

  if not found then
    raise exception 'Final Lister Terms are not active yet.';
  end if;

  insert into public.lister_terms_acceptances (
    user_id, terms_version, terms_sha256, acceptance_source
  ) values (
    accepting_user, current_terms.version, current_terms.content_sha256, p_source
  )
  on conflict (user_id, terms_version) do nothing;

  select a.terms_sha256 into saved_hash
  from public.lister_terms_acceptances a
  where a.user_id = accepting_user and a.terms_version = current_terms.version;

  if saved_hash is distinct from current_terms.content_sha256 then
    raise exception 'Saved Lister Terms acceptance does not match the current version.';
  end if;

  return current_terms.version;
end;
$$;

revoke all on function private.replace_product_gallery(uuid, text[]) from public, anon;
grant execute on function private.replace_product_gallery(uuid, text[]) to authenticated;
revoke all on function public.accept_current_lister_terms(text) from public, anon;
grant execute on function public.accept_current_lister_terms(text) to authenticated;

commit;
