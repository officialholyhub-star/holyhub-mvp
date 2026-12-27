#!/usr/bin/env bash
# Never uses a hosted database URL. Fresh network-isolated cluster every run.
set -euo pipefail
cd "$(dirname "$0")/../.."
container=$(docker run --rm -d --network none -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17)
trap 'docker rm -f "$container" >/dev/null' EXIT
for _ in {1..60}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
{
  cat tests/privacy/bootstrap.sql
  if [[ ${1:-fresh} == staging-model ]]; then
    # Reconstruct the observed baseline in a NEW container only.
    # 013 is parked and has no table on staging.
    for prefix in {001..012} {014..025} 202610091 026 2026101720 2026101809 2026101801 202610262 20261028 20261030 20261109 20261213; do
      for file in supabase/migrations/"$prefix"*.sql; do cat "$file"; echo; done
    done
    cat tests/privacy/staging-policy.sql
    # Rehearse a failed transaction before replaying in the normal file order.
    echo 'begin;'
    while read -r file; do
      sed -E '/^(BEGIN|COMMIT|begin|commit);$/d' "supabase/migrations/$file"; echo
    done < tests/privacy/pending.txt
    cat <<'SQL'
rollback;
do $$begin
 if to_regclass('public.seller_payment_accounts') is not null
 or to_regclass('public.seller_stripe_connect_accounts') is not null
 or to_regclass('private.closure_requests') is not null
 or to_regclass('public.seller_fulfilment') is not null
 or to_regprocedure('public.accept_current_lister_terms(text)') is null
 or exists(select from pg_policies where policyname='hh_active_session')
 then raise exception 'rollback did not restore baseline'; end if;
 raise notice 'PASS staging transaction rollback';
end$$;
SQL
    while read -r file; do cat "supabase/migrations/$file"; echo; done < tests/privacy/pending.txt
  else
    for file in supabase/migrations/*.sql; do cat "$file"; echo; done
  fi
  echo 'begin;'
  cat tests/privacy/fixture.sql tests/privacy/check.sql
  echo 'rollback;'
} | docker exec -i "$container" psql -Xq -U postgres -v ON_ERROR_STOP=1
