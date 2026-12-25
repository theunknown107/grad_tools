/**
 * Which accounts look inactive? A DRY RUN: it reads, reports and changes nothing.
 *
 * Nothing in GradTools deletes an inactive account, and this does not start to.
 * It exists so the retention policy can be decided on real numbers
 * (docs/legal/RETENTION_PROPOSAL.md).
 *
 * WHAT COUNTS AS ACTIVITY is what this database records: creating the account,
 * accepting Terms, and changing, syncing or deleting a record or the profile.
 * SIGN-INS ARE NOT HERE. Clerk holds them, so someone who only opens the app and
 * reads looks inactive. A listed account is therefore a candidate for a person
 * to review, never a decision.
 *
 * Accounts are named by Support ID, so a report can be shared without an account
 * id, a name or an academic record in it.
 */

import type { Sql } from '../db/client.js';
import { COLLECTION_TABLES } from '../student/store.js';
import { supportIdFor } from '../support/id.js';

export interface RetentionCandidate {
  readonly supportId: string;
  /** The last activity this database knows of (YYYY-MM-DD). */
  readonly lastActivity: string;
  /** Synced records held. Zero means an account entry and at most a profile. */
  readonly records: number;
}

export interface RetentionAudit {
  readonly accounts: number;
  readonly candidates: readonly RetentionCandidate[];
}

export async function auditInactiveAccounts(sql: Sql, months: number): Promise<RetentionAudit> {
  if (!Number.isInteger(months) || months < 1) {
    throw new Error('months must be a whole number of at least 1');
  }

  // READ ONLY is enforced by PostgreSQL: a write added here by mistake fails.
  return sql.begin('READ ONLY', async (tx) => {
    const [role] = await tx<{ sees_all: boolean }[]>`
      SELECT rolsuper OR rolbypassrls AS sees_all FROM pg_roles WHERE rolname = current_user
    `;
    // Row-level security would hide every account and report "none inactive".
    if (role?.sees_all !== true) {
      throw new Error('This role cannot see every account, so the audit would be wrong.');
    }

    const tables = Object.values(COLLECTION_TABLES).map(({ table }) => table);
    const records = tables
      .map((table) => `SELECT auth_user_id AS owner, updated_at AS at, 1 AS n FROM ${table}`)
      .join(' UNION ALL ');
    const rows = await tx.unsafe<
      { owner: string; last: Date; records: number; accounts: number; inactive: boolean }[]
    >(
      `SELECT owner, max(at) AS last, sum(n)::int AS records,
              max(at) < now() - make_interval(months => $1) AS inactive
       FROM (
         SELECT id AS owner, created_at AS at, 0 AS n FROM accounts
         UNION ALL SELECT auth_user_id, updated_at, 0 FROM student_profiles
         UNION ALL SELECT auth_user_id, accepted_at, 0 FROM terms_acceptances
         UNION ALL SELECT auth_user_id, deleted_at, 0 FROM record_tombstones
         UNION ALL ${records}
       ) AS activity
       GROUP BY owner ORDER BY last`,
      [months],
    );

    return {
      accounts: rows.length,
      candidates: rows
        .filter((row) => row.inactive)
        .map((row) => ({
          supportId: supportIdFor(row.owner),
          lastActivity: row.last.toISOString().slice(0, 10),
          records: row.records,
        })),
    };
  }) as Promise<RetentionAudit>;
}
