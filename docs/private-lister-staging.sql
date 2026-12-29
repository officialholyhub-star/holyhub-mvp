-- Separate staging-only proposal. Requires approval AFTER the nine PR #13 changes.
begin;
create table public.lister_returns_addresses (
  user_id uuid primary key references public.seller_legal_profiles(user_id) on delete cascade,
  use_business boolean not null,
  line1 text, line2 text, city text, postcode text, country text,
  constraint address_choice check (
    case when use_business then num_nonnulls(line1,line2,city,postcode,country)=0
    else num_nonnulls(line1,city,postcode,country)=4
      and length(btrim(line1)) between 1 and 150
      and (line2 is null or length(btrim(line2)) between 1 and 150)
      and length(btrim(city)) between 1 and 100
      and length(btrim(postcode)) between 1 and 20
      and length(btrim(country)) between 1 and 80
    end
  )
);
alter table public.lister_returns_addresses enable row level security;
revoke all on public.lister_returns_addresses from public, anon, authenticated;
grant select,insert,update on public.lister_returns_addresses to authenticated;
create policy hh_active_session on public.lister_returns_addresses as restrictive for all to authenticated
  using ((select private.account_active())) with check ((select private.account_active()));
create policy own_returns on public.lister_returns_addresses for all to authenticated
  using (user_id=(select auth.uid()) and (select private.has_role('lister')) and (select private.c13_adult_confirmed()))
  with check (user_id=(select auth.uid()) and (select private.has_role('lister')) and (select private.c13_adult_confirmed()));

-- Enforce draft-only writes even through privileged product RPCs. Leave legacy rows alone.
create function private.pilot_drafts_only() returns trigger language plpgsql set search_path='' as $$
begin
  if new.is_published is distinct from false or new.review_status is distinct from 'draft' then
    raise exception 'Only private drafts are allowed in staging';
  end if;
  return new;
end $$;
create trigger pilot_drafts_only after insert or update on public.products
  for each row execute function private.pilot_drafts_only();
-- Keep authenticated browser clients from mutating legacy image buckets.
create policy pilot_images_insert on storage.objects as restrictive for insert to anon, authenticated
  with check (bucket_id not in ('product-images','lister-logos'));
create policy pilot_images_update on storage.objects as restrictive for update to anon, authenticated
  using (bucket_id not in ('product-images','lister-logos','product-images-private','lister-logos-private'))
  with check (bucket_id not in ('product-images','lister-logos','product-images-private','lister-logos-private'));
create policy pilot_images_delete on storage.objects as restrictive for delete to anon, authenticated
  using (bucket_id not in ('product-images','lister-logos','product-images-private','lister-logos-private'));
commit;
