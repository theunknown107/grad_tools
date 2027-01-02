/**
 * Reading and writing one student's records.
 *
 * Authority: docs/specs/08 §8.17 · docs/specs/09 §9.18 · M9 §28, §29, §30
 *
 * EVERY FUNCTION HERE TAKES AN RLS-SCOPED TRANSACTION. None of them takes a
 * user id, because none of them needs one: the connection already knows who it
 * is, and a query that named an owner could be given the wrong one. The
 * absence of that parameter is the design (docs/specs/13 §13.17).
 *
 * ---------------------------------------------------------------------------
 * CONFLICTS ARE DETECTED, NEVER RESOLVED SILENTLY
 * ---------------------------------------------------------------------------
 *
 * "Last write wins" is the default everyone reaches for and it is wrong for
 * academic records. A stale device pushing an attendance count of 12 over a
 * fresh 14 does not look like an error to anyone — the number simply goes
 * backwards, and the student finds out weeks later when the percentage is
 * wrong.
 *
 * So every write carries the revision the device last read, the database
 * compares, and a mismatch comes back as a CONFLICT carrying both versions.
 * The student chooses. Nothing here picks a winner (M9 §28).
 */

import type { Sql } from '../db/client.js';

/** The transaction handle `withUser` provides. Narrow, so nothing else leaks in. */
interface SavepointCapable {
  savepoint<T>(work: (tx: Sql) => Promise<T>): Promise<T>;
}
import type { CloudProfile, ProfileInput, SyncOutcome, SyncRecord } from '@gradtools/shared-types';

/* -------------------------------------------------------------------------- */
/* The collections                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Which table backs which collection, and which columns a client may write.
 *
 * AN ALLOWLIST, NOT A PASS-THROUGH. A record arrives as loose JSON, and only
 * the columns named here are ever written from it — so `auth_user_id`,
 * `revision` and the timestamps cannot be set by a client however the payload
 * is shaped (M9 §41).
 *
 * `parent` names the column the SERVER fills in from the session's profile.
 * `resultSubjects` is the one collection whose parent is another record rather
 * than the profile, so it is `null` there and `result_id` is client-supplied —
 * guarded by a composite foreign key rather than by trust (M9.1 §3).
 */
export const COLLECTION_TABLES = {
  semesters: {
    table: 'semester_records',
    parent: 'profile_id',
    columns: ['number', 'status', 'started_on', 'completed_on'],
  },
  semesterSubjects: {
    table: 'semester_subjects',
    parent: 'profile_id',
    columns: ['semester', 'code', 'title', 'credits', 'notes'],
  },
  results: {
    table: 'semester_results',
    parent: 'profile_id',
    // `sgpa_asserted` only. The COMPUTED value is never accepted from a device
    // and never stored: it is derived on read by @gradtools/academic-rules, and
    // taking a client's arithmetic would create a second engine that disagrees
    // (M9 §29, §30).
    columns: ['semester', 'scheme_id', 'rule_set_id', 'sgpa_asserted'],
  },

  /*
   * THE SUBJECT ROWS A RESULT IS MADE OF (M9.1 §1).
   *
   * Its parent is the RESULT, not the profile — so `result_id` is a column the
   * client supplies rather than one the server fills in. That is safe because
   * of the composite foreign key added in Supabase 0002: a subject row may only
   * point at a result owned by the same `auth_user_id`, and the database
   * refuses anything else (docs/specs/09 §9.19).
   *
   * Without this collection a semester result could reach the cloud while the
   * codes, credits and grades it is made of could not — and an empty result
   * reads as a semester in which nothing was taken, which is worse than a
   * missing one.
   */
  resultSubjects: {
    table: 'result_subjects',
    parent: null,
    /*
     * THE PRINTED FIELDS TRAVEL, THE DERIVED ONES DO NOT (OQ-049 §3).
     *
     * `internal`, `external`, `total`, `result_status` and `announced_on` are
     * what a result card prints and what the student typed; they are stored.
     * The total the marks imply, the grade the rule set implies and the backlog
     * state are all computed on read by @gradtools/academic-rules and appear
     * nowhere here — accepting a device's version of any of them would be the
     * same second engine `sgpa_asserted` already refuses to become (M9 §29).
     */
    columns: [
      'result_id',
      'subject_code',
      'subject_title',
      'internal',
      'external',
      'total',
      'result_status',
      'announced_on',
      'grade_letter',
      'grade_point',
      'credits',
      'has_see',
      'provenance',
      /*
       * What the student declared the row to be, beside how it came to be.
       * Two facts, both synced: leaving this out would land a linked row on
       * another device as an unlinked one (supabase/0006).
       */
      'catalogue_code',
      'ordinal',
    ],
  },
  attendance: {
    table: 'attendance_records',
    parent: 'profile_id',
    columns: ['semester', 'subject_code', 'subject_title', 'attended', 'conducted'],
  },
  timetable: {
    table: 'timetable_slots',
    parent: 'profile_id',
    /*
     * `activity` beside `subject_code`: a slot names a course or names an hour
     * the timetable schedules without one, and exactly one of the two is set
     * (supabase/0004). Leaving it out here would sync the course rows and
     * silently drop every activity on the way to the cloud.
     */
    columns: ['day', 'start_time', 'end_time', 'subject_code', 'activity', 'room', 'faculty'],
  },
  backlogs: {
    table: 'backlog_records',
    parent: 'profile_id',
    columns: [
      'subject_code',
      'subject_title',
      'origin_semester',
      'status',
      'attempts',
      'cleared_in_semester',
    ],
  },
} as const;

