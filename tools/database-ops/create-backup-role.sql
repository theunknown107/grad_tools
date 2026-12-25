-- Run once per project in the Supabase SQL editor, as `postgres`.
-- A login that can read every student row (row-level security would otherwise make
-- the backup silently partial, and pg_dump refuses that) and can write nothing.
-- Set its password separately, so it never appears in a saved query.
CREATE ROLE gradtools_backup LOGIN BYPASSRLS NOINHERIT CONNECTION LIMIT 5;
ALTER ROLE gradtools_backup SET default_transaction_read_only = on;
GRANT USAGE ON SCHEMA public TO gradtools_backup;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO gradtools_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO gradtools_backup;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO gradtools_backup;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO gradtools_backup;
