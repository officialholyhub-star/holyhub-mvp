-- Read-only supporting evidence only. Run with full catalog visibility under a
-- separately approved staging inventory. No queries, tokens, addresses or names.
begin read only;
set local statement_timeout='5s';
select current_database()='postgres' as expected_database,
 pg_has_role(current_user,'pg_read_all_stats','USAGE') as can_inspect;
select backend_type, state, count(*) as other_sessions,
 count(xact_start) as open_transactions
 from pg_stat_activity where pid<>pg_backend_pid()
 group by backend_type,state order by 1,2;
select (select count(*) from pg_prepared_xacts) as prepared,
 (select count(*) from pg_stat_replication) as replication_connections,
 (select count(*) from pg_subscription where subenabled) as subscriptions,
 (select count(*) from pg_replication_slots where active) as active_slots;
select extname from pg_extension where extname in ('pg_cron','pg_net','http','pgmq');
select count(*) as non_internal_triggers from pg_trigger where not tgisinternal and tgenabled<>'D';
select count(*) as direct_login_roles from pg_roles where rolcanlogin;
rollback;
