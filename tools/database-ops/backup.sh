#!/usr/bin/env bash
# Backs up one Supabase database, proves the backup restores, then encrypts it.
#
#   PGHOST=... PGPORT=5432 PGUSER=... PGPASSWORD=... PGDATABASE=postgres PGSSLMODE=require \
#   BACKUP_PUBLIC_KEY=backup-public-key.asc  ./backup.sh <name> <output folder>
#
# The restore check runs in a temporary PostgreSQL that this script creates and
# deletes. Every table's row count and content checksum, and the row-level
# security policies, must match the source. Only then is anything written to the
# output folder, and only encrypted. The private key is never needed here.
#
# Needs bash, gpg and the PostgreSQL programs, version 17 or newer. PostgreSQL
# refuses to run as root, so this does too.
set -euo pipefail
umask 077
name="${1:?name}"; out="${2:?output folder}"
: "${PGHOST:?}" "${PGUSER:?}" "${BACKUP_PUBLIC_KEY:?}"
schemas="${BACKUP_SCHEMAS:-public gradtools_reference}"
port="${SCRATCH_PORT:-55439}"

work="$(mktemp -d)"
cleanup() {
  [ -d "$work/pg" ] && pg_ctl -D "$work/pg" -m immediate -w stop >/dev/null 2>&1
  rm -rf "$work"
}
trap cleanup EXIT

query() { psql -X -w -q -A -t -v ON_ERROR_STOP=1 "$@"; }
# Runs a command against the temporary server, with the real credentials removed.
scratch() (
  unset PGPASSWORD PGSSLMODE
  export PGHOST=127.0.0.1 PGPORT="$port" PGUSER=postgres PGDATABASE="${db:-scratch}"
  "$@"
)

# One line per table (rows, checksum of the contents) and per policy.
cat >"$work/fingerprint.sql" <<'SQL'
SET search_path = '';
SET TimeZone = 'UTC';
SELECT format('SELECT %L, count(*), md5(coalesce(string_agg(md5(t::text), '''' ORDER BY md5(t::text)), '''')) FROM %I.%I t;',
              n.nspname || '.' || c.relname, n.nspname, c.relname)
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind IN ('r', 'p') AND n.nspname = ANY (string_to_array(:'schemas', ' '))
ORDER BY n.nspname, c.relname
\gexec
SELECT 'policy', schemaname, tablename, policyname, cmd, md5(coalesce(qual, '') || coalesce(with_check, ''))
FROM pg_catalog.pg_policies WHERE schemaname = ANY (string_to_array(:'schemas', ' ')) ORDER BY 2, 3, 4;
SELECT 'rls', c.relname, c.relrowsecurity
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind = 'r' AND n.nspname = ANY (string_to_array(:'schemas', ' ')) ORDER BY 2;
SQL

args=(); for schema in $schemas; do args+=(-n "$schema"); done
query -v schemas="$schemas" -f "$work/fingerprint.sql" >"$work/source.txt"
pg_dump -w -Fc "${args[@]}" -f "$work/database.dump"
query -v schemas="$schemas" -f "$work/fingerprint.sql" >"$work/source-after.txt"
if ! cmp -s "$work/source.txt" "$work/source-after.txt"; then
  echo "STOPPED: the database changed while it was being read. Run it again." >&2; exit 1
fi
grep -q '^public\.' "$work/source.txt" || { echo "STOPPED: no tables found in public." >&2; exit 1; }
query -c "SELECT rolname FROM pg_catalog.pg_roles WHERE rolname !~ '^pg_' AND rolname <> 'postgres'" | tr -d '\r' >"$work/roles.txt"

# What a Supabase project has before GradTools: roles, extensions and the claim readers.
initdb -D "$work/pg" -U postgres -A trust -E UTF8 --locale=C >/dev/null
printf "port = %s\nlisten_addresses = '127.0.0.1'\nunix_socket_directories = ''\n" "$port" >>"$work/pg/postgresql.conf"
pg_ctl -D "$work/pg" -w -l "$work/pg.log" start >/dev/null || { cat "$work/pg.log" >&2; exit 1; }
db=postgres scratch query -c 'CREATE DATABASE scratch'
while read -r role; do scratch query -c "CREATE ROLE \"$role\""; done <"$work/roles.txt"
scratch query <<'SQL'
DROP SCHEMA public;
CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto SCHEMA extensions;
CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT (auth.jwt() ->> 'sub')::uuid $$;
SQL
scratch pg_restore -w --exit-on-error -d scratch "$work/database.dump"
scratch query -v schemas="$schemas" -f "$work/fingerprint.sql" >"$work/restored.txt"
if ! diff "$work/source.txt" "$work/restored.txt" >"$work/diff.txt"; then
  echo "STOPPED: the restored copy differs from the source in $(grep -c '^[<>]' "$work/diff.txt") lines." >&2; exit 1
fi

stamp="$(date -u +%Y-%m-%dT%H%MZ)"; file="gradtools-$name-$stamp.tar.gpg"
export GNUPGHOME="$work/gnupg"; mkdir "$GNUPGHOME"
mkdir -p "$out"
tar -C "$work" -cf - database.dump source.txt roles.txt |
  gpg --batch --quiet --trust-model always --recipient-file "$BACKUP_PUBLIC_KEY" --encrypt >"$work/$file"
[ -s "$work/$file" ]
(cd "$work" && sha256sum "$file" >"$file.sha256")
mv "$work/$file" "$work/$file.sha256" "$out/"
echo "OK $file: $(grep -cE '^[a-z_]+\.' "$work/source.txt") tables, $(grep -c '^policy' "$work/source.txt" || true) policies, restore verified"
