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
  if [[ ${1:-} == invitations ]]; then
    echo 'create role authenticator; create role supabase_auth_admin;'
    sed '/^update profiles set account_status=/,$d' tests/privacy/pilot.sql
    sed '/^begin;$/d; /^commit;$/d' docs/pilot-invitations.sql
    cat tests/privacy/invitation.sql
    echo "rollback; select 1 / (to_regclass('private.pilot_invitations') is null)::int;"
  else
    cat tests/privacy/pilot.sql
  fi
} | docker exec -i "$container" psql -Xq -U postgres -v ON_ERROR_STOP=1

if [[ ${1:-} == recovery ]]; then
  # Rehearse on the rolled-back synthetic phase A model. Same cluster roles.
  umask 077
  export GNUPGHOME
  GNUPGHOME=$(mktemp -d)
  cleanup() {
    docker rm -f "$container" >/dev/null
    gpgconf --kill gpg-agent
    find "$GNUPGHOME" -depth -delete
  }
  trap cleanup EXIT
  gpg --batch --passphrase '' --quick-generate-key fixture@example.invalid rsa2048 encr 1d
  recipient=$(gpg --with-colons --list-keys | awk -F: '/^fpr/{print $10;exit}')
  db() { docker exec -i "$container" "$@"; }
  db psql -X -U postgres -v ON_ERROR_STOP=1 -c "insert into auth.users values(gen_random_uuid(),'backup@example.invalid','{\"age_18_plus_confirmed\":true}');"
  db pg_dump -U postgres -Fc postgres |
    gpg --no-options --batch --encrypt --recipient "$recipient" --output "$GNUPGHOME/test.gpg"
  cd "$GNUPGHOME"
  sha256sum test.gpg > SHA256SUMS
  sha256sum -c SHA256SUMS
  db createdb -U postgres recovery
  gpg --batch --decrypt test.gpg | db pg_restore -U postgres --exit-on-error -d recovery
  db psql -X -U postgres -d recovery -v ON_ERROR_STOP=1 <<'SQL'
do $$begin
 if not exists(select from auth.users u join profiles p on u.id=p.id where email='backup@example.invalid')
 or not exists(select from pg_policies where schemaname='storage' and policyname='hh_active_session')
 or not has_function_privilege('authenticated','public.request_account_closure()','execute')
 or to_regclass('public.lister_returns_addresses') is not null
 then raise exception 'Recovery mismatch'; end if;
 raise notice 'PASS encrypted synthetic restore, data, policy, grant and phase boundary';
end$$;
SQL
fi
