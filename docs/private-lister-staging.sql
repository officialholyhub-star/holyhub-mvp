-- Separate staging-only proposal. Requires approval AFTER the nine PR #13 changes.
begin;
set local lock_timeout = '5s';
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
revoke all on public.lister_returns_addresses from public, anon, authenticated, service_role;
grant select,insert,update on public.lister_returns_addresses to authenticated;
create policy hh_active_session on public.lister_returns_addresses as restrictive for all to authenticated
  using ((select private.account_active())) with check ((select private.account_active()));
create policy own_returns on public.lister_returns_addresses for all to authenticated
  using (user_id=(select auth.uid()) and (select private.has_role('lister')) and (select private.c13_adult_confirmed()))
  with check (user_id=(select auth.uid()) and (select private.has_role('lister')) and (select private.c13_adult_confirmed()));

-- Serialize upserts against reviewed closure. A closure request or suspension
-- alone is not a closure. No copy of the destination is written to the ledger.
create function private.pilot_returns_lifecycle() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='profiles' then
    delete from public.lister_returns_addresses where user_id=new.id;
  elsif new.user_id is distinct from auth.uid()
     or not exists(select from public.profiles where id=new.user_id and account_status='active' for share) then
    raise exception 'Active owner required';
  end if;
  return new;
end $$;
revoke all on function private.pilot_returns_lifecycle() from public,anon,authenticated,service_role;
create trigger pilot_returns_owner before insert or update on public.lister_returns_addresses
  for each row execute function private.pilot_returns_lifecycle();
create trigger pilot_returns_close after update of account_status on public.profiles
  for each row when (new.account_status='closed')
  execute function private.pilot_returns_lifecycle();

-- Preserve 021 for inserts and ordinary seller edits. Its UPDATE path resets
-- session-based moderation to draft, so validate cross-seller admin edits here.
drop trigger products_set_lister_review_status on public.products;
create trigger products_set_lister_review_status before insert on public.products
  for each row execute function private.set_lister_product_review_status();
create trigger products_set_lister_review_update before update on public.products
  for each row when (not (current_user='authenticated' and old.lister_user_id <> auth.uid()
    and private.has_role('admin')))
  execute function private.set_lister_product_review_status();

create function private.pilot_drafts_only() returns trigger language plpgsql set search_path='' as $$
begin
  if new.is_published is distinct from false or current_user='service_role' then
    raise exception 'Pilot publication or privileged product write denied';
  end if;
  if tg_op='UPDATE' and current_user='authenticated' and old.lister_user_id <> auth.uid()
      and private.has_role('admin') then
    -- AAL2 + TOTP is enforced by phase A. No self-review, approval, ownership
    -- transfer, gallery replacement, pricing or stock changes through this path.
    if old.review_status='pending' and new.review_status='rejected'
       and nullif(btrim(new.review_reason),'') is not null and new.reviewed_at is not null
       and (to_jsonb(new)-array['review_status','review_reason','reviewed_at','updated_at','is_published'])
         = (to_jsonb(old)-array['review_status','review_reason','reviewed_at','updated_at','is_published'])
    then return new; end if;
    if not old.is_published and old.review_status in ('draft','rejected')
       and (to_jsonb(new)-array['name','description','updated_at'])
         = (to_jsonb(old)-array['name','description','updated_at'])
    then return new; end if;
    raise exception 'Only unpublished copy corrections or pending rejection permitted';
  end if;
  if new.review_status is distinct from 'draft' then
    raise exception 'Only private drafts are allowed in staging';
  end if;
  return new;
end $$;
revoke all on function private.pilot_drafts_only() from public,anon,authenticated,service_role;
create trigger pilot_drafts_only after insert or update on public.products
  for each row execute function private.pilot_drafts_only();

-- Private buckets must still be empty at cutover. Only newly generated
-- tmp-UUID paths qualify. A unique row serializes cleanup against first save.
do $$begin
  if exists(select from storage.objects where bucket_id in ('product-images-private','lister-logos-private'))
  then raise exception 'Private buckets must be empty before pilot'; end if;
end$$;
create table private.pilot_uploads (
  ref text primary key,
  discarded boolean not null
);
revoke all on private.pilot_uploads from public,anon,authenticated,service_role;