export type CollectionName = keyof typeof COLLECTION_TABLES;

/** `startedOn` → `started_on`. The wire is camelCase; the database is not. */
function toColumn(key: string): string {
  return key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

function toField(column: string): string {
  return column.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
}

/* -------------------------------------------------------------------------- */
/* The profile                                                                */
/* -------------------------------------------------------------------------- */

const PROFILE_COLUMNS = (sql: Sql) => sql`
  id::text,
  display_name     AS "displayName",
  usn,
  college_name     AS "collegeName",
  scheme_id        AS "schemeId",
  programme,
  branch,
  current_semester AS "currentSemester",
  admission_year   AS "admissionYear",
  expected_passout_year AS "expectedPassoutYear",
  entry_route      AS "entryRoute",
  to_char(identity_confirmed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "identityConfirmedAt",
  revision,
  to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
  to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "updatedAt"
`;

/**
 * This student's profile, or null.
 *
 * NO `WHERE auth_user_id = ...` CLAUSE, and that is not an omission. RLS makes
 * this query return exactly the caller's row; adding a predicate would imply
 * the query could return somebody else's without one.
 */
export async function readProfile(sql: Sql): Promise<CloudProfile | null> {
  const rows = await sql<CloudProfile[]>`
    SELECT ${PROFILE_COLUMNS(sql)} FROM student_profiles LIMIT 1
  `;
  return rows[0] ?? null;
}

export type ProfileOutcome =
  | { readonly kind: 'saved'; readonly profile: CloudProfile }
  | { readonly kind: 'conflict'; readonly server: CloudProfile };

export async function upsertProfile(sql: Sql, input: ProfileInput): Promise<ProfileOutcome> {
  const existing = await readProfile(sql);

  if (existing === null) {
    /*
     * `auth_user_id` is left to its DEFAULT of `auth.uid()`. The client never
     * supplies it, so there is no path by which a profile could be created
     * belonging to anyone but the caller — and the INSERT policy would refuse
     * it anyway.
     */
    const rows = await sql<CloudProfile[]>`
      INSERT INTO student_profiles (
        display_name, usn, college_name, scheme_id, programme, branch, current_semester,
        admission_year, expected_passout_year, entry_route, identity_confirmed_at
      )
      VALUES (
        ${input.displayName ?? null}, ${input.usn ?? null}, ${input.collegeName ?? null},
        ${input.schemeId}, ${input.programme ?? null}, ${input.branch ?? null},
        ${input.currentSemester ?? null},
        ${input.admissionYear ?? null}, ${input.expectedPassoutYear ?? null},
        ${input.entryRoute ?? null}, ${input.identityConfirmedAt ?? null}
      )
      ON CONFLICT (auth_user_id) DO NOTHING
      RETURNING ${PROFILE_COLUMNS(sql)}
    `;
    // No row: another request created the profile between our read and this
    // INSERT. DO NOTHING rather than catching 23505, because a failed statement
    // would abort the caller's transaction and the re-read with it.
    if (rows[0] === undefined) return profileConflict(sql);
    return { kind: 'saved', profile: rows[0] };
  }

  // A client that read revision 3 and writes while the server is at 4 is
  // working from something it has not seen. That is a conflict, not an update.
  // A client that sends no base has seen nothing: same answer, never a blind overwrite.
  if (input.baseRevision === undefined || input.baseRevision !== existing.revision) {
    return { kind: 'conflict', server: existing };
  }

  const rows = await sql<CloudProfile[]>`
    UPDATE student_profiles SET
      display_name     = ${input.displayName ?? null},
      usn              = ${input.usn ?? null},
      college_name     = ${input.collegeName ?? null},
      scheme_id        = ${input.schemeId},
      programme        = ${input.programme ?? null},
      branch           = ${input.branch ?? null},
      current_semester = ${input.currentSemester ?? null},
      admission_year   = ${input.admissionYear ?? null},
      expected_passout_year = ${input.expectedPassoutYear ?? null},
      entry_route      = ${input.entryRoute ?? null},
      identity_confirmed_at = ${input.identityConfirmedAt ?? null}
    WHERE revision = ${input.baseRevision}
    RETURNING ${PROFILE_COLUMNS(sql)}
  `;
  // Zero rows: a concurrent write moved the revision after our read.
  if (rows[0] === undefined) return profileConflict(sql);
  return { kind: 'saved', profile: rows[0] };
}

async function profileConflict(sql: Sql): Promise<ProfileOutcome> {
  const server = await readProfile(sql);
  if (server === null) throw new Error('profile conflict but no profile row is visible');
  return { kind: 'conflict', server };
}

/* -------------------------------------------------------------------------- */
/* Pull                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Everything that changed since a cursor, deletions included (without content).
 *
 * `since === null` means "everything", which is what a new device needs.
 */
export async function pullChanges(
  sql: Sql,
  since: string | null,
  only?: string,
): Promise<SyncRecord[]> {
  const records: SyncRecord[] = [];

  for (const [collection, spec] of Object.entries(COLLECTION_TABLES)) {
    if (only !== undefined && only !== collection) continue;

    const rows = await sql<Record<string, unknown>[]>`
      SELECT * FROM ${sql(spec.table)}
      WHERE (${since}::timestamptz IS NULL OR updated_at > ${since}::timestamptz)
      ORDER BY updated_at, id
    `;

    for (const row of rows) records.push(toRecord(collection as CollectionName, row));
  }

  const gone = await sql<TombstoneRow[]>`
    SELECT collection, record_id::text, revision, deleted_at FROM record_tombstones
    WHERE (${since}::timestamptz IS NULL OR deleted_at > ${since}::timestamptz)
      AND (${only ?? null}::text IS NULL OR collection = ${only ?? null}::text)
    ORDER BY deleted_at, record_id
  `;
  for (const row of gone) records.push(toTombstone(row));

  return records;
}

const NUMERIC_COLUMNS: ReadonlySet<string> = new Set([
  'sgpa_asserted',
  'internal',
  'external',
  'total',
  'grade_point',
  'credits',
]);
const TIME_COLUMNS: ReadonlySet<string> = new Set(['start_time', 'end_time']);

/**
 * A value in the form the device sent it. The driver hands back `"8.50"` for
 * 8.5, `09:00:00` for 09:00 and a Date for a plain day; sent as they are, a
 * device sees its own record as changed elsewhere, and a second one stores
 * marks as text.
 */
function toWire(column: string, value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (NUMERIC_COLUMNS.has(column)) return Number(value);
  if (TIME_COLUMNS.has(column)) return String(value).slice(0, 5);
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

/** A stored row as it travels: the allowlisted columns, and never a deleted one. */
function toRecord(collection: CollectionName, row: Record<string, unknown>): SyncRecord {
  const data: Record<string, unknown> = {};
  for (const column of COLLECTION_TABLES[collection].columns) {
    data[toField(column)] = toWire(column, row[column]);
  }
  return {
    id: String(row.id),
    collection,
    revision: Number(row.revision),
    updatedAt: new Date(row.updated_at as string).toISOString(),
    deletedAt: null,
    data,
  };
}

/* -------------------------------------------------------------------------- */
/* Deletion (supabase/0015)                                                   */
/* -------------------------------------------------------------------------- */

interface TombstoneRow {
  readonly collection: SyncRecord['collection'];
  readonly record_id: string;
  readonly revision: number;
  readonly deleted_at: Date | string;
}

/** What is left of a deleted record: that it is gone, and since when. No content. */
function toTombstone(row: TombstoneRow): SyncRecord {
  const at = new Date(row.deleted_at).toISOString();
  return {
    id: row.record_id,
    collection: row.collection,
    revision: Number(row.revision),
    updatedAt: at,
    deletedAt: at,
    data: {},
  };
}

async function readTombstone(
  sql: Sql,
  collection: CollectionName,
  id: string,
): Promise<SyncRecord | null> {
  const [row] = await sql<TombstoneRow[]>`
    SELECT collection, record_id::text, revision, deleted_at FROM record_tombstones
    WHERE collection = ${collection} AND record_id = ${id}::uuid
  `;
  return row === undefined ? null : toTombstone(row);
}

/**
 * Erases one record the caller already holds a row lock on.
 *
 * A result's subject rows go with it by foreign key, so each gets its own line
 * first: another device tracks them separately. The lock is what makes that
 * list complete, because adding a subject needs a share lock on the same row.
 */
async function erase(sql: Sql, collection: CollectionName, id: string): Promise<void> {
  const { table } = COLLECTION_TABLES[collection];
  if (collection === 'results') {
    await sql`
      INSERT INTO record_tombstones (collection, record_id, revision)
      SELECT 'resultSubjects', id, revision + 1 FROM result_subjects WHERE result_id = ${id}::uuid
    `;
  }
  await sql`
    INSERT INTO record_tombstones (collection, record_id, revision)
    SELECT ${collection}, id, revision + 1 FROM ${sql(table)} WHERE id = ${id}::uuid
  `;
  await sql`DELETE FROM ${sql(table)} WHERE id = ${id}::uuid`;
}

/* -------------------------------------------------------------------------- */
/* Push                                                                       */
/* -------------------------------------------------------------------------- */

export interface PushInput {
  readonly id: string;
  readonly collection: string;
  readonly baseRevision: number | null;
  readonly deleted: boolean;
  readonly data: Record<string, unknown>;
}

/**
 * Applies one record, or reports why it could not be.
 *
 * The record's id is chosen by the DEVICE (a uuid), which is what lets a
 * student create records offline and sync them later without a round trip
 * (M9 §40). That is safe here because the row is still owned by `auth.uid()`
 * and RLS still applies: a device can choose an id, it cannot choose an owner.
 */
export async function pushRecord(
  sql: Sql,
  profileId: string,
  input: PushInput,
): Promise<SyncOutcome> {
  const spec = COLLECTION_TABLES[input.collection as CollectionName];
  if (spec === undefined) {
    return {
      id: input.id,
      collection: input.collection as SyncOutcome['collection'],
      status: 'rejected',
      server: null,
      reason: 'That is not a collection GradTools syncs.',
    };
  }

  const collection = input.collection as CollectionName;

  /*
   * LOCKED, so two devices touching one record take turns: whoever comes second
   * sees what the first one did, instead of a revision that is about to change.
   */
  const [current] = await sql<{ revision: number }[]>`
    SELECT revision FROM ${sql(spec.table)} WHERE id = ${input.id}::uuid FOR UPDATE
  `;

  /*
   * DELETED IS FINAL. Asking again is answered the same way, so a retry is
   * safe. Anything else is an old copy, and storing it would bring back what
   * the student deleted, whatever revision the device names.
   */
  if (current === undefined) {
    const gone = await readTombstone(sql, collection, input.id);
    if (gone !== null) {
      return {
        id: input.id,
        collection,
        status: input.deleted ? 'applied' : 'conflict',
        server: gone,
        reason: input.deleted
          ? null
          : 'This was deleted from your account, so it was not uploaded again. Delete it here too, or add it again as a new record.',
      };
    }
  }

  /*
   * Three ways this can be a conflict, and all three are reported rather than
   * guessed at:
   *
   *   the device thinks it is new, but the server has it     → conflict
   *   the device names a revision the server has moved past  → conflict
   *   the device names a revision for a row that is gone     → conflict
   */
  if (current === undefined && input.baseRevision !== null) {
    return {
      id: input.id,
      collection: input.collection as SyncOutcome['collection'],
      status: 'conflict',
      server: null,
      reason: 'This record no longer exists in the cloud.',
    };
  }

  if (current !== undefined && input.baseRevision !== current.revision) {
    const server = await readOne(sql, input.collection as CollectionName, input.id);
    return {
      id: input.id,
      collection: input.collection as SyncOutcome['collection'],
      status: 'conflict',
      server,
      reason: 'This record changed on another device.',
    };
  }

  /*
   * DELETE BEFORE FIRST SYNC (M9.1 §2).
   *
   * A record created and deleted on one device before it ever reached the
   * cloud: the device thinks it is new (`baseRevision === null`) and is asking
   * for it to be gone. Falling through to the insert below would CREATE the row
   * — resurrecting, as a live record, something the student deleted.
   *
   * THE END STATE IS ABSENCE, NOT A TOMBSTONE. A tombstone marks a row other
   * devices have seen and must stop showing; no other device ever saw this one,
   * so writing a row in order to say it does not exist would be a row that
   * exists for no reader. Absence is also idempotent — a retried push finds
   * nothing again and answers the same way.
   *
   * Reported as `applied` because it is: the cloud now matches what the device
   * asked for. That is also what makes the client stop tracking it.
   */
  if (current === undefined && input.deleted) {
    return {
      id: input.id,
      collection: input.collection as SyncOutcome['collection'],
      status: 'applied',
      server: null,
      reason: null,
    };
  }

  // Only allowlisted columns, and only ones the payload actually carries.
  const entries = spec.columns
    .map((column) => [column, input.data[toField(column)]] as const)
    .filter(([, value]) => value !== undefined);

  /*
   * EACH RECORD GETS ITS OWN SAVEPOINT (M9.1 §1).
   *
   * A push is many records in one transaction, and a constraint violation
   * ABORTS a PostgreSQL transaction — every statement after it fails too, and
   * the commit fails even if the application caught the error. So one bad
   * record would silently take the whole push with it, which is the opposite of
   * the per-record outcomes this endpoint promises (docs/specs/10 §10.16).
   *
   * A savepoint rolls back exactly the failed record and leaves the rest of the
   * transaction usable.
   */
  try {
    // `savepoint` exists on a transaction handle, which is what `withUser`
    // hands every caller here — the shared `Sql` alias just does not name it.
    await (sql as unknown as SavepointCapable).savepoint(async (tx: Sql) => {
      if (current === undefined) {
        /*
         * The id comes from the DEVICE and is written directly, which is what
         * lets a student create records offline and sync them later without a
         * round trip (M9 §40). Safe because a device can choose an id and cannot
         * choose an owner: `auth_user_id` defaults to `auth.uid()` and the INSERT
         * policy refuses anything else.
         */
        const row: Record<string, unknown> = { id: input.id };
        /*
         * The parent is the SERVER's to set for every collection whose parent is
         * the profile. `resultSubjects` is the exception: its parent is another
         * record, supplied in `data` and guaranteed by a composite foreign key to
         * belong to the same student (docs/specs/09 §9.19).
         */
        if (spec.parent !== null) row[spec.parent] = profileId;
        for (const [column, value] of entries) row[column] = value;
        await tx`INSERT INTO ${tx(spec.table)} ${tx(row as Record<string, never>)}`;
      } else if (input.deleted) {
        await erase(tx, collection, input.id);
      } else if (entries.length > 0) {
        // ONE statement: a check across two columns (attended within conducted)
        // would refuse a valid edit seen half done.
        const change = Object.fromEntries(entries) as Record<string, never>;
        await tx`UPDATE ${tx(spec.table)} SET ${tx(change)} WHERE id = ${input.id}::uuid`;
      }
    });
  } catch (error) {
    /*
     * A CHECK constraint refusing the row is a REJECTION with a reason, never a
     * 500 and never a silent drop. The student needs to know their edit did not
     * land, and which one (M9 §68).
     */
    return {
      id: input.id,
      collection: input.collection as SyncOutcome['collection'],
      status: 'rejected',
      server: null,
      reason: reasonFor(error),
    };
  }

  return {
    id: input.id,
    collection: input.collection as SyncOutcome['collection'],
    status: 'applied',
    server: input.deleted
      ? await readTombstone(sql, collection, input.id)
      : await readOne(sql, collection, input.id),
    reason: null,
  };
}

/** One record as it travels, or null when it is not this student's. */
async function readOne(
  sql: Sql,
  collection: CollectionName,
  id: string,
): Promise<SyncRecord | null> {
  const spec = COLLECTION_TABLES[collection];
  const [row] = await sql<Record<string, unknown>[]>`
    SELECT * FROM ${sql(spec.table)} WHERE id = ${id}::uuid
  `;
  return row === undefined ? null : toRecord(collection, row);
}

/**
 * A database error, in words a student can act on.
 *
 * The constraint name is NOT returned. It names internal schema detail, and
 * "attendance_attended_within_conducted" tells a student nothing that
 * "You cannot attend more classes than were held" does not say better
 * (M9 §46).
 */
function reasonFor(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (message.includes('attendance_attended_within_conducted')) {
    return 'Classes attended cannot be more than classes held.';
  }
  if (message.includes('timetable_slot_ends_after_it_starts')) {
    return 'A timetable slot has to end after it starts.';
  }
  if (message.includes('duplicate key')) {
    return 'A record like this already exists.';
  }
  /*
   * The composite key that ties a subject row to its result. A student can only
   * reach this by naming a result that is not theirs, so the message says what
   * is true without confirming that somebody else's result exists (M9.1 §3).
   */
  if (message.includes('result_subjects_belong_to_their_result')) {
    return 'That subject does not belong to one of your results.';
  }
  if (message.includes('foreign key')) {
    return 'That record refers to something that does not exist.';
  }
  return 'That record was not valid and was not saved.';
}

export { toColumn };
