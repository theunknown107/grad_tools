/**
 * Repository interfaces — the storage boundary.
 *
 * Authority: docs/specs/33 §33.3, M3 continuation §6, §21, §22.
 *
 * ---------------------------------------------------------------------------
 * WHY THESE ARE ASYNC IN A LOCAL-FIRST APP
 * ---------------------------------------------------------------------------
 *
 * Stage 1 stores everything in the browser and makes no network call. A
 * synchronous localStorage API would be simpler today — and would force every
 * caller to be rewritten the day an API-backed repository arrives, because
 * that one is unavoidably async.
 *
 * Async from the start means the future swap is genuinely a swap:
 *
 *   Stage 1:  React -> RepositoryBundle -> LocalRepository -> IndexedDB
 *   Later:    React -> RepositoryBundle -> ApiRepository   -> Express -> Postgres
 *
 * This is not architecture theatre: there are no fake network calls, no
 * pretend latency, and no server code. The application is genuinely
 * local-first. Only the shape of the boundary anticipates the change.
 *
 * ---------------------------------------------------------------------------
 * WHAT REPOSITORIES DO NOT DO
 * ---------------------------------------------------------------------------
 *
 * They persist and retrieve. They never calculate. Every academic value comes
 * from @gradtools/academic-rules so that local and future server modes cannot
 * drift apart (M3 continuation §6). A repository that computed an SGPA would
 * be a second implementation of the domain.
 */

import type { SavedCalendar } from '../domain/calendar-import.js';
import type { SavedTimetable } from '../domain/timetable-import.js';
import type { SavedExamTimetable, StoredExamEvent } from '../domain/exam-import.js';
import type { NotificationPreferences, NotificationRecord } from '../domain/notifications.js';
import type {
  AttendanceRecord,
  BacklogRecord,
  CourseAttempt,
  GradeCardSemester,
  DayOverride,
  LedgerEntry,
  RemoteSnapshot,
  SemesterRecord,
  SemesterResult,
  SchemeCourse,
  SemesterSubject,
  StudentProfile,
  TimetableSlot,
} from '../domain/types.js';

export interface StudentProfileRepository {
  get(): Promise<StudentProfile | null>;
  save(profile: StudentProfile): Promise<void>;
  clear(): Promise<void>;
}

