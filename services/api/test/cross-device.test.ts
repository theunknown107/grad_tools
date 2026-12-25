/**
 * Several devices, one account: what each ends up with after a deletion.
 *
 * REAL API, REAL POSTGRESQL, SYNTHETIC STUDENT. A `Device` below keeps local
 * records and bookkeeping and syncs with the web app's own rules
 * (`apps/web/src/domain/sync.ts`) in the order `useSync` runs them: push, then
 * pull. Only the browser storage around those rules is a stand-in.
 */

import { randomUUID } from 'node:crypto';
import { CURRENT_TERMS, STUDENT_ROUTES, TERMS_ROUTES } from '@gradtools/shared-types';
import type { Express } from 'express';
import postgres from 'postgres';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  EMPTY_BOOKKEEPING,
  afterPull,
  applyPushOutcomes,
  planPull,
  recordsToPush,
  type LocalRecord,
  type SyncBookkeeping,
} from '../../../apps/web/src/domain/sync.js';
import type { Session } from '../src/auth/session.js';
import { loadConfig } from '../src/config.js';
import type { Sql } from '../src/db/client.js';
import { withUser } from '../src/db/cloud.js';
import { createApp } from '../src/http/app.js';
import { createLogger } from '../src/observability/logger.js';
import { pushRecord } from '../src/student/store.js';

const CLOUD_URL = process.env.TEST_CLOUD_DATABASE_URL;
const ADMIN_URL = process.env.TEST_CLOUD_ADMIN_DATABASE_URL;
const DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeDb = CLOUD_URL && ADMIN_URL && DATABASE_URL ? describe : describe.skip;

const USER = 'cross-device-test';
const session: Session = { userId: USER, token: USER, claims: { sub: USER } };

