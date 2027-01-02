/**
 * Lists accounts that look inactive. DRY RUN ONLY: there is no option to delete.
 *
 *   RETENTION_AUDIT_DATABASE_URL=... pnpm --filter @gradtools/api retention:audit [months]
 *
 * Its own variable, so it never runs against whatever DATABASE_URL happens to
 * be. Needs a role that can see every account. Default: 24 months.
 */
import { auditInactiveAccounts } from '../src/account/retention-audit.js';
import { createClient } from '../src/db/client.js';

const url = process.env.RETENTION_AUDIT_DATABASE_URL;
if (!url) throw new Error('RETENTION_AUDIT_DATABASE_URL is not set');
const months = Number(process.argv[2] ?? 24);
const sql = createClient(url);
try {
  const { accounts, candidates } = await auditInactiveAccounts(sql, months);
  console.log(
    `DRY RUN. ${String(candidates.length)} of ${String(accounts)} accounts have no recorded activity for ${String(months)} months.`,
  );
  if (candidates.length > 0) {
    console.table(candidates);
    console.log(
      'Sign-ins are held by Clerk and are not counted. Check them before contacting anyone.',
    );
  }
  console.log('Nothing was changed.');
} finally {
  await sql.end();
}
