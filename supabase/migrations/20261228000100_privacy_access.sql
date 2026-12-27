begin;
create function private.account_active() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.profiles where id=auth.uid() and account_status='active')
$$;
revoke all on function private.account_active() from public,anon;
grant execute on function private.account_active() to authenticated;

-- Keep the existing TOTP/AAL2 condition even in privileged RPCs.
create or replace function private.has_role(required_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.account_active() and exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = required_role
  ) and (
    required_role <> 'admin'::public.app_role
    or (
      coalesce(auth.jwt()->>'aal', '') = 'aal2'
      and exists (
        select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) entry
        where entry->>'method' in ('totp', 'mfa/totp')
      )
    )
  );
$$;

revoke all on function private.has_role(public.app_role) from public;
grant execute on function private.has_role(public.app_role) to authenticated;

-- RESTRICTIVE intersects all pre-existing owner, public and admin policies.
do $$
declare t regclass;
begin
 for t in select oid::regclass from pg_class where
 (relnamespace='public'::regnamespace and relkind='r' and relrowsecurity)
 or oid='storage.objects'::regclass loop
  execute format('create policy hh_active_session on %s as restrictive for all to authenticated
   using ((select private.account_active())) with check ((select private.account_active()))',t);
 end loop;
end $$;

create policy hh_order_parent on public.orders as restrictive for select to authenticated
 using (user_id=(select auth.uid()) or (select private.has_role('admin')));
-- The owner view bypasses parent RLS deliberately. Recheck caller and role here;
-- never accept a buyer or seller id from a client.
create view public.seller_fulfilment with (security_barrier=true) as
 select s.id,s.order_id,s.seller_user_id,s.seller_business_name,s.product_subtotal,
 s.delivery_total,s.total_amount,s.holyhub_commission,s.stripe_processing_fee,
 s.seller_payout_amount,s.fulfilment_status,s.carrier,s.carrier_other,s.tracking_number,
 s.tracking_url,s.dispatched_at,s.delivered_at,s.created_at,s.fulfilment_note,s.updated_at,
 case when s.fulfilment_status in ('pending','packed','dispatched') and s.order_status='paid'
 then jsonb_build_object('delivery_recipient_name',o.delivery_recipient_name,
 'delivery_address_line1',o.delivery_address_line1,'delivery_address_line2',o.delivery_address_line2,
 'delivery_city',o.delivery_city,'delivery_postcode',o.delivery_postcode,'delivery_country',o.delivery_country)
 end as orders
 from public.seller_orders s join public.orders o on o.id=s.order_id
 where s.seller_user_id=(select auth.uid()) and (select private.has_role('lister'))
 and (select private.c13_adult_confirmed());
revoke all on public.seller_fulfilment from public,anon,authenticated;
grant select on public.seller_fulfilment to authenticated;

-- Freeze legacy buckets without touching any files or changing their public URLs.
create policy hh_legacy_insert on storage.objects as restrictive for insert to authenticated,anon
 with check (bucket_id not in ('product-images','lister-logos'));
create policy hh_legacy_update on storage.objects as restrictive for update to authenticated,anon
 using (bucket_id not in ('product-images','lister-logos'))
 with check (bucket_id not in ('product-images','lister-logos'));
create policy hh_legacy_delete on storage.objects as restrictive for delete to authenticated,anon
 using (bucket_id not in ('product-images','lister-logos'));
-- A seller cannot expose another owner's draft by referencing its path.
alter policy c13_private_approved_products_read on storage.objects using (
 bucket_id='product-images-private' and exists (
 select from public.products p where p.is_published and p.review_status='approved'
 and p.lister_user_id::text=split_part(storage.objects.name,'/',1)
 and (p.image_url='/api/private-images/product-images-private/'||storage.objects.name
 or exists(select from public.product_images i where i.product_id=p.id
 and i.image_url='/api/private-images/product-images-private/'||storage.objects.name))));
-- Keep the C13 age check even after the bound terms RPC replaces its predecessor.
create function private.require_adult_acceptance() returns trigger language plpgsql set search_path='' as $$
begin
 if auth.uid() is not null and (new.user_id<>auth.uid() or not private.c13_adult_confirmed()) then
  raise exception 'Adult confirmation required' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function private.require_adult_acceptance() from public;
create trigger hh_adult_acceptance before insert or update on public.lister_terms_acceptances
 for each row execute function private.require_adult_acceptance();

-- Match the restricted staging storefront policy on clean installations.
drop policy if exists storefronts_select_public on public.lister_storefronts;
do $$
begin
 if not exists (select from pg_policies where schemaname='public' and tablename='lister_storefronts'
    and policyname='storefronts_select_private_lister_admin') then
  create policy storefronts_select_private_lister_admin on public.lister_storefronts
  for select to authenticated using ((user_id=(select auth.uid()) and (select private.has_role('lister'))
  and (select private.c13_adult_confirmed())) or (select private.has_role('admin')));
 end if;
end $$;
commit;
