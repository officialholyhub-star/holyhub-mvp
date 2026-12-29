#!/usr/bin/env bash
# Future operator use only. No restore or database mutation mode.
set -euo pipefail
umask 077
[[ ${1:-} == --capture-stage && $# == 1 ]] || { echo "Capture disabled" >&2; exit 2; }
: "${STAGE_BACKUP_DIR:?}" "${STAGE_CA:?}" "${STAGE_PASSFILE:?}" "${STAGE_RECIPIENT:?}"
[[ $STAGE_RECIPIENT =~ ^[A-F0-9]{40}$ && $STAGE_BACKUP_DIR == /* && -d $STAGE_BACKUP_DIR ]]
[[ $STAGE_CA == /* && -s $STAGE_CA && $STAGE_PASSFILE == /* && -s $STAGE_PASSFILE ]]
gpg --batch --list-keys "$STAGE_RECIPIENT" >/dev/null
ref=ueqwzpuiuidihzhtbmvo
dir=$(mktemp -d "$STAGE_BACKUP_DIR/$ref-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
cd "$dir"
trap 'rm -f database.partial' EXIT
env -i PATH="$PATH" PGSSLMODE=verify-full PGSSLROOTCERT="$STAGE_CA" \
  PGPASSFILE="$STAGE_PASSFILE" PGCONNECT_TIMEOUT=10 \
  pg_dump -w -h "db.$ref.supabase.co" -p 5432 -U postgres -d postgres -Fc \
  --lock-wait-timeout=10s |
  gpg --no-options --batch --no-encrypt-to --encrypt --recipient "$STAGE_RECIPIENT" --output database.partial
mv database.partial database.dump.gpg
sha256sum database.dump.gpg > SHA256SUMS
echo "Encrypted capture pending independent recovery validation in $dir"
