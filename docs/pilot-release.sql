-- Offline review only. Requires closed gate, isolated writers, confirmed original
-- absence of a pre-request hook and a coordinated app/Auth cutover.
begin;
set local lock_timeout='5s';
do $$
declare t regclass;
begin
 if not exists(select from private.pilot_gate where singleton and not enabled)
 then raise exception 'Close pilot before cutover'; end if;
 for t in select polrelid::regclass from pg_policy
   where polname='pilot_invite' and (polrelid='storage.objects'::regclass or
     polrelid in (select oid from pg_class where relnamespace='public'::regnamespace))
 loop
   execute format('drop policy pilot_invite on %s',t);
   execute format('drop policy pilot_no_guest on %s',t);
 end loop;
end $$;
create or replace function private.account_active() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.profiles where id=auth.uid() and account_status='active')
$$;
alter role authenticator reset pgrst.db_pre_request;
-- Keep publication, checkout and payment locks and all permanent RLS in place.
commit;
