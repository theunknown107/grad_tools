/**
 * Deleting a synced record erases it, and it stays erased (supabase/0015).
 *
 * REAL POSTGRESQL, REAL RLS, SYNTHETIC STUDENTS. Every "is it gone" check reads
 * the tables as the administrator, not through the API that did the deleting.
 */

import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Session } from '../src/auth/session.js';
import type { Sql } from '../src/db/client.js';
import { withUser } from '../src/db/cloud.js';
import { COLLECTION_TABLES, pullChanges, pushRecord, upsertProfile } from '../src/student/store.js';

const CLOUD_URL = process.env.TEST_CLOUD_DATABASE_URL;
const ADMIN_URL = process.env.TEST_CLOUD_ADMIN_DATABASE_URL;
const describeDb = CLOUD_URL === undefined || ADMIN_URL === undefined ? describe.skip : describe;

const A = 'deletion-test-a';
const B = 'deletion-test-b';
const MARK = 'ERASE-ME';

const session = (userId: string): Session => ({ userId, token: '', claims: { sub: userId } });

describeDb('deleting a synced record', () => {
  let admin: Sql;
  let cloud: Sql;
  const profiles: Record<string, string> = {};

  beforeAll(() => {
    admin = postgres(ADMIN_URL as string, { max: 2 }) as unknown as Sql;
    cloud = postgres(CLOUD_URL as string, { max: 6, prepare: false }) as unknown as Sql;
  });
  afterAll(async () => {
    await admin`DELETE FROM accounts WHERE id IN (${A}, ${B})`;
    await Promise.all([admin.end(), cloud.end()]);
  });
  beforeEach(async () => {
    await admin`DELETE FROM accounts WHERE id IN (${A}, ${B})`;
    for (const user of [A, B]) {
      const saved = await withUser(cloud, session(user), (tx) =>
        upsertProfile(tx, { schemeId: 'vtu-2022' }),
      );
      if (saved.kind !== 'saved') throw new Error('no profile');
      profiles[user] = saved.profile.id;
    }
  });

  const push = (
    user: string,
    collection: string,
    id: string,
    baseRevision: number | null,
    data: Record<string, unknown> | 'delete',
  ) =>
    withUser(cloud, session(user), (tx) =>
      pushRecord(tx, profiles[user] as string, {
        id,
        collection,
        baseRevision,
        deleted: data === 'delete',
        data: data === 'delete' ? {} : data,
      }),
    );
  const pull = (user: string) => withUser(cloud, session(user), (tx) => pullChanges(tx, null));

  const SAMPLES: Record<string, Record<string, unknown>> = {
    semesters: { number: 3, status: 'planned' },
    semesterSubjects: { semester: 3, code: 'BCS301', title: MARK, credits: 4, notes: MARK },
    results: { semester: 3, schemeId: MARK },
    attendance: {
      semester: 3,
      subjectCode: 'BCS301',
      subjectTitle: MARK,
      attended: 1,
      conducted: 2,
    },
    timetable: {
      day: 'Mon',
      startTime: '09:00',
      endTime: '10:00',
      subjectCode: 'BCS301',
      room: MARK,
    },
    backlogs: {
      subjectCode: 'BCS301',
      subjectTitle: MARK,
      originSemester: 3,
      status: 'active',
      attempts: 1,
    },
  };

  /** A result with one subject row, as a device would have synced it. */
  async function result(user = A) {
    const id = randomUUID();
    const subject = randomUUID();
    await push(user, 'results', id, null, SAMPLES.results as never);
    const row = {
      resultId: id,
      subjectCode: 'BCS301',
      subjectTitle: MARK,
      credits: 4,
      gradeLetter: 'A',
    };
    expect((await push(user, 'resultSubjects', subject, null, row)).status).toBe('applied');
    return { id, subject, row };
  }

  it('covers every synced collection', () => {
    expect([...Object.keys(SAMPLES), 'resultSubjects'].sort()).toEqual(
      Object.keys(COLLECTION_TABLES).sort(),
    );
  });

  it.each(Object.entries(SAMPLES))('erases the row: %s', async (collection, data) => {
    const id = randomUUID();
    const created = await push(A, collection, id, null, data);
    expect(created).toMatchObject({ status: 'applied', reason: null });

    const outcome = await push(A, collection, id, created.server?.revision ?? 0, 'delete');
    expect(outcome.status).toBe('applied');
    expect(outcome.server).toMatchObject({ id, data: {} });

    const { table } = COLLECTION_TABLES[collection as keyof typeof COLLECTION_TABLES];
    expect(await admin`SELECT 1 FROM ${admin(table)} WHERE id = ${id}::uuid`).toHaveLength(0);
    const [left] = await admin`SELECT * FROM record_tombstones WHERE record_id = ${id}::uuid`;
    expect(Object.keys(left ?? {}).sort()).toEqual([
      'auth_user_id',
      'collection',
      'deleted_at',
      'record_id',
      'revision',
    ]);
  });

  it('erases a result’s subjects with it, and tells other devices about each', async () => {
    const { id, subject } = await result();
    await push(A, 'results', id, 1, 'delete');
    expect(await admin`SELECT 1 FROM result_subjects WHERE id = ${subject}::uuid`).toHaveLength(0);

    const pulled = await pull(A);
    expect(pulled.map((r) => [r.id, r.deletedAt !== null, r.data]).sort()).toEqual(
      [
        [id, true, {}],
        [subject, true, {}],
      ].sort(),
    );
    expect(JSON.stringify(pulled)).not.toContain(MARK);
    // The deleting device also asks for each subject to go; that is not an error.
    expect((await push(A, 'resultSubjects', subject, 1, 'delete')).status).toBe('applied');
  });

  it.each([
    ['believes the record is new', null],
    ['names the revision it last saw', 1],
    ['names a revision from the future', 99],
  ])('refuses an old copy from a device that %s', async (_name, base) => {
    const { id, subject, row } = await result();
    await push(A, 'results', id, 1, 'delete');

    const again = await push(A, 'results', id, base, SAMPLES.results as never);
    expect(again).toMatchObject({ status: 'conflict', server: { data: {} } });
    expect(again.server?.deletedAt).not.toBeNull();
    expect((await push(A, 'resultSubjects', subject, base, row)).status).toBe('conflict');
    expect(await admin`SELECT 1 FROM semester_results WHERE id = ${id}::uuid`).toHaveLength(0);
  });

  it('answers a retried deletion the same way, and keeps the first time', async () => {
    const { id } = await result();
    const first = await push(A, 'results', id, 1, 'delete');
    const retry = await push(A, 'results', id, 1, 'delete');
    expect(retry).toEqual(first);
  });

  it('will not delete a version the device has not seen', async () => {
    const { id } = await result();
    await push(A, 'results', id, 1, { ...SAMPLES.results, sgpaAsserted: 8 });
    expect((await push(A, 'results', id, 1, 'delete')).status).toBe('conflict');
    expect(await admin`SELECT 1 FROM semester_results WHERE id = ${id}::uuid`).toHaveLength(1);
  });

  it('lets the same semester be added again, as a new record', async () => {
    const id = randomUUID();
    await push(A, 'semesters', id, null, SAMPLES.semesters as never);
    await push(A, 'semesters', id, 1, 'delete');
    expect(
      await push(A, 'semesters', randomUUID(), null, SAMPLES.semesters as never),
    ).toMatchObject({
      status: 'applied',
    });
  });

  /* -- Ownership ------------------------------------------------------------ */

  it('does nothing to another student’s record, and says nothing about it', async () => {
    const { id } = await result(B);
    expect(await push(A, 'results', id, 1, 'delete')).toMatchObject({
      status: 'conflict',
      server: null,
    });
    expect(await admin`SELECT 1 FROM semester_results WHERE id = ${id}::uuid`).toHaveLength(1);

    await push(B, 'results', id, 1, 'delete');
    expect(await pull(A)).toEqual([]);
    expect(await push(A, 'results', id, 1, 'delete')).toMatchObject({ server: null });
  });

  it('holds in the database when the API is bypassed', async () => {
    const { id } = await result();
    await push(A, 'results', id, 1, 'delete');
    const as = (user: string, run: (tx: Sql) => Promise<unknown>) =>
      withUser(cloud, session(user), run);

    // No forging somebody else's deletion, and no taking one back.
    await expect(
      as(
        B,
        (tx) => tx`INSERT INTO record_tombstones (auth_user_id, collection, record_id, revision)
                   VALUES (${A}, 'results', ${randomUUID()}::uuid, 1)`,
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(as(A, (tx) => tx`DELETE FROM record_tombstones`)).rejects.toThrow(/permission/);
    await expect(as(A, (tx) => tx`UPDATE record_tombstones SET revision = 1`)).rejects.toThrow(
      /permission/,
    );
    // Hiding instead of deleting is refused outright.
    const { id: live } = await result();
    await expect(
      as(A, (tx) => tx`UPDATE semester_results SET deleted_at = now() WHERE id = ${live}::uuid`),
    ).rejects.toThrow(/deleted_means_gone/);
  });

  it('goes with the account', async () => {
    const { id } = await result();
    await push(A, 'results', id, 1, 'delete');
    await admin`DELETE FROM accounts WHERE id = ${A}`;
    expect(await admin`SELECT 1 FROM record_tombstones WHERE auth_user_id = ${A}`).toHaveLength(0);
  });

  /* -- Two requests at once ------------------------------------------------- */

  it('ends deleted, exactly once, when two devices delete together', async () => {
    const { id } = await result();
    const both = await Promise.all([1, 2].map(() => push(A, 'results', id, 1, 'delete')));
    expect(both.map((o) => o.status)).toEqual(['applied', 'applied']);
    expect(await admin`SELECT 1 FROM record_tombstones WHERE record_id = ${id}::uuid`).toHaveLength(
      1,
    );
  });

  it('never leaves both a record and its deletion, whichever of an edit and a deletion wins', async () => {
    for (let round = 0; round < 15; round += 1) {
      const { id } = await result();
      const [edit, removal] = await Promise.all([
        push(A, 'results', id, 1, { ...SAMPLES.results, sgpaAsserted: 7 }),
        push(A, 'results', id, 1, 'delete'),
      ]);
      expect([edit.status, removal.status].sort()).toEqual(['applied', 'conflict']);
      const live = await admin`SELECT 1 FROM semester_results WHERE id = ${id}::uuid`;
      const gone = await admin`SELECT 1 FROM record_tombstones WHERE record_id = ${id}::uuid`;
      expect([live.length, gone.length]).toEqual(edit.status === 'applied' ? [1, 0] : [0, 1]);
    }
  });

  it('accounts for a subject added while its result is being deleted', async () => {
    for (let round = 0; round < 15; round += 1) {
      const { id, row } = await result();
      const late = randomUUID();
      const [added] = await Promise.all([
        push(A, 'resultSubjects', late, null, row),
        push(A, 'results', id, 1, 'delete'),
      ]);
      expect(await admin`SELECT 1 FROM result_subjects WHERE id = ${late}::uuid`).toHaveLength(0);
      const gone = await admin`SELECT 1 FROM record_tombstones WHERE record_id = ${late}::uuid`;
      expect(gone).toHaveLength(added.status === 'applied' ? 1 : 0);
    }
  });

  /* -- The migration -------------------------------------------------------- */

  it('converts rows hidden by the old version, in a database of its own, and can be undone', async () => {
    const name = `gradtools_deletion_${String(process.pid)}`;
    await admin.unsafe(`DROP DATABASE IF EXISTS ${name}`);
    await admin.unsafe(`CREATE DATABASE ${name}`);
    const url = new URL(ADMIN_URL as string);
    url.pathname = `/${name}`;
    const own = postgres(url.href, { max: 1, onnotice: () => undefined }) as unknown as Sql;
    const dir = new URL('../src/db/supabase/', import.meta.url);
    try {
      const files = (await readdir(dir)).filter((file) => file.endsWith('.sql')).sort();
      const run = async (file: string) => own.unsafe(await readFile(new URL(file, dir), 'utf8'));
      for (const file of files.filter((candidate) => candidate < '0015')) await run(file);

      await own`INSERT INTO accounts (id) VALUES (${A})`;
      const [profile] = await own<{ id: string }[]>`
        INSERT INTO student_profiles (auth_user_id, scheme_id) VALUES (${A}, 'vtu-2022') RETURNING id::text`;
      const make = async (deleted: boolean) => {
        const [made] = await own<{ id: string }[]>`
          INSERT INTO semester_results (auth_user_id, profile_id, semester, scheme_id, deleted_at)
          VALUES (${A}, ${profile?.id as string}::uuid, 3, ${MARK}, ${deleted ? '2026-01-01' : null})
          RETURNING id::text`;
        await own`
          INSERT INTO result_subjects (auth_user_id, result_id, subject_code, subject_title, credits, grade_letter)
          VALUES (${A}, ${made?.id as string}::uuid, 'BCS301', ${MARK}, 4, 'A')`;
        return made?.id;
      };
      const [kept, hidden] = [await make(false), await make(true)];

      /* The older API is still hiding a record as the migration starts. */
      const late = await make(false);
      const other = postgres(url.href, { max: 1 }) as unknown as Sql;
      let migration: Promise<unknown> = Promise.resolve();
      await other.begin(async (tx) => {
        await tx`UPDATE semester_results SET deleted_at = now() WHERE id = ${late as string}::uuid`;
        migration = run('0015_deletion_erases_content.sql');
        migration.catch(() => undefined); // reported below
        await new Promise((ok) => setTimeout(ok, 500));
      });
      await other.end();
      await migration;
      expect((await own`SELECT id::text FROM semester_results`).map((r) => r.id)).toEqual([kept]);
      expect(await own`SELECT 1 FROM result_subjects`).toHaveLength(1);
      const lines =
        await own`SELECT collection, record_id::text FROM record_tombstones ORDER BY collection COLLATE "C"`;
      expect(lines.map((r) => r.collection)).toEqual([
        'resultSubjects',
        'resultSubjects',
        'results',
        'results',
      ]);
      expect(
        lines
          .slice(2)
          .map((r) => r.record_id)
          .sort(),
      ).toEqual([hidden, late].sort());

      await run('rollback/0015_down.sql');
      await own`UPDATE semester_results SET deleted_at = now()`; // the old way works again
      await run('0015_deletion_erases_content.sql'); // and it can be applied again
      expect(await own`SELECT 1 FROM semester_results`).toHaveLength(0);
    } finally {
      await own.end();
      await admin.unsafe(`DROP DATABASE IF EXISTS ${name}`);
    }
  }, 60_000);
});
