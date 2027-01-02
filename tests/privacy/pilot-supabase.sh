#!/usr/bin/env bash
# A clean local Supabase on a disposable GitHub runner. No project link, user secrets or actual mail.
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted && $(uname -m) == x86_64 ]]
umask 077
repo=$PWD
tmp=$(mktemp -d)
mkdir "$tmp/hh-invite-test"
cd "$tmp/hh-invite-test"
curl -fsSL https://github.com/supabase/cli/releases/download/v3.8.0/supabase_3.8.0_linux_amd64.deb -o cli.deb
echo "6369e8858e1f05838fa44ea7304a4d20b6b8ffaa26f2d6a2e66945950456312d  cli.deb" | sha256sum -c --strict
sudo dpkg -i cli.deb >install.log 2>&1
supabase init >/dev/null
sed -i 's/"enable_signup": true/"enable_signup": false/;s/"enable_confirmations": false/"enable_confirmations": true/' supabase/config.jsonc
trap 'cd "$tmp/hh-invite-test"; supabase stop --no-backup >/dev/null 2>&1 || true; rm -rf -- "$tmp"' EXIT
if ! supabase start -x studio,imgproxy,edge-runtime,logflare,vector,realtime,postgres-meta,mailpit,supavisor >start.log 2>&1; then
  echo 'Disposable Supabase could not start'; exit 1
fi
supabase status -o env --override-name auth.service_role_key=SERVICE_ROLE_KEY --override-name auth.anon_key=ANON_KEY >"$tmp/status" 2>/dev/null
export HH_TEST_SERVICE="$(sed -n 's/^SERVICE_ROLE_KEY="\([^"]*\)"/\1/p' "$tmp/status")"
export HH_TEST_ANON="$(sed -n 's/^ANON_KEY="\([^"]*\)"/\1/p' "$tmp/status")"
[[ -n "$HH_TEST_SERVICE" && -n "$HH_TEST_ANON" ]]
cd "$repo"
sha256sum -c --quiet tests/privacy/pending.sha256
{
  echo 'set client_min_messages=warning;'
  for prefix in {001..012} {014..025} 202610091 026 2026101720 2026101809 2026101801 202610262 20261028 20261030 20261109 20261213; do
    for file in supabase/migrations/"$prefix"*.sql; do cat "$file"; echo; done
  done
  cat tests/privacy/staging-policy.sql
  while read -r file; do cat "supabase/migrations/$file"; echo; done < tests/privacy/pending.txt
  for name in private-lister-staging pilot-continuity pilot-invitations shop-draft-review pilot-registration; do
    cat "docs/$name.sql"; echo
  done
  echo "notify pgrst,'reload config'; notify pgrst,'reload schema';"
} | docker exec -i supabase_db_hh-invite-test psql -Xq -v ON_ERROR_STOP=1 -U postgres -d postgres >"$tmp/schema.log"
sleep 3
node tests/privacy/pilot-supabase.mjs
