#!/usr/bin/env bash
# Restores an encrypted backup into an EMPTY database. The gpg on this machine
# must hold the private key, and asks for its passphrase itself.
#
#   PGHOST=... PGPORT=5432 PGUSER=postgres PGPASSWORD=... PGDATABASE=postgres PGSSLMODE=require \
#   ./restore.sh gradtools-production-2026-12-27T0247Z.tar.gpg
#
# It refuses a database that already has GradTools tables, so it cannot overwrite
# a running environment: restore into a new Supabase project, check it, then switch.
set -euo pipefail
umask 077
file="${1:?backup file}"; : "${PGHOST:?}" "${PGUSER:?}"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
query() { psql -X -w -q -A -t -v ON_ERROR_STOP=1 "$@"; }

if [ -f "$file.sha256" ]; then (cd "$(dirname "$file")" && sha256sum -c --quiet "$(basename "$file").sha256"); fi
tables="$(query -c "SELECT count(*) FROM pg_catalog.pg_tables WHERE schemaname IN ('public', 'gradtools_reference')" | tr -d '\r')"
[ "$tables" = 0 ] || { echo "REFUSED: this database already has $tables tables." >&2; exit 1; }

gpg --quiet --decrypt "$file" | tar -C "$work" -xf -
# Login roles come back without a password: set new ones afterwards.
while read -r role; do
  exists="$(query -c "SELECT count(*) FROM pg_catalog.pg_roles WHERE rolname = '$role'" | tr -d '\r')"
  if [ "$exists" = 0 ]; then query -c "CREATE ROLE \"$role\" NOLOGIN"; echo "created role $role"; fi
done < <(grep '^gradtools_' "$work/roles.txt")
# `public` exists in every database, so its own CREATE line is left out.
pg_restore -l "$work/database.dump" | grep -vE ' SCHEMA - public | (ACL|COMMENT) - SCHEMA public | DEFAULT ACL ' >"$work/list.txt"
pg_restore -w --exit-on-error --no-owner --single-transaction -L "$work/list.txt" -d "$PGDATABASE" "$work/database.dump"
echo "Restored. Compare these row counts with the application before switching to it:"
grep -E '^[a-z_]+\.' "$work/source.txt" | cut -d'|' -f1,2