export interface AttendanceRepository {
  list(): Promise<AttendanceRecord[]>;
  upsert(record: AttendanceRecord): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface ResultRepository {
  list(): Promise<SemesterResult[]>;
  upsert(result: SemesterResult): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface TimetableRepository {
  list(): Promise<TimetableSlot[]>;
  upsert(slot: TimetableSlot): Promise<void>;
  remove(id: string): Promise<void>;
}

/* -- The eight-semester degree (M6). Same shape, same boundary. ------------ */

export interface SemesterRepository {
  list(): Promise<SemesterRecord[]>;
  upsert(record: SemesterRecord): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface SemesterSubjectRepository {
  list(): Promise<SemesterSubject[]>;
  upsert(subject: SemesterSubject): Promise<void>;
  remove(id: string): Promise<void>;
}

/**
 * The university's own course table, as read from a Scheme of Teaching.
 *
 * Reference data (Phase 7C §10). Nothing the student types may be written
 * here — see `SchemeCourse`.
 */
export interface SchemeCourseRepository {
  list(): Promise<SchemeCourse[]>;
  upsert(course: SchemeCourse): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface BacklogRepository {
  list(): Promise<BacklogRecord[]>;
  upsert(record: BacklogRecord): Promise<void>;
  remove(id: string): Promise<void>;
}

/**
 * Read state and notification preferences (M7).
 *
 * BOTH STAY ON THE DEVICE. There is no server notification table and no
 * preferences endpoint: "have I read this" is the student's business, and a
 * service that never learns it cannot leak it (M7 §40).
 *
 * Not a list repository — the whole set is read and written at once, because
 * marking everything read is one operation rather than N.
 */
export interface NotificationRepository {
  listStates(): Promise<NotificationRecord[]>;
  saveStates(records: readonly NotificationRecord[]): Promise<void>;
  getPreferences(): Promise<NotificationPreferences | null>;
  savePreferences(preferences: NotificationPreferences): Promise<void>;
}

/**
 * The full set of repositories the app depends on.
 *
 * Supplied through React context so the entire storage layer is swapped in one
 * place. Tests inject an in-memory bundle; a future release injects an
 * API-backed bundle for signed-in students while keeping the local one for
 * anonymous use.
 */
/**
 * Saved academic calendars (M10A.7).
 *
 * A LIST, not a single record, because the same term can be reissued: a
 * revision and the calendar it replaces are both facts, and which one is
 * active is a question the student answers rather than one storage settles by
 * overwriting.
 */
export interface CalendarRepository {
  list(): Promise<SavedCalendar[]>;
  upsert(calendar: SavedCalendar): Promise<void>;
  remove(id: string): Promise<void>;
}

/**
 * Timetable imports, kept for provenance and revision (M10A.8).
 *
 * The CLASSES themselves stay in `timetable`, as ordinary slots, so the day
 * view, the week view and attendance need to know nothing about documents.
 * This holds only what says which import produced them: the revision label, the
 * printed effective date, and a fingerprint so the same document is recognised.
 */
export interface TimetableImportRepository {
  list(): Promise<SavedTimetable[]>;
  upsert(record: SavedTimetable): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Exam time tables the student supplied, and the exams read out of them. */
export interface ExamTimetableRepository {
  list(): Promise<SavedExamTimetable[]>;
  upsert(record: SavedExamTimetable): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Grade-card SGPAs and credit totals the student typed (docs/specs/53). */
export interface GradeCardRepository {
  list(): Promise<GradeCardSemester[]>;
  upsert(record: GradeCardSemester): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Later sittings of courses not passed (docs/specs/53). */
export interface CourseAttemptRepository {
  list(): Promise<CourseAttempt[]>;
  upsert(record: CourseAttempt): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface ExamEventRepository {
  list(): Promise<StoredExamEvent[]>;
  upsert(record: StoredExamEvent): Promise<void>;
  remove(id: string): Promise<void>;
}

/**
 * The attendance ledger: openings, per-class occurrences and adjustments.
 *
 * THE AUTHORITY, not a cache. `AttendanceRecord` is derived from this
 * (domain/attendance `deriveCounts`), which is why this repository is stricter
 * than the others in two ways:
 *
 * - a failed write THROWS rather than returning quietly. A dropped counter
 *   update is a stale number; a dropped ledger write is a class the student
 *   recorded and the product then denies all knowledge of;
 * - a committed `AttendanceAdjustment` cannot be written or removed at all. Its
 *   undo window is a rollback, not an edit, and once it has closed the only way
 *   to correct the figure is another adjustment.
 *
 * DEVICE-LOCAL in this phase: it is not part of `useSync.COLLECTIONS`.
 */
export interface AttendanceLedgerRepository {
  list(): Promise<LedgerEntry[]>;
  upsert(entry: LedgerEntry): Promise<void>;
  remove(id: string): Promise<void>;
}

/**
 * What one date did to the recurring week: cancelled, replaced, added, removed.
 *
 * Keyed `${date}:${classId}`, so one occurrence can never hold two
 * contradictory instructions. DEVICE-LOCAL in this phase.
 */
export interface DayOverrideRepository {
  list(): Promise<DayOverride[]>;
  upsert(override: DayOverride): Promise<void>;
  remove(id: string): Promise<void>;
}

/**
 * Synced attendance aggregates this device has SEEN and not adopted.
 *
 * An observation, never a fact: nothing here changes a number until the student
 * adopts it. DEVICE-LOCAL, and deliberately so — if it synced, two devices
 * could take turns reacting to each other.
 */
export interface RemoteSnapshotRepository {
  list(): Promise<RemoteSnapshot[]>;
  upsert(snapshot: RemoteSnapshot): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface RepositoryBundle {
  readonly profile: StudentProfileRepository;
  readonly attendance: AttendanceRepository;
  readonly results: ResultRepository;
  readonly timetable: TimetableRepository;
  readonly semesters: SemesterRepository;
  readonly semesterSubjects: SemesterSubjectRepository;
  readonly backlogs: BacklogRepository;
  readonly notifications: NotificationRepository;
  readonly calendars: CalendarRepository;
  readonly timetableImports: TimetableImportRepository;
  readonly attendanceLedger: AttendanceLedgerRepository;
  readonly timetableOverrides: DayOverrideRepository;
  readonly remoteSnapshots: RemoteSnapshotRepository;
  readonly schemeCourses: SchemeCourseRepository;
  readonly examTimetables: ExamTimetableRepository;
  readonly examEvents: ExamEventRepository;
  readonly gradeCards: GradeCardRepository;
  readonly courseAttempts: CourseAttemptRepository;
}
