-- Phase C proposal only. After A and B on the verified, frozen staging project.
-- Requires separate approval. Never include in an automatic migration directory.
begin;
set local lock_timeout='5s';
do $$
begin
 if to_regclass('public.lister_returns_addresses') is null or
    to_regclass('private.pilot_uploads') is null or
    (select count(*) from storage.buckets where id in
     ('product-images-private','lister-logos-private') and public=false) <> 2
 then raise exception 'Pilot prerequisites missing'; end if;
 if exists(select from pg_db_role_setting s, unnest(s.setconfig) c
   where s.setrole in (0,'authenticator'::regrole) and c like 'pgrst.db_pre_request=%')
 then raise exception 'Review existing API hook before proceeding'; end if;
end $$;

-- A single operator-controlled switch closes user access without a build.
create table private.pilot_gate (
 singleton boolean primary key check (singleton),
 enabled boolean not null default false
);
insert into private.pilot_gate(singleton) values (true);
alter table private.pilot_gate enable row level security;
revoke all on private.pilot_gate from public,anon,authenticated,service_role;

create table private.pilot_invitations (
 user_id uuid primary key references auth.users(id) on delete cascade,
 expires_at timestamptz not null check (isfinite(expires_at)),
 revoked_at timestamptz
);
alter table private.pilot_invitations enable row level security;
revoke all on private.pilot_invitations from public,anon,authenticated,service_role;

create function public.pilot_invited() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(auth.jwt()->>'is_anonymous','false')='false'
 and exists(select from private.pilot_gate where enabled) and exists (
   select from private.pilot_invitations i join public.profiles p on p.id=i.user_id
   where i.user_id=auth.uid() and p.account_status='active'
     and i.revoked_at is null and i.expires_at>statement_timestamp()
 )
$$;
revoke all on function public.pilot_invited() from public,anon,service_role;
grant execute on function public.pilot_invited() to authenticated;

-- Include the invitation in the existing owner-view/role checks as well.
create or replace function private.account_active() returns boolean
language sql stable security definer set search_path='' as $$
 select public.pilot_invited()
$$;

do $$
declare t regclass;
begin
 for t in select oid::regclass from pg_class
   where (relnamespace='public'::regnamespace and relkind in ('r','p') and relrowsecurity)
      or oid='storage.objects'::regclass loop
   execute format('create policy pilot_invite on %s as restrictive for all to authenticated
    using ((select public.pilot_invited())) with check ((select public.pilot_invited()))',t);
   execute format('create policy pilot_no_guest on %s as restrictive for all to anon
    using (false) with check (false)',t);
 end loop;
 if exists(select from pg_class where relnamespace='public'::regnamespace
   and (relkind in ('m','f') or (relkind in ('r','p') and not relrowsecurity))
   and (has_table_privilege('anon',oid,'select,insert,update,delete') or
        has_table_privilege('authenticated',oid,'select,insert,update,delete')))
 then raise exception 'Unprotected relation requires review'; end if;
end $$;
revoke execute on function public.cancel_seller_order_with_refund(uuid,text,text)
 from public,anon,authenticated;

-- PostgREST also checks before invoking owner-rights functions and views.
create function private.pilot_request() returns void language plpgsql
stable security invoker set search_path='' as $$
begin
 -- Pilot server needs table access only. Never dispatch privileged RPCs.
 if current_user='service_role' and current_setting('request.path',true) not like '/rpc/%'
 then return; end if;
 if current_user='authenticated' then
   if public.pilot_invited() then return; end if;
 end if;
 raise insufficient_privilege using message='Invitation required';
end $$;
revoke all on function private.pilot_request() from public;
grant execute on function private.pilot_request() to authenticated,service_role;
-- anon lacks EXECUTE and is denied before dispatch.
alter role authenticator set pgrst.db_pre_request='private.pilot_request';

revoke execute on function public.claim_notification_outbox(integer,integer),
 public.claim_payment_operation(uuid) from public,anon,authenticated,service_role;

-- Optional second Auth barrier alongside disabled signups. No payload retention.
create function public.pilot_block_signup(event jsonb) returns jsonb
language sql security invoker set search_path='' as $$
 select '{"error":{"http_code":403,"message":"Registration disabled"}}'::jsonb
$$;
revoke all on function public.pilot_block_signup(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.pilot_block_signup(jsonb) to supabase_auth_admin;

-- Select as Send Email hook in staging Auth. Never retain the payload.
create function public.pilot_discard_mail(event jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select '{}'::jsonb $$;
revoke all on function public.pilot_discard_mail(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.pilot_discard_mail(jsonb) to supabase_auth_admin;
commit;
