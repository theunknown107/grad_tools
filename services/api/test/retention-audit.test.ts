/** The retention audit lists the right accounts, exposes nothing, and changes nothing. */

import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditInactiveAccounts } from '../src/account/retention-audit.js';
import type { Sql } from '../src/db/client.js';
import { supportIdFor } from '../src/support/id.js';

const CLOUD_URL = process.env.TEST_CLOUD_DATABASE_URL;
const ADMIN_URL = process.env.TEST_CLOUD_ADMIN_DATABASE_URL;
const describeDb = CLOUD_URL === undefined || ADMIN_URL === undefined ? describe.skip : describe;

const [EMPTY, IDLE, BUSY, DELETED, NEW] = ['empty', 'idle', 'busy', 'deleted', 'new'].map(
  (name) => `retention-test-${name}`,
) as [string, string, string, string, string];
const ALL = [EMPTY, IDLE, BUSY, DELETED, NEW];

describeDb('the retention audit', () => {
  let admin: Sql;
  const clean = () => admin`DELETE FROM accounts WHERE id = ANY(${ALL})`;

  beforeAll(async () => {
    admin = postgres(ADMIN_URL as string, { max: 1 }) as unknown as Sql;
    await clean();
    for (const id of ALL) {
      const age = id === NEW ? '1 month' : '40 months';
      await admin`INSERT INTO accounts (id, created_at) VALUES (${id}, now() - ${age}::interval)`;
    }
    for (const [id, age] of [
      [IDLE, '30 months'],
      [BUSY, '2 months'],
    ] as const) {
      const [profile] = await admin<{ id: string }[]>`
        INSERT INTO student_profiles (auth_user_id, scheme_id, usn, updated_at)
        VALUES (${id}, 'vtu-2022', '1XX22CS001', now() - interval '35 months') RETURNING id::text`;
      await admin`
        INSERT INTO semester_results (auth_user_id, profile_id, semester, scheme_id, updated_at)
        VALUES (${id}, ${profile?.id as string}::uuid, 3, 'vtu-2022', now() - ${age}::interval)`;
    }
    // Deleting a record last month is activity, even though the record is gone.
    await admin`
      INSERT INTO record_tombstones (auth_user_id, collection, record_id, revision, deleted_at)
      VALUES (${DELETED}, 'results', gen_random_uuid(), 2, now() - interval '1 month')`;
  });
  afterAll(async () => {
    await clean();
    await admin.end();
  });

  it('lists only accounts with nothing recorded in the period, oldest first', async () => {
    const mine = new Set(ALL.map(supportIdFor));
    const audit = await auditInactiveAccounts(admin, 24);
    expect(
      audit.candidates.filter((c) => mine.has(c.supportId)).map((c) => [c.supportId, c.records]),
    ).toEqual([
      [supportIdFor(EMPTY), 0],
      [supportIdFor(IDLE), 1],
    ]);
    expect(audit.accounts).toBeGreaterThanOrEqual(ALL.length);
  });

  it('names nobody, and leaves every account in place', async () => {
    const report = JSON.stringify(await auditInactiveAccounts(admin, 24));
    expect(report).not.toMatch(/retention-test|1XX22CS001/);
    expect(await admin`SELECT 1 FROM accounts WHERE id = ANY(${ALL})`).toHaveLength(ALL.length);
  });

  it('refuses a role that row-level security limits, rather than reporting none', async () => {
    const limited = postgres(CLOUD_URL as string, { max: 1, prepare: false }) as unknown as Sql;
    await expect(auditInactiveAccounts(limited, 24)).rejects.toThrow(/cannot see every account/);
    await limited.end();
  });

  it.each([0, -1, 1.5, Number.NaN])('refuses a period of %s months', async (months) => {
    await expect(auditInactiveAccounts(admin, months)).rejects.toThrow(/months/);
  });
});