create function private.pilot_pin_image() returns trigger
language plpgsql security definer set search_path='' as $$
declare image text;
begin
  if tg_table_name='lister_storefronts' then image := new.logo_url;
  else image := new.image_url; end if;
  if image like '/api/private-images/%/tmp-%' then
    insert into private.pilot_uploads as u values(image,false)
      on conflict(ref) do update set discarded=false where not u.discarded;
    if not found then raise exception 'Discarded upload cannot be saved'; end if;
  end if;
  return new;
end $$;
revoke all on function private.pilot_pin_image() from public,anon,authenticated,service_role;
create trigger pilot_cover after insert or update of image_url on public.products
  for each row execute function private.pilot_pin_image();
create trigger pilot_gallery after insert or update of image_url on public.product_images
  for each row execute function private.pilot_pin_image();
create trigger pilot_logo after insert or update of logo_url on public.lister_storefronts
  for each row execute function private.pilot_pin_image();

-- Claim before calling the Storage API. No direct modification of Storage
-- metadata. A failed removal can be retried, but its path cannot be reused.
create function public.claim_pilot_cleanup(p_bucket text,p_path text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not private.has_role('lister') or not private.c13_adult_confirmed()
    or p_bucket is null or p_bucket not in ('product-images-private','lister-logos-private')
    or p_path is null or p_path !~ ('^'||auth.uid()::text||'/tmp-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}[.](jpg|png|webp|avif)$')
    or not exists(select from storage.objects o where o.bucket_id=p_bucket and o.name=p_path
      and o.owner_id=auth.uid()::text)
  then return false; end if;
  insert into private.pilot_uploads as u values('/api/private-images/'||p_bucket||'/'||p_path,true)
    on conflict(ref) do update set discarded=true where u.discarded;
  return found;
end $$;
revoke all on function public.claim_pilot_cleanup(text,text) from public,anon,authenticated,service_role;
grant execute on function public.claim_pilot_cleanup(text,text) to authenticated;

create function private.pilot_discarded(bucket text,path text) returns boolean
language sql stable security definer set search_path='' as $$
  select split_part(path,'/',1)=auth.uid()::text and exists(
    select from private.pilot_uploads where ref='/api/private-images/'||bucket||'/'||path and discarded)
$$;
revoke all on function private.pilot_discarded(text,text) from public,anon,authenticated,service_role;
grant execute on function private.pilot_discarded(text,text) to authenticated;
-- A pre-existing published product policy must never expose another pilot
-- seller's private object. Existing admin MFA and invitation checks still apply.
create policy pilot_private_read on storage.objects as restrictive for select to authenticated
  using (bucket_id not in ('product-images-private','lister-logos-private')
    or (owner_id=auth.uid()::text and split_part(name,'/',1)=auth.uid()::text)
    or private.has_role('admin'));
create policy pilot_private_no_guest on storage.objects as restrictive for select to anon
  using (bucket_id not in ('product-images-private','lister-logos-private'));
create policy pilot_images_insert on storage.objects as restrictive for insert to anon, authenticated
  with check (bucket_id not in ('product-images','lister-logos'));
create policy pilot_no_reuse on storage.objects as restrictive for insert to authenticated
  with check (bucket_id not in ('product-images-private','lister-logos-private')
    or not private.pilot_discarded(bucket_id,name));
create policy pilot_images_update on storage.objects as restrictive for update to anon, authenticated
  using (bucket_id not in ('product-images','lister-logos','product-images-private','lister-logos-private'))
  with check (bucket_id not in ('product-images','lister-logos','product-images-private','lister-logos-private'));
create policy pilot_images_delete on storage.objects as restrictive for delete to authenticated
  using (bucket_id not in ('product-images','lister-logos','product-images-private','lister-logos-private')
    or (bucket_id in ('product-images-private','lister-logos-private') and owner_id=auth.uid()::text
        and private.has_role('lister') and private.c13_adult_confirmed() and private.pilot_discarded(bucket_id,name)));
create policy pilot_images_delete_anon on storage.objects as restrictive for delete to anon
  using (bucket_id not in ('product-images','lister-logos','product-images-private','lister-logos-private'));
commit;
