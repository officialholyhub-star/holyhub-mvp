-- Review only. Stop writes, close admission, verify the recovery checkpoint and
-- switch back to the PR14 application under isolation before reopening access.
-- Preserve unsaved work in a restricted recovery archive, never in public rows.
begin;
set local lock_timeout='5s';
lock table private.pilot_gate in share mode;
do $$begin
  if not exists(select from private.pilot_gate where singleton and not enabled)
    or not exists(select from pg_policy where polrelid='public.lister_progress'::regclass
      and polname='pilot_invite' and not polpermissive)
  then raise exception 'Close PR14 pilot before rollback'; end if;
end$$;
lock table public.lister_progress,public.lister_storefronts,private.pilot_uploads in access exclusive mode;
-- A pre-existing archive aborts rollback rather than overwriting a checkpoint.
create table private.shop_draft_recovery (
 user_id uuid primary key references auth.users(id) on delete cascade,
 step smallint not null, shop_revision integer not null, shop_draft jsonb not null,
 shop_base timestamptz, storefront_updated_at timestamptz, captured_at timestamptz not null default now()
);
alter table private.shop_draft_recovery enable row level security;
revoke all on private.shop_draft_recovery from public,anon,authenticated,service_role;
insert into private.shop_draft_recovery(user_id,step,shop_revision,shop_draft,shop_base,storefront_updated_at)
 select p.user_id,p.step,p.shop_revision,p.shop_draft,p.shop_base,s.updated_at
 from public.lister_progress p left join public.lister_storefronts s using(user_id)
 where p.shop_draft is not null;
do $$begin
 if exists(select user_id,step,shop_revision,shop_draft from public.lister_progress where shop_draft is not null
           except select user_id,step,shop_revision,shop_draft from private.shop_draft_recovery)
 then raise exception 'Incomplete draft archive'; end if;
end$$;
grant hh_shop_writer to current_user with inherit true, set true;
drop trigger bump_shop_stamp on public.lister_storefronts;
drop function private.bump_shop_stamp();
drop function public.save_shop(integer,timestamptz,jsonb,boolean,boolean);
drop policy shop_final_insert on public.lister_storefronts;
drop policy shop_final_update on public.lister_storefronts;
drop trigger track_shop_logo on public.lister_progress;
drop function private.track_shop_logo();
drop trigger promote_shop_logo on private.pilot_uploads;
drop function private.promote_shop_logo();
-- Keep pins for archived drafts. Never remove a PR14 image reservation.
alter table private.pilot_uploads drop column draft_only;
drop policy shop_writer_self on public.profiles;
revoke select(id,account_status,age_18_plus_confirmed_at) on public.profiles from hh_shop_writer;
drop policy shop_writer_owner on public.lister_progress;
drop policy shop_writer_owner on public.lister_storefronts;
drop function private.owns_shop_logo(text);
revoke all privileges on public.lister_progress,public.lister_storefronts from hh_shop_writer;
revoke execute on function auth.uid(),private.account_active(),private.has_role(public.app_role),private.c13_adult_confirmed() from hh_shop_writer;
revoke usage on schema public,private,auth from hh_shop_writer;
alter table public.lister_progress drop constraint shop_draft_fields,
  drop column shop_base, drop column shop_draft, drop column shop_revision;
revoke insert(user_id,step) on public.lister_progress from authenticated;
grant insert on public.lister_progress to authenticated;
revoke hh_shop_writer from current_user;
drop role hh_shop_writer;
commit;