describeDb('one account on several devices', () => {
  let admin: Sql;
  let cloud: Sql;
  let sql: Sql;
  let app: Express;

  beforeAll(() => {
    admin = postgres(ADMIN_URL as string, { max: 2 }) as unknown as Sql;
    cloud = postgres(CLOUD_URL as string, { max: 6, prepare: false }) as unknown as Sql;
    sql = postgres(DATABASE_URL as string, { max: 1 }) as unknown as Sql;
  });
  afterAll(async () => {
    await admin`DELETE FROM accounts WHERE id = ${USER}`;
    await Promise.all([admin.end(), cloud.end(), sql.end()]);
  });
  beforeEach(async () => {
    // A new app each time: the request limit is counted per app.
    app = createApp(
      loadConfig({ DATABASE_URL, NODE_ENV: 'test', APP_ENV: 'test' }),
      sql,
      createLogger('silent', false),
      { sql: cloud, verify: async () => session },
    );
    await admin`DELETE FROM accounts WHERE id = ${USER}`;
  });

  const call = (method: 'get' | 'post' | 'put', path: string, body?: object) =>
    request(app)[method](path).set('Authorization', `Bearer ${USER}`).send(body);
  const accept = (version: string = CURRENT_TERMS.version) =>
    call('post', TERMS_ROUTES.acceptance, { version });
  const onboard = async () => {
    expect((await accept()).status).toBe(201);
    expect((await call('put', STUDENT_ROUTES.meProfile, { schemeId: 'vtu-2022' })).status).toBe(
      200,
    );
  };

  class Device {
    readonly local = new Map<string, LocalRecord>();
    bookkeeping: SyncBookkeeping = EMPTY_BOOKKEEPING;

    add(collection: string, data: Record<string, unknown>): string {
      const id = randomUUID();
      this.local.set(id, { id, collection, data });
      return id;
    }
    edit(id: string, change: Record<string, unknown>) {
      const record = this.local.get(id) as LocalRecord;
      this.local.set(id, { ...record, data: { ...record.data, ...change } });
    }
    /** Returns the reasons shown to the student, if any. */
    async sync(): Promise<string[]> {
      const reasons: string[] = [];
      const local = [...this.local.values()];
      const records = recordsToPush(local, this.bookkeeping);
      if (records.length > 0) {
        const pushed = await call('post', STUDENT_ROUTES.meSync, { records });
        expect(pushed.status, JSON.stringify(pushed.body)).toBe(200);
        const applied = applyPushOutcomes(this.bookkeeping, pushed.body.outcomes, local);
        this.bookkeeping = applied.bookkeeping;
        reasons.push(...applied.conflicts.map((c) => c.reason));
      }
      const { cursor } = this.bookkeeping;
      const since = cursor === null ? '' : `?since=${encodeURIComponent(cursor)}`;
      const pulled = await call('get', `${STUDENT_ROUTES.meSync}${since}`);
      expect(pulled.status).toBe(200);
      const plan = planPull(pulled.body.records, local, this.bookkeeping);
      for (const { id, collection, data } of plan.upserts)
        this.local.set(id, { id, collection, data });
      for (const { id } of plan.deletions) this.local.delete(id);
      this.bookkeeping = afterPull(this.bookkeeping, plan, pulled.body.syncedAt);
      return [...reasons, ...plan.conflicts.map((c) => c.reason)];
    }
  }

  const slot = (room: string) => ({
    day: 'Mon',
    startTime: '09:00',
    endTime: '10:00',
    subjectCode: 'BCS301',
    activity: null,
    room,
    faculty: null,
  });
  const rows = async () =>
    (await admin`SELECT 1 FROM timetable_slots WHERE auth_user_id = ${USER}`).length;

  /** Two devices that agree about one record, and its id. */
  async function pair() {
    await onboard();
    const [phone, laptop] = [new Device(), new Device()];
    const id = phone.add('timetable', slot('ROOM-1'));
    expect(await phone.sync()).toEqual([]);
    expect(await laptop.sync()).toEqual([]);
    expect(laptop.local.has(id)).toBe(true);
    return { phone, laptop, id };
  }

  it('takes a deletion to the other device, and gives a new device nothing', async () => {
    const { phone, laptop, id } = await pair();
    phone.local.delete(id);
    await phone.sync();
    expect(await rows()).toBe(0);
    expect(await laptop.sync()).toEqual([]);
    expect(laptop.local.has(id)).toBe(false);
    const fresh = new Device();
    await fresh.sync();
    expect(fresh.local.size).toBe(0);
  });

  it('reaches a device that was offline through many later syncs', async () => {
    const { phone, laptop, id } = await pair();
    phone.local.delete(id);
    await phone.sync();
    for (const room of ['A', 'B', 'C']) {
      phone.add('timetable', slot(room));
      await phone.sync();
    }
    laptop.add('timetable', { ...slot('OFFLINE'), day: 'Tue' }); // made while offline
    expect(await laptop.sync()).toEqual([]);
    expect(laptop.local.has(id)).toBe(false);
    expect(laptop.local.size).toBe(4);
    await phone.sync();
    expect(phone.local.size).toBe(4);
  });

  it('keeps an offline edit of a deleted record on that device, and out of the cloud', async () => {
    const { phone, laptop, id } = await pair();
    laptop.edit(id, { room: 'EDITED OFFLINE' });
    phone.local.delete(id);
    await phone.sync();
    for (let i = 0; i < 3; i++) {
      expect(await laptop.sync()).toContainEqual(
        expect.stringMatching(/deleted from your account/),
      );
      expect(laptop.local.get(id)?.data.room).toBe('EDITED OFFLINE');
      expect(await rows()).toBe(0);
    }
    await phone.sync();
    expect(phone.local.has(id)).toBe(false);
  });

  it('refuses an old copy from a device that lost its sync history', async () => {
    const { phone, laptop, id } = await pair();
    phone.local.delete(id);
    await phone.sync();
    laptop.bookkeeping = EMPTY_BOOKKEEPING; // a restored backup, or cleared site data
    expect(await laptop.sync()).not.toEqual([]);
    expect(await rows()).toBe(0);
    await phone.sync();
    expect(phone.local.has(id)).toBe(false);
  });

  it('settles when both devices delete the record while offline', async () => {
    const { phone, laptop, id } = await pair();
    phone.local.delete(id);
    laptop.local.delete(id);
    expect(await phone.sync()).toEqual([]);
    expect(await laptop.sync()).toEqual([]);
    expect(await admin`SELECT 1 FROM record_tombstones WHERE auth_user_id = ${USER}`).toHaveLength(
      1,
    );
  });

  /* The other device reads the changes while the deletion is still being saved. */
  it('does not miss a deletion that was being saved during its last sync', async () => {
    const { laptop, id } = await pair();
    let release = () => {};
    const held = new Promise<void>((ok) => (release = ok));
    let written = () => {};
    const deleting = new Promise<void>((ok) => (written = ok));
    const { revision } = laptop.bookkeeping.records[id] as { revision: number };
    const deletion = withUser(cloud, session, async (tx) => {
      const [profile] = await tx<{ id: string }[]>`SELECT id::text FROM student_profiles`;
      const change = {
        id,
        collection: 'timetable',
        baseRevision: revision,
        deleted: true,
        data: {},
      };
      expect((await pushRecord(tx, profile?.id as string, change)).status).toBe('applied');
      written();
      await held;
    });
    await deleting;
    await laptop.sync();
    release();
    await deletion;
    expect(await laptop.sync()).toEqual([]);
    expect(laptop.local.has(id)).toBe(false);
  });

  it('repeats nothing to the student when it reads the same changes twice', async () => {
    const { phone, laptop, id } = await pair();
    laptop.edit(id, { room: 'ROOM-2' });
    expect(await laptop.sync()).toEqual([]);
    expect(await laptop.sync()).toEqual([]);
    expect(laptop.local.get(id)?.data.room).toBe('ROOM-2');
    expect(await phone.sync()).toEqual([]);
    expect(phone.local.get(id)?.data.room).toBe('ROOM-2');
  });

  /* Dates, times and marks used to come back in the database's own format. */
  it('brings every collection back exactly as it was sent', async () => {
    await onboard();
    const [phone, laptop] = [new Device(), new Device()];
    const resultId = phone.add('results', {
      semester: 3,
      schemeId: 'vtu-2022',
      ruleSetId: 'vtu-2022-22ob',
      sgpaAsserted: 8.5,
    });
    phone.add('resultSubjects', {
      resultId,
      subjectCode: 'BCS301',
      subjectTitle: 'Synthetic',
      internal: 40,
      external: 50.5,
      total: 90.5,
      resultStatus: 'P',
      announcedOn: '2026-06-01',
      gradeLetter: 'O',
      gradePoint: 10,
      credits: 4,
      hasSee: true,
      provenance: 'manual',
      catalogueCode: 'BCS301',
      ordinal: 0,
    });
    phone.add('semesters', {
      number: 3,
      status: 'completed',
      startedOn: '2026-01-05',
      completedOn: '2026-06-01',
    });
    phone.add('semesterSubjects', {
      semester: 3,
      code: 'BCS301',
      title: 'Synthetic',
      credits: 0,
      notes: null,
    });
    phone.add('timetable', slot('ROOM-1'));
    const sent = new Map(phone.local);
    expect(await phone.sync()).toEqual([]);
    expect(await phone.sync()).toEqual([]);
    expect(await laptop.sync()).toEqual([]);
    expect(phone.local).toEqual(sent);
    expect(laptop.local).toEqual(sent);
  });

  /* Each is valid before and after, and was refused when seen half done. */
  it.each([
    [
      'attendance',
      { semester: 3, subjectCode: 'BCS301', subjectTitle: 'Synthetic', attended: 5, conducted: 10 },
      { attended: 12, conducted: 14 },
    ],
    ['timetable', slot('ROOM-1'), { startTime: '14:00', endTime: '15:00' }],
    ['timetable', slot('ROOM-1'), { subjectCode: null, activity: 'Library' }],
  ])('carries an edit of two linked %s fields', async (collection, before, change) => {
    await onboard();
    const [phone, laptop] = [new Device(), new Device()];
    const id = phone.add(collection, before);
    await phone.sync();
    phone.edit(id, change);
    expect(await phone.sync()).toEqual([]);
    await laptop.sync();
    expect(laptop.local.get(id)?.data).toEqual({ ...before, ...change });
    expect(phone.bookkeeping.records[id]?.revision).toBe(2);
  });

  /* -- Terms ------------------------------------------------------------- */

  it('keeps one acceptance, with its first time, however many devices send it', async () => {
    const answers = await Promise.all(Array.from({ length: 10 }, () => accept()));
    expect(answers.map((a) => a.status)).toEqual(Array(10).fill(201));
    expect(new Set(answers.map((a) => a.body.acceptedAt)).size).toBe(1);
    expect(await admin`SELECT 1 FROM terms_acceptances WHERE auth_user_id = ${USER}`).toHaveLength(
      1,
    );
    const me = await call('get', STUDENT_ROUTES.me);
    expect(me.body.terms).toEqual(answers[0]?.body);
  });

  it('does not count an acceptance of version 1.0.0, and does not touch it', async () => {
    await admin`INSERT INTO accounts (id) VALUES (${USER})`;
    await admin`INSERT INTO terms_acceptances (auth_user_id, version) VALUES (${USER}, '1.0.0')`;
    const me = await call('get', STUDENT_ROUTES.me);
    expect(me.body.terms).toBeNull();
    await call('put', STUDENT_ROUTES.meProfile, { schemeId: 'vtu-2022' });
    const records = [
      {
        id: randomUUID(),
        collection: 'timetable',
        baseRevision: null,
        deleted: false,
        data: slot('X'),
      },
    ];
    expect((await call('post', STUDENT_ROUTES.meSync, { records })).status).toBe(400);
    expect((await accept('1.0.0')).status).toBe(400);
    expect(await admin`SELECT version FROM terms_acceptances WHERE auth_user_id = ${USER}`).toEqual(
      [{ version: '1.0.0' }],
    );
  });
});
