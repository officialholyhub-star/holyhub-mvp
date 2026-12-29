-- Review only. After a committed admission release, while externally isolated.
-- Restore invitation restrictions without rewinding any post-release writes.
begin;
set local lock_timeout='5s';
update private.pilot_gate set enabled=false;
do $$begin
 if exists(select from pg_db_role_setting s, unnest(s.setconfig) c
   where s.setrole in (0,'authenticator'::regrole) and c like 'pgrst.db_pre_request=%')
 then raise exception 'Review existing API hook before proceeding'; end if;
end $$;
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
alter role authenticator set pgrst.db_pre_request='private.pilot_request';
commit;
