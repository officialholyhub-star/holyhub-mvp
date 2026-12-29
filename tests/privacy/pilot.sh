#!/usr/bin/env bash
# Synthetic PostgreSQL fixture only. No host credentials, persistent data or downloads.
set -euo pipefail
cd "$(dirname "$0")/../.."
container=$(docker run --pull=never --rm -d --network none --tmpfs /var/lib/postgresql/data:rw,size=256m -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17)
trap 'docker rm -f "$container" >/dev/null' EXIT
for _ in {1..60}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
{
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
  cat tests/privacy/pilot.sql
} | docker exec -i "$container" psql -Xq -U postgres -v ON_ERROR_STOP=1
