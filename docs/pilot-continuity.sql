-- Review only. After private-lister-staging.sql, BEFORE pilot-invitations.sql.
begin;
set local lock_timeout='5s';
-- Independent trading hold. Freeze external workers and drain open orders first.
create function private.reject_pilot_trade() returns trigger
language plpgsql set search_path='' as $$
begin
 raise exception 'Trading disabled';
end $$;
revoke all on function private.reject_pilot_trade() from public,anon,authenticated,service_role;
do $$
declare t regclass;
begin
 foreach t in array array['public.orders'::regclass,'public.platform_payments'::regclass,
    'public.payment_operations'::regclass,'public.payment_webhook_events'::regclass] loop
  execute format('create trigger trading_hold before insert or update or delete on %s
    for each statement execute function private.reject_pilot_trade()',t);
 end loop;
end $$;
create table public.lister_progress (
 user_id uuid primary key references auth.users(id) on delete cascade,
 step smallint not null check(step between 1 and 6)
);
create table public.product_working_drafts (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 revision integer not null default 1,
 fields jsonb not null check(jsonb_typeof(fields)='object' and octet_length(fields::text)<=16384),
 images text[] not null check(cardinality(images)<=5)
);
-- No FK to products. Archival and deletion must never replenish slots.
create table public.listing_usage (
 user_id uuid not null references auth.users(id) on delete cascade,
 product_id uuid not null,
 primary key(user_id,product_id)
);
do $$
declare t regclass;
begin
 foreach t in array array['public.lister_progress'::regclass,'public.product_working_drafts'::regclass,'public.listing_usage'::regclass] loop
  execute format('alter table %s enable row level security',t);
  execute format('revoke all on %s from public,anon,authenticated,service_role',t);
  execute format('grant select on %s to authenticated',t);
  execute format('create policy lister_owner on %s for all to authenticated
   using (user_id=auth.uid() and private.account_active() and private.has_role(''lister'') and private.c13_adult_confirmed())
   with check (user_id=auth.uid() and private.account_active() and private.has_role(''lister'') and private.c13_adult_confirmed())',t);
 end loop;
end $$;
grant insert,update(step) on public.lister_progress to authenticated;
grant update(user_id) on public.lister_progress to authenticated;
grant insert(user_id,fields,images),update(fields,images),delete on public.product_working_drafts to authenticated;

create function private.protect_working_draft() returns trigger
language plpgsql security definer set search_path='' as $$
declare image text;
begin
 if tg_op='UPDATE' then new.revision:=old.revision+1; end if;
 foreach image in array new.images loop
  if image is null or image !~ ('^/api/private-images/product-images-private/'||new.user_id||'/[a-zA-Z0-9_-]+[.](jpg|png|webp|avif)$')
   or not exists(select from storage.objects where bucket_id='product-images-private'
    and name=substr(image,length('/api/private-images/product-images-private/')+1)
    and owner_id=new.user_id::text)
  then raise exception 'Invalid private image'; end if;
  insert into private.pilot_uploads as u values(image,false)
    on conflict(ref) do update set discarded=false where not u.discarded;
  if not found then raise exception 'Discarded upload'; end if;
 end loop;
 return new;
end $$;
revoke all on function private.protect_working_draft() from public,anon,authenticated,service_role;
create trigger protect_draft before insert or update on public.product_working_drafts
 for each row execute function private.protect_working_draft();

-- Consume the exact revision only if the existing gallery transaction succeeds.
create function public.finish_working_draft(p_id uuid,p_revision integer,p_values jsonb,
 p_images text[],p_sizes text[],p_stock_quantities integer[]) returns uuid
language plpgsql security invoker set search_path='' as $$
begin
 delete from public.product_working_drafts where id=p_id and user_id=auth.uid() and revision=p_revision;
 if not found then raise exception 'Draft changed'; end if;
 return public.save_product_with_images(null,p_values,p_images,p_sizes,p_stock_quantities);
end $$;
revoke all on function public.finish_working_draft(uuid,integer,jsonb,text[],text[],integer[]) from public,anon,service_role;
grant execute on function public.finish_working_draft(uuid,integer,jsonb,text[],text[],integer[]) to authenticated;

create function private.record_listing_usage() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.is_published or new.review_status in ('pending','approved','rejected') then
  insert into public.listing_usage values(new.lister_user_id,new.id) on conflict do nothing;
 end if;
 return new;
end $$;
revoke all on function private.record_listing_usage() from public,anon,authenticated,service_role;
create trigger record_listing after insert or update on public.products
 for each row execute function private.record_listing_usage();
-- Reconcile historical deletions and previously submitted drafts before opening.
insert into public.listing_usage select lister_user_id,id from public.products
 where is_published or review_status in ('pending','approved','rejected') on conflict do nothing;
commit;
