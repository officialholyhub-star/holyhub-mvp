#!/usr/bin/env bash
# Disposable PG17 fixture only. No TCP, environment credentials or persistent database.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ ${1:-} != --clean-env ]]; then
  exec env -i PATH="/usr/lib/postgresql/17/bin:/usr/bin:/bin" bash tests/privacy/shop-draft.sh --clean-env
fi
umask 077
tmp=$(mktemp -d)
cleanup() {
  pg_ctl -D "$tmp/db" -m immediate stop >/dev/null 2>&1 || true
  rm -rf -- "$tmp"
}
trap cleanup EXIT
initdb -D "$tmp/db" -U postgres --no-locale -E UTF8 --no-sync -A trust >/dev/null
pg_ctl -D "$tmp/db" -o "-F -c listen_addresses='' -k $tmp -c unix_socket_permissions=0700" -l "$tmp/log" -w start >/dev/null
db() { psql -XqAt -h "$tmp" -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
db -c 'show server_version'
sha256sum -c --quiet tests/privacy/pending.sha256
{
  echo "set client_min_messages=warning;"
  cat tests/privacy/bootstrap.sql
  echo "alter table storage.objects add column owner_id text;"
  for prefix in {001..012} {014..025} 202610091 026 2026101720 2026101809 2026101801 202610262 20261028 20261030 20261109 20261213; do
    for file in supabase/migrations/"$prefix"*.sql; do cat "$file"; echo; done
  done
  cat tests/privacy/staging-policy.sql
  while read -r file; do cat "supabase/migrations/$file"; echo; done < tests/privacy/pending.txt
  cat <<'SQL'
create or replace function auth.jwt() returns jsonb language sql stable as $$
 select coalesce(current_setting('fixture.jwt',true)::jsonb,'{}'::jsonb)
$$;
alter default privileges in schema public grant all on tables to service_role;
SQL
  sed '/^commit;$/d' docs/private-lister-staging.sql
  sed '/^begin;$/d; /^commit;$/d' docs/pilot-continuity.sql
  echo 'create role authenticator; create role supabase_auth_admin;'
  sed '/^update profiles set account_status=/,$d' tests/privacy/pilot.sql
  sed '/^begin;$/d; /^commit;$/d' docs/pilot-invitations.sql
  cat tests/privacy/invitation.sql tests/privacy/continuity.sql
  echo 'commit;'
  echo '\i tests/privacy/shop-draft.sql'
} | db >"$tmp/setup"
# The first transaction holds its lock until the second is observed waiting.
actor=$(db -c "select user_id from lister_progress where step=6")
version=$(db -c "select updated_at from lister_storefronts where user_id='$actor'")
session="set role authenticated; set request.jwt.claim.sub='$actor'; set statement_timeout='10s';"
db >"$tmp/winner" <<SQL &
$session
begin;
select save_shop(3,'$version','{"business_name":"Winner"}',false,true);
\! touch "$tmp/ready"; timeout 12 bash -c 'until test -f "$tmp/release"; do sleep .05; done'
commit;
SQL
winner=$!
timeout 8 bash -c "until test -f '$tmp/ready'; do sleep .05; done"
db -c "set application_name='shop-competitor'; $session
 select save_shop(3,'$version','{\"business_name\":\"Stale\",\"description\":\"Test\",\"category_type\":\"Books\",\"delivery_charge\":\"0\",\"dispatch_window\":\"1-2-working-days\"}',true,true)" >"$tmp/loser" 2>&1 &
loser=$!
waiting=f
for _ in {1..100}; do
  waiting=$(db -c "select exists(select from pg_stat_activity where application_name='shop-competitor' and cardinality(pg_blocking_pids(pid))>0)")
  [[ $waiting == t ]] && break
  sleep .03
done
touch "$tmp/release"
wait "$winner"
if wait "$loser"; then echo 'Unexpected competing save' >&2; exit 1; fi
[[ $waiting == t ]] && grep -qx 4 "$tmp/winner" || exit 1
grep -q 'Shop changed' "$tmp/loser"
echo 'PASS concurrent final waited for the draft writer and rejected the stale revision'
if db -f docs/shop-draft-rollback.sql >"$tmp/refusal" 2>&1; then exit 1; fi
grep -q 'Close PR14 pilot' "$tmp/refusal"
echo 'PASS rollback refused while admission open'
db -v a="$actor" <<'SQL'
update private.pilot_gate set enabled=false;
do $$begin
 if not exists(select from lister_progress where shop_revision=4 and shop_draft->>'business_name'='Winner')
   or exists(select from lister_storefronts where business_name='Stale') then raise exception 'Lost update'; end if;
end$$;
create temp table final_stores as table lister_storefronts;
create temp table final_steps as select user_id,step from lister_progress;
create temp table final_drafts as select user_id,shop_revision,shop_draft from lister_progress where shop_draft is not null;
\i docs/shop-draft-rollback.sql
do $$begin
 if to_regrole('hh_shop_writer') is not null
   or to_regprocedure('public.save_shop(integer,timestamptz,jsonb,boolean,boolean)') is not null
   or exists(select from pg_policy where polname in ('shop_final_insert','shop_final_update'))
   or exists(select from pg_attribute where attrelid='public.lister_progress'::regclass
     and attname in ('shop_draft','shop_revision') and not attisdropped)
   or not has_table_privilege('authenticated','lister_progress','insert')
   or has_table_privilege('authenticated','private.shop_draft_recovery','select')
   or has_table_privilege('service_role','private.shop_draft_recovery','select')
   or exists(table final_drafts except select user_id,shop_revision,shop_draft from private.shop_draft_recovery)
   or exists(table final_steps except table lister_progress)
   or exists(table final_stores except table lister_storefronts)
 then raise exception 'Rollback mismatch'; end if;
 raise notice 'PASS rollback restored PR14 writes, removed extension, preserved steps, stores and restricted archive';
 if exists(table private.fixture_originals except table storage.objects)
    or exists(table private.fixture_pins except table private.pilot_uploads)
    or exists(table private.fixture_products except table product_working_drafts)
    or exists(table private.fixture_balances except table listing_usage)
    or exists(table listing_usage except table private.fixture_balances)
    or (select count(*) from listing_usage)<>8
    or exists(select from private.pilot_gate where enabled)
 then raise exception 'Inventory changed'; end if;
 raise notice 'PASS 23 synthetic originals, existing pins, product drafts, 2/10 remaining balances and closed gate preserved';
end$$;
-- Check the old writer inside a rolled-back simulation.
begin;
update private.pilot_gate set enabled=true;
set local role authenticated;
set local request.jwt.claim.sub=:'a';
update lister_storefronts set description='PR14 save';
do $$begin
 if not exists(select from lister_storefronts where description='PR14 save')
 then raise exception 'Original storefront permissions not restored'; end if;
 raise notice 'PASS PR14 storefront save after rollback';
end$$;
rollback;
SQL
