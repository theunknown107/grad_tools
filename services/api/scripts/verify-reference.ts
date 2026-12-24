/**
 * Is the reference database complete? READ-ONLY: every statement runs inside a
 * READ ONLY transaction, so this cannot change what it inspects.
 *
 *   DATABASE_URL=... pnpm --filter @gradtools/api exec tsx scripts/verify-reference.ts
 *
 * Exit 0 = every migration recorded, the core tables hold the seeded rows, no
 * constraint left unvalidated and no index left invalid. Prints counts, never
 * the connection string. Used by docs/operations/STAGING_MIGRATION_COMMANDS.md.
 */
import { createClient } from '../src/db/client.js';
import { listMigrations } from '../src/db/migrate.js';

/** What `pnpm seed` writes, at least. More is fine: other loaders add rows. */
const SEEDED = {
  universities: 1,
  schemes: 1,
  rule_sets: 1,
  branches: 1,
  subjects: 1,
  sources: 1,
} as const;

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');
const sql = createClient(url);
let failed = false;
const check = (ok: boolean, text: string): void => {
  if (!ok) failed = true;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${text}`);
};

try {
  await sql.begin('READ ONLY', async (tx) => {
    const [where] = await tx`SELECT current_user AS role, current_schema() AS schema`;
    console.log(`role ${String(where?.role)}, schema ${String(where?.schema)}`);

    const expected = await listMigrations();
    const [ledger] = await tx`SELECT to_regclass('schema_migrations') IS NOT NULL AS there`;
    if (ledger?.there !== true) {
      check(false, `no migration has been applied (0 of ${String(expected.length)})`);
      return;
    }
    const applied = (await tx`SELECT name FROM schema_migrations`).map((r) => String(r.name));
    const missing = expected.filter((name) => !applied.includes(name));
    check(
      missing.length === 0,
      `${String(expected.length - missing.length)} of ${String(expected.length)} migrations applied${missing.length ? `; missing ${missing.join(', ')}` : ''}`,
    );
    check(
      applied.every((name) => expected.includes(name)),
      'no migration recorded that this checkout does not have',
    );

    const [shape] = await tx`
      SELECT
        (SELECT count(*)::int FROM pg_tables WHERE schemaname = current_schema()) AS tables,
        (SELECT count(*)::int FROM pg_indexes WHERE schemaname = current_schema()) AS indexes,
        (SELECT count(*)::int FROM pg_constraint
          WHERE connamespace = current_schema()::regnamespace AND contype IN ('p','f','u','c')) AS constraints,
        (SELECT count(*)::int FROM pg_constraint
          WHERE connamespace = current_schema()::regnamespace AND NOT convalidated) AS unvalidated,
        (SELECT count(*)::int FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
          WHERE c.relnamespace = current_schema()::regnamespace AND NOT i.indisvalid) AS broken`;
    console.log(
      `${String(shape?.tables)} tables, ${String(shape?.indexes)} indexes, ${String(shape?.constraints)} constraints`,
    );
    check(shape?.unvalidated === 0, 'every constraint validated');
    check(shape?.broken === 0, 'every index valid');
    if (missing.length > 0) return;

    for (const [table, least] of Object.entries(SEEDED)) {
      const [row] = await tx`SELECT count(*)::int AS n FROM ${tx(table)}`;
      check(Number(row?.n) >= least, `${table}: ${String(row?.n)} rows`);
    }
  });
} finally {
  await sql.end({ timeout: 5 });
}
process.exit(failed ? 1 : 0);
