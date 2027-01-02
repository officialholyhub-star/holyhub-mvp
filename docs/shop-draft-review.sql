-- Review only, after PR #14 continuity + invitations. Use a frozen checkpoint.
-- Requires a fresh NOLOGIN role name and permission to assign function ownership.
begin;
set local lock_timeout='5s';
lock table private.pilot_gate in share mode;
do $$begin
  if not exists(select from pg_policy where polrelid='public.lister_progress'::regclass
                and polname='pilot_invite' and not polpermissive)
     or not exists(select from pg_policy where polrelid='public.lister_progress'::regclass
                and polname='lister_owner')
     or not exists(select from private.pilot_gate where singleton and not enabled)
  then raise exception 'Expected closed PR14 pilot'; end if;
end$$;

-- Run as the same dedicated DDL principal in both directions.
create role hh_shop_writer nologin noinherit nobypassrls;
grant hh_shop_writer to current_user with inherit true, set true;
grant usage on schema public,private to hh_shop_writer;
-- Supabase owns auth. Expose only the current eligible actor, never profile rows.
create function private.shop_actor() returns uuid
language sql stable security definer set search_path='' as $$
 select auth.uid() where private.account_active() and private.has_role('lister') and private.c13_adult_confirmed()
$$;
revoke all on function private.shop_actor() from public,anon,authenticated,service_role;
grant execute on function private.shop_actor() to hh_shop_writer;
-- account_active includes the invitation during the pilot and follows release/reclose.
do $$
declare t regclass;
begin
 foreach t in array array['public.lister_progress'::regclass,'public.lister_storefronts'::regclass] loop
  execute format('create policy shop_writer_owner on %s for all to hh_shop_writer
   using (user_id=private.shop_actor())
   with check (user_id=private.shop_actor())',t);
 end loop;
end$$;
grant select(user_id,step),insert(user_id,step),update(step) on public.lister_progress to hh_shop_writer;
grant select(user_id,updated_at,logo_url,business_name,description,category_type,website_url,instagram_url,
 delivery_option,delivery_charge,delivery_country,dispatch_window,dispatch_custom_timeframe),
 insert(user_id,updated_at,logo_url,business_name,description,category_type,website_url,instagram_url,
 delivery_option,delivery_charge,delivery_country,dispatch_window,dispatch_custom_timeframe),
 update(updated_at,logo_url,business_name,description,category_type,website_url,instagram_url,
 delivery_option,delivery_charge,delivery_country,dispatch_window,dispatch_custom_timeframe)
 on public.lister_storefronts to hh_shop_writer;
create function private.owns_shop_logo(path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from storage.objects where bucket_id='lister-logos-private'
 and name=path and owner_id=auth.uid()::text)
$$;
revoke all on function private.owns_shop_logo(text) from public,anon,authenticated,service_role;
grant execute on function private.owns_shop_logo(text) to hh_shop_writer;
alter table public.lister_progress
  add column shop_draft jsonb, add column shop_base timestamptz,
  add column shop_revision integer not null default 0 check(shop_revision>=0),
  add constraint shop_draft_fields check (shop_draft is null or (
    jsonb_typeof(shop_draft)='object' and octet_length(shop_draft::text)<=16384
    and shop_draft - array['business_name','description','category_type','suggested_category',
      'website_url','instagram_url','delivery_mode','delivery_charge','dispatch_window',
      'dispatch_custom_timeframe','logo_url']::text[] = '{}'::jsonb
    and not jsonb_path_exists(shop_draft,'$.* ? (@.type() != "string")')
  ));
revoke insert on public.lister_progress from authenticated;
grant insert(user_id,step) on public.lister_progress to authenticated;
grant select(shop_revision,shop_draft,shop_base),update(shop_draft,shop_revision,shop_base) on public.lister_progress to hh_shop_writer;

-- Close the direct Data API write path without changing PR14's existing grants.
create policy shop_final_insert on public.lister_storefronts as restrictive for insert
  to authenticated with check (current_user='hh_shop_writer');
create policy shop_final_update on public.lister_storefronts as restrictive for update
  to authenticated using (current_user='hh_shop_writer') with check (current_user='hh_shop_writer');

-- Distinguish a temporary reservation made here from every original PR14 pin.
-- Any subsequent pin by PR14's existing save triggers promotes it permanently.
alter table private.pilot_uploads add column draft_only boolean not null default false;
create function private.promote_shop_logo() returns trigger
language plpgsql set search_path='' as $$
begin
  new.draft_only:=false;
  return new;
end$$;
revoke all on function private.promote_shop_logo() from public,anon,authenticated,service_role;
create trigger promote_shop_logo before update of discarded on private.pilot_uploads
  for each row when (old.draft_only) execute function private.promote_shop_logo();

-- Never delete objects. Release only our temporary reservation. The existing
-- claim_pilot_cleanup protocol still serializes any later Storage removal.
create function private.track_shop_logo() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  previous text:=old.shop_draft->>'logo_url';
  logo text;
begin
  if tg_op='UPDATE' then logo:=new.shop_draft->>'logo_url'; end if;
  if logo is not distinct from previous then return null; end if;
  if coalesce(logo,'')<>'' and not exists(
    select from public.lister_storefronts where user_id=old.user_id and logo_url=logo
  ) then
    if logo !~ ('^/api/private-images/lister-logos-private/'||old.user_id||
       '/tmp-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}[.](jpg|png|webp|avif)$')
      or not exists(select from storage.objects where bucket_id='lister-logos-private'
        and name=substr(logo,length('/api/private-images/lister-logos-private/')+1)
        and owner_id=old.user_id::text)
    then raise exception 'Invalid draft logo'; end if;
    insert into private.pilot_uploads(ref,discarded,draft_only) values(logo,false,true)
      on conflict(ref) do nothing;
    perform 1 from private.pilot_uploads where ref=logo and not discarded for update;
    if not found then raise exception 'Discarded upload'; end if;
  end if;
  if previous is not null then
    delete from private.pilot_uploads u where u.ref=previous and u.draft_only and not u.discarded
      and not exists(select from public.lister_progress where shop_draft->>'logo_url'=previous)
      and not exists(select from public.lister_storefronts where logo_url=previous);
  end if;
  return null;
end$$;
revoke all on function private.track_shop_logo() from public,anon,authenticated,service_role;
create trigger track_shop_logo after update of shop_draft or delete on public.lister_progress
  for each row execute function private.track_shop_logo();

-- Even privileged edits must invalidate previously loaded forms.
create function private.bump_shop_stamp() returns trigger
language plpgsql set search_path='' as $$
begin
  new.updated_at:=greatest(clock_timestamp(),old.updated_at + interval '1 microsecond');
  return new;
end$$;
revoke all on function private.bump_shop_stamp() from public,anon,authenticated,service_role;
create trigger bump_shop_stamp before update on public.lister_storefronts
 for each row execute function private.bump_shop_stamp();

-- NULL shop timestamp means the form was loaded before a storefront existed.
-- A draft write never publishes. Only a matching final save consumes a draft.
create function public.save_shop(p_revision integer,p_updated_at timestamptz,p_fields jsonb,
  p_final boolean,p_onboarding boolean) returns integer
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=private.shop_actor();
  rev integer;
  stamp timestamptz;
  previous_logo text;
  logo text:=nullif(p_fields->>'logo_url','');
  charge numeric;
  next_step smallint;
begin
  if actor is null then raise insufficient_privilege using message='Active lister required'; end if;
  if p_final is null or p_onboarding is null or p_revision is null
     or jsonb_typeof(p_fields) is distinct from 'object' or p_fields='{}'::jsonb
     or octet_length(p_fields::text)>16384
  then raise exception 'Invalid shop request'; end if;

  insert into public.lister_progress(user_id,step) values(actor,2)
    on conflict(user_id) do nothing;
  select shop_revision,step into strict rev,next_step from public.lister_progress
    where user_id=actor for update;
  select updated_at,logo_url into stamp,previous_logo from public.lister_storefronts
    where user_id=actor for update;
  if rev<>p_revision or stamp is distinct from p_updated_at then
    raise exception 'Shop changed' using errcode='40001';
  end if;
  if exists(select from jsonb_each(p_fields) where jsonb_typeof(value)<>'string'
    or length(value#>>'{}')>500) then raise exception 'Invalid shop field'; end if;
  if not p_final then
    update public.lister_progress set shop_base=stamp,shop_draft=(case when shop_base is not distinct from stamp then coalesce(shop_draft,'{}'::jsonb) else '{}'::jsonb end)||p_fields,shop_revision=rev+1,
      step=greatest(next_step,2) where user_id=actor and shop_revision=rev;
  else
    if p_fields - array['business_name','description','category_type','website_url',
       'instagram_url','delivery_charge','dispatch_window','dispatch_custom_timeframe','logo_url']::text[]
       <> '{}'::jsonb or coalesce(p_fields->>'delivery_charge','') !~ '^[0-9]{1,8}([.][0-9]{1,2})?$'
       or nullif(btrim(p_fields->>'dispatch_window'),'') is null
       or nullif(btrim(p_fields->>'business_name'),'') is null
       or nullif(btrim(p_fields->>'description'),'') is null
       or nullif(btrim(p_fields->>'category_type'),'') is null
    then raise exception 'Invalid storefront'; end if;
    charge:=(p_fields->>'delivery_charge')::numeric;
    if logo is not null and logo is distinct from previous_logo and (
      logo !~ ('^/api/private-images/lister-logos-private/'||actor||
        '/tmp-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}[.](jpg|png|webp|avif)$')
      or not private.owns_shop_logo(substr(logo,length('/api/private-images/lister-logos-private/')+1)))
    then raise exception 'Invalid storefront logo'; end if;
    insert into public.lister_storefronts as s(user_id,business_name,description,category_type,
      website_url,instagram_url,logo_url,delivery_option,delivery_charge,delivery_country,
      dispatch_window,dispatch_custom_timeframe,updated_at)
    values(actor,p_fields->>'business_name',p_fields->>'description',p_fields->>'category_type',
      nullif(p_fields->>'website_url',''),nullif(p_fields->>'instagram_url',''),logo,
      case when charge=0 then 'free' else 'flat' end,charge,'GB',p_fields->>'dispatch_window',
      nullif(p_fields->>'dispatch_custom_timeframe',''),clock_timestamp())
    on conflict(user_id) do update set
      business_name=excluded.business_name,description=excluded.description,category_type=excluded.category_type,
      website_url=excluded.website_url,instagram_url=excluded.instagram_url,logo_url=excluded.logo_url,
      delivery_option=excluded.delivery_option,delivery_charge=excluded.delivery_charge,
      delivery_country=excluded.delivery_country,dispatch_window=excluded.dispatch_window,
      dispatch_custom_timeframe=excluded.dispatch_custom_timeframe,updated_at=excluded.updated_at
      where s.updated_at=p_updated_at;
    if not found then raise exception 'Shop changed' using errcode='40001'; end if;
    update public.lister_progress set shop_base=null,shop_draft=null,shop_revision=rev+1,
      step=case when p_onboarding then greatest(next_step,3) else next_step end
      where user_id=actor and shop_revision=rev;
  end if;
  if not found then raise exception 'Shop changed' using errcode='40001'; end if;
  return rev+1;
end$$;
grant create on schema public to hh_shop_writer;
alter function public.save_shop(integer,timestamptz,jsonb,boolean,boolean) owner to hh_shop_writer;
revoke all on function public.save_shop(integer,timestamptz,jsonb,boolean,boolean)
  from public,anon,service_role;
grant execute on function public.save_shop(integer,timestamptz,jsonb,boolean,boolean) to authenticated;
revoke create on schema public from hh_shop_writer;
revoke hh_shop_writer from current_user;
do $$begin
 if has_schema_privilege('hh_shop_writer','public','create')
 or pg_has_role('hh_shop_writer','authenticated','member')
 or exists(select from pg_auth_members where roleid='hh_shop_writer'::regrole and (inherit_option or set_option))
 then raise exception 'Unsafe writer permissions'; end if;
end$$;
commit;
