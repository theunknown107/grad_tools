/**
 * A record cannot be attached to another student's profile (Supabase 0014).
 *
 * Direct SQL as the student's own database role, because the API never lets a
 * client choose `profile_id`. This is the lock behind that one.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Sql } from '../src/db/client.js';
import { createCloudClient, withUser } from '../src/db/cloud.js';

const url = process.env.TEST_CLOUD_DATABASE_URL;
const A = 'synthetic_owner_a';
const B = 'synthetic_owner_b';

/** Columns and values each table needs, besides its profile. `N` keeps semesters distinct. */
const ROWS: Record<string, [string, string]> = {
  semester_records: ['number', 'N'],
  semester_subjects: ['semester, code, title, credits', "N, 'X', 'Synthetic', 4"],
  semester_results: ['semester, scheme_id', "N, 'vtu-2022'"],
  attendance_records: [
    'semester, subject_code, subject_title, attended, conducted',
    "N, 'X', 'Synthetic', 1, 2",
  ],
  timetable_slots: ['day, start_time, end_time, subject_code', "'Mon', '09:00', '10:00', 'X'"],
  backlog_records: ['subject_code, subject_title, origin_semester', "'X', 'Synthetic', N"],
  source_notifications: [
    'source_family, external_id, content_hash, category, importance, title, source_url, reason, run_id',
    `'synthetic', 'x', '${'0'.repeat(64)}', 'exam', 'low', 'Synthetic', 'https://example.com', 'test', 'test'`,
  ],
};

describe.skipIf(url === undefined)('records belong to their own profile', () => {
  let cloud: Sql;
  let profileA: string;
  let profileB: string;

  const as = <T>(userId: string, work: (tx: Sql) => Promise<T>): Promise<T> =>
    withUser(cloud, { userId, token: '', claims: { sub: userId } }, work);
  const profile = (userId: string): Promise<string> =>
    as(userId, async (tx) => {
      const [row] = await tx<{ id: string }[]>`
        INSERT INTO student_profiles (scheme_id) VALUES ('vtu-2022') RETURNING id`;
      return row!.id;
    });
  const forget = (userId: string): Promise<unknown> => as(userId, (tx) => tx`DELETE FROM accounts`);

  const insert = (table: string, profileId: string, semester: number) => (tx: Sql) => {
    const [columns, values] = ROWS[table]!;
    return tx.unsafe<{ id: string }[]>(
      `INSERT INTO ${table} (profile_id, ${columns}) VALUES ('${profileId}', ${values.replace('N', String(semester))}) RETURNING id`,
    );
  };

  beforeAll(async () => {
    cloud = createCloudClient({ url: url! });
    await forget(A);
    await forget(B);
    profileA = await profile(A);
    profileB = await profile(B);
  });
  afterAll(async () => {
    await forget(A);
    await forget(B);
    await cloud.end();
  });

  it.each(Object.keys(ROWS))('%s: refused on insert and on update', async (table) => {
    await expect(as(B, insert(table, profileA, 3))).rejects.toMatchObject({ code: '23503' });

    const [own] = await as(B, insert(table, profileB, 4));
    await expect(
      as(B, (tx) =>
        tx.unsafe(`UPDATE ${table} SET profile_id = '${profileA}' WHERE id = '${own!.id}'`),
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('cannot take the semester another student is about to save', async () => {
    await as(B, insert('semester_records', profileA, 5)).catch(() => undefined);
    await expect(as(A, insert('semester_records', profileA, 5))).resolves.toHaveLength(1);
  });
});
