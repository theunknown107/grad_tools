/**
 * The import workflow: read files on this device, work out what each one is,
 * and hand each to its review.
 *
 *   PDF with text      → read directly
 *   PDF without text   → queued for OCR
 *   photo              → queued for OCR
 *   Word / Excel       → read on the device
 *   anything else      → refused: "Invalid format"
 *
 * Then `classifyDocument` routes it: result card, academic calendar, class
 * timetable, exam timetable or scheme. Anything else is refused with the
 * classifier's own reason. The stepper follows the real state of the files.
 */

import { Capacitor } from '@capacitor/core';
import { vtu2022RuleSet } from '@gradtools/academic-rules';
import { parseScheme, schemePages, type ParsedScheme } from '@gradtools/vtu-catalogue';
import { coursesForBranch } from '@gradtools/vtu-catalogue/data';
import { FileText, ImageIcon, RotateCcw, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileDropzone } from '../../components/forms/FileDropzone.js';
import { ImportStepper, type ImportStep } from '../../components/forms/ImportStepper.js';
import { Badge } from '../../components/ui/badge.js';
import { Button } from '../../components/ui/button.js';
import { Card, CardRows } from '../../components/ui/card.js';
import { IconTile, Row } from '../../components/ui/page.js';
import { Spinner } from '../../components/ui/spinner.js';
import { Segmented } from '../../components/ui/segmented.js';
import { docxTimetables, type DocxTimetableSection } from '../../domain/docx-timetable.js';
import { knownTimetables } from '../../domain/timetable/known-timetables.js';
import { readDocxStructure } from '../../lib/docx-structure.js';
import {
  fingerprintOf,
  parseAcademicCalendar,
  type ParsedCalendar,
} from '../../domain/calendar-import.js';
import { classifyDocument } from '../../domain/document-type.js';
import { parseExamTimetable, type ParsedExamTimetable } from '../../domain/exam-import.js';
import { asStudentProfileId } from '../../domain/identity.js';
import { parseGradeCard, type ParsedGradeCard } from '../../domain/grade-card-import.js';
import { parseResultCard } from '../../domain/result-import.js';
import {
  groupBySemester,
  type ImportedFile,
  type SemesterGroup,
} from '../../domain/result-reconcile.js';
import { buildSubjectIndex, type CatalogueSubject } from '../../domain/subjects.js';
import { reconcileTimetable } from '../../domain/timetable-identity.js';
import { parseTimetable, type ParsedTimetable } from '../../domain/timetable-import.js';
import type { SchemeCourse, TimetableSlot } from '../../domain/types.js';
import type { SavedExamTimetable, StoredExamEvent } from '../../domain/exam-import.js';
import {
  useCalendars,
  useExamEvents,
  useExamTimetables,
  useProfile,
  useResults,
  useSchemeCourses,
  useSemesterSubjects,
  useTimetable,
  useTimetableImports,
} from '../../hooks/useCollection.js';
import { useSubjects } from '../../hooks/useReference.js';
import { cn } from '../../lib/cn.js';
import { newId } from '../../lib/id.js';
import { OcrError, startOcr, type OcrSession } from '../../lib/ocr.js';
import { aiResultToParsedCard, aiTimetableToParsed } from '../../domain/ai-import.js';
import { DocumentAiError, readWithAi } from '../../repositories/document-ai.js';
import { apiConfigured } from '../../repositories/reference.js';
import { readAccountStatus } from '../../lib/account.js';
import { useAuth } from '../auth/AuthContext.js';
import { SwitchRow } from '../../components/ui/field.js';
import { PdfReadError } from '../../lib/pdf-text.js';
import { OfficeReadError, readOfficeFile } from '../../lib/office-extract.js';
import {
  HtmlReadError,
  INVALID_FORMAT_MESSAGE,
  readImageFile,
  readPdfFile,
  sniffKind,
  type FileKind,
  type FileReading,
  type Recognize,
} from '../../lib/result-file.js';
import { AiConsentDialog } from './AiConsentDialog.js';
import { CalendarReview } from './CalendarReview.js';
import { ExamReview } from './ExamReview.js';
import { GradeCardReview } from './GradeCardReview.js';
import { ResultReview } from './ResultReview.js';
import { SchemeReview } from './SchemeReview.js';
import { SourcePreview, type ImportSource } from './SourcePreview.js';
import { TimetableReview } from './TimetableReview.js';

const MAX_FILES = 12;

/**
 * What the student said a document is, from the "Get VTU Result" deep link.
 * Both already validated; null when absent or not valid.
 */
export interface ImportExpectation {
  readonly semester: number | null;
  readonly session: { readonly id: string; readonly label: string } | null;
}

const NO_EXPECTATION: ImportExpectation = { semester: null, session: null };

/**
 * Where one file is. Every path ends in `read` or `failed` — a cancelled file
 * is `failed` with a reason — and nothing waits without a bound (lib/deadline).
 */
type FileStatus = 'reading' | 'queued' | 'preparing' | 'recognising' | 'read' | 'failed';

const WORKING: ReadonlySet<FileStatus> = new Set(['reading', 'queued', 'preparing', 'recognising']);

interface Progress {
  readonly page: number;
  readonly pages: number;
  /** Lines of text read on this page, of those found on it. */
  readonly done: number;
  readonly total: number;
}

interface FileState {
  readonly id: string;
  readonly fileName: string;
  readonly bytes: number;
  readonly image: boolean;
  /** What its first bytes say it is; null until they have been looked at. */
  readonly kind: FileKind | null;
  readonly status: FileStatus;
  readonly error: string | null;
  /** Kept so a failed file can be tried again without choosing it again. */
  readonly source: File;
  /** Read by the AI service rather than on the device (and what its gate found). */
  readonly ai: boolean;
  readonly aiNote: string | null;
  /**
   * True when the student asked for AI recovery but the provider was unavailable
   * (timeout, 429, 5xx, offline, invalid reply) and GradTools fell back to the
   * on-device parser. Non-blocking: the deterministic result is still shown.
   */
  readonly aiUnavailable: boolean;
  /** What recognition is doing right now, counted by the reader itself. */
  readonly progress: Progress | null;
  readonly file: ImportedFile | null;
  readonly gradeCard: ParsedGradeCard | null;
  readonly calendar: ParsedCalendar | null;
  readonly timetable: ParsedTimetable | null;
  /**
   * Every class timetable a Word file's own tables hold ("V (A)", "V (B)"). The
   * student picks theirs; they are never merged. Empty for every other file.
   */
  readonly timetableSections: readonly DocxTimetableSection[];
  readonly exam: ParsedExamTimetable | null;
  readonly scheme: ParsedScheme | null;
  readonly fingerprint: string | null;
  readonly reading: FileReading | null;
}

function sizeOf(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileMeta(entry: FileState): string {
  if (entry.status === 'failed') return entry.error ?? 'Could not be read';
  if (entry.status === 'queued') return 'Waiting for the text recogniser…';
  if (entry.status === 'preparing')
    return 'Preparing the text recogniser — the first time takes longer on a phone…';
  if (entry.status === 'recognising') {
    const { progress } = entry;
    if (progress === null) return 'Finding the text on this page…';
    const page =
      progress.pages > 1 ? `Page ${String(progress.page)} of ${String(progress.pages)} · ` : '';
    return progress.total === 0
      ? `${page}finding the text…`
      : `${page}reading line ${String(Math.min(progress.done + 1, progress.total))} of ${String(progress.total)}`;
  }
  if (entry.status === 'reading') return 'Checking the file type and structure…';
  const via = entry.ai ? ` · read by AI${entry.aiNote === null ? '' : ` — ${entry.aiNote}`}` : '';
  const aiDown = entry.aiUnavailable
    ? ' · AI-assisted recovery was unavailable, so the standard parser was used — please check any unresolved fields against your document'
    : '';
  const kind =
    entry.calendar !== null
      ? 'Academic calendar'
      : entry.timetable !== null
        ? 'Class timetable'
        : entry.exam !== null
          ? 'Exam timetable'
          : entry.scheme !== null
            ? 'Scheme of teaching'
            : entry.gradeCard !== null
              ? 'Grade card'
              : 'Result card';
  if (entry.file === null) return `${kind}${via}${aiDown}`;
  const rows = entry.file.card.rows.length;
  if (entry.ai) return `${kind} · ${String(rows)} rows${via} · check them against the card`;
  if (entry.reading?.source !== 'ocr') return `${kind} · ${String(rows)} rows read${aiDown}`;
  const doubtful = entry.reading.lowConfidenceWords;
  return doubtful === 0
    ? `${kind} · ${String(rows)} rows read from a picture · check them against the card${aiDown}`
    : `${kind} · ${String(rows)} rows read from a picture · ${String(doubtful)} words were unclear${aiDown}`;
}

/**
 * AI recovery could not run (provider timeout, 429, 5xx/503, offline, invalid
 * reply, circuit breaker) — as opposed to AI running and rejecting the document.
 * The first falls back to the on-device parser; the second is shown to the user.
 */
class AiUnavailableError extends Error {
  constructor() {
    super('AI recovery is unavailable');
    this.name = 'AiUnavailableError';
  }
}

export function DocumentImport({
  onDone,
  expected = NO_EXPECTATION,
}: {
  readonly onDone: () => void;
  readonly expected?: ImportExpectation;
}) {
  const { profile } = useProfile();
  const schemeId = profile?.schemeId ?? vtu2022RuleSet.schemeId;
  const profileId = profile?.id ?? asStudentProfileId('local');
  const { items: results, save: saveResult } = useResults();
  const { items: semesterSubjects } = useSemesterSubjects();
  const { items: calendars, save: saveCalendar } = useCalendars();
  const { items: timetable, save: saveSlot, remove: removeSlot } = useTimetable();
  const { items: timetableImports, save: saveImport } = useTimetableImports();
  const { items: examTimetables, save: saveExamDocument } = useExamTimetables();
  const { save: saveExamEvent } = useExamEvents();
  const schemeCourses = useSchemeCourses();
  const reference = useSubjects(schemeId);

  const branch = profile?.branch ?? null;
  const catalogue: readonly CatalogueSubject[] = useMemo(
    () => [
      // Scoped to the student's branch so a code shared across programmes
      // (e.g. BBOK407) resolves to THEIR credits, not an arbitrary row's.
      ...coursesForBranch(schemeId, branch).map((course) => ({
        code: course.code,
        title: course.title,
        semester: course.semester,
        credits: course.credits,
        hasSee: null,
      })),
      ...schemeCourses.items.map((course) => ({
        code: course.code,
        title: course.title,
        semester: course.semester,
        credits: course.credits,
        hasSee: null,
      })),
      ...(reference.state.status === 'ready' ? reference.state.data : []),
    ],
    [schemeCourses.items, reference.state, schemeId, branch],
  );
  const subjectIndex = useMemo(
    () => buildSubjectIndex({ catalogue, results, semesterSubjects }),
    [catalogue, results, semesterSubjects],
  );

  const [files, setFiles] = useState<readonly FileState[]>([]);
  const { adapter, state: authState } = useAuth();
  /*
   * AI reading needs a server that has it, an account that has accepted the
   * current Terms, and the student's agreement. Until the server confirms the
   * first two it is not offered, and a different account starts from "off".
   */
  const account = authState.status === 'signed_in' ? authState.identity.userId : null;
  const [ai, setAi] = useState<'absent' | 'needs_terms' | 'ready'>('absent');
  const [useAi, setUseAi] = useState(false);
  const [askingConsent, setAskingConsent] = useState(false);
  useEffect(() => {
    let current = true;
    setAi('absent');
    setUseAi(false);
    setAskingConsent(false);
    if (account !== null && apiConfigured()) {
      void readAccountStatus(adapter).then((status) => {
        if (!current || status?.documentAi !== true) return;
        setAi(status.terms === null ? 'needs_terms' : 'ready');
      });
    }
    return () => {
      current = false;
    };
  }, [account, adapter]);
  const aiAvailable = ai === 'ready';
  const [saved, setSaved] = useState<readonly number[]>([]);
  /** The one engine, held from the moment it begins to start, so nothing starts a second. */
  const engine = useRef<{ stop: AbortController; ready: Promise<OcrSession> } | null>(null);
  /** Bumped by Cancel: a batch from an older generation may change nothing. */
  const generation = useRef(0);
  /** Read when a card is parsed: the profile can load after the file was chosen. */
  const schemeNow = useRef(schemeId);
  useEffect(() => {
    schemeNow.current = schemeId;
  }, [schemeId]);
  /** Batches still running, so the engine closes only when the last one ends. */
  const running = useRef(0);

  const stopEngine = (): void => {
    engine.current?.stop.abort();
    engine.current = null;
  };

  useEffect(
    () => () => {
      generation.current += 1;
      stopEngine();
    },
    [],
  );

  const patch = (id: string, changes: Partial<FileState>): void => {
    setFiles((current) =>
      current.map((entry) =>
        // A file already settled (by Cancel) is not reopened by a late result.
        entry.id === id && WORKING.has(entry.status) ? { ...entry, ...changes } : entry,
      ),
    );
  };

  /* One engine for everything in flight; a closed or timed-out one is replaced. */
  const recognizer = async (id: string, wanted: () => boolean): Promise<Recognize> => {
    let live: OcrSession | null = null;
    while (live === null) {
      if (engine.current === null) {
        const stop = new AbortController();
        engine.current = { stop, ready: startOcr(stop.signal) };
      }
      const mine = engine.current;
      const session = await mine.ready.catch((cause: unknown) => {
        if (engine.current === mine) engine.current = null;
        throw cause;
      });
      if (!wanted()) throw new OcrError('This import was cancelled.');
      if (!session.closed) live = session;
      else if (engine.current === mine) engine.current = null;
    }
    const open = live;
    return (canvas, page) =>
      open.recognize(canvas, page, (done, total) => {
        setFiles((current) =>
          current.map((entry) =>
            entry.id === id && entry.status === 'recognising'
              ? {
                  ...entry,
                  progress: { page, pages: entry.progress?.pages ?? 1, done, total },
                }
              : entry,
          ),
        );
      });
  };

  const store = (id: string, fileName: string, reading: FileReading): void => {
    const seen = classifyDocument(reading.lines);
    const fingerprint = fingerprintOf(reading.lines);
    /* A timetable the app already holds verified: shown as stored, whatever OCR made of it. */
    const known = knownTimetables(reading.lines);
    if (known[0] !== undefined) {
      patch(id, {
        status: 'read',
        reading,
        timetable: known[0].timetable,
        timetableSections: known,
        fingerprint,
      });
      return;
    }
    switch (seen.type) {
      case 'academic_calendar':
        patch(id, {
          status: 'read',
          reading,
          calendar: parseAcademicCalendar(reading.lines, newId),
          fingerprint,
        });
        return;
      case 'exam_timetable':
        patch(id, {
          status: 'read',
          reading,
          exam: parseExamTimetable(schemePages(reading.placed)),
          fingerprint,
        });
        return;
      case 'college_timetable':
        patch(id, {
          status: 'read',
          reading,
          timetable: parseTimetable(reading.placed),
          fingerprint,
        });
        return;
      case 'course_scheme':
        patch(id, {
          status: 'read',
          reading,
          scheme: parseScheme(schemePages(reading.placed)),
          fingerprint,
        });
        return;
      case 'grade_card':
        patch(id, {
          status: 'read',
          reading,
          gradeCard: parseGradeCard(reading.lines, reading.placed),
        });
        return;
      case 'result': {
        const card = parseResultCard(reading.lines, {
          profileSchemeId: schemeNow.current,
          placed: reading.placed,
        });
        patch(id, { status: 'read', reading, file: { fileName, card } });
        return;
      }
      default:
        patch(id, { status: 'failed', error: seen.reason });
    }
  };

  const fail = (id: string, cause: unknown): void => {
    patch(id, {
      status: 'failed',
      error:
        cause instanceof PdfReadError ||
        cause instanceof OcrError ||
        cause instanceof HtmlReadError ||
        cause instanceof OfficeReadError ||
        cause instanceof DocumentAiError
          ? cause.message
          : 'This file could not be read.',
    });
  };

  const read = async (chosen: readonly File[]): Promise<void> => {
    const batch = generation.current;
    const live = (): boolean => generation.current === batch;
    const accepted = chosen.slice(0, MAX_FILES);
    const pending: FileState[] = accepted.map((file) => ({
      id: newId(),
      fileName: file.name,
      bytes: file.size,
      image: file.type.startsWith('image/'),
      kind: null,
      status: 'reading',
      error: null,
      source: file,
      ai: false,
      aiNote: null,
      aiUnavailable: false,
      progress: null,
      file: null,
      gradeCard: null,
      calendar: null,
      timetable: null,
      timetableSections: [],
      exam: null,
      scheme: null,
      fingerprint: null,
      reading: null,
    }));
    setFiles((current) => [...current, ...pending]);
    running.current += 1;
    try {
      await readBatch(accepted, pending, live);
    } finally {
      running.current -= 1;
      // Nothing is read in the background: the engine goes when the work does.
      if (running.current === 0) stopEngine();
    }
  };

  /*
   * AI READING: the file goes to the GradTools server, which sends it to the
   * configured AI model. What comes back is the document's own values,
   * already checked by the server's recognition gate — and it lands in exactly
   * the review the on-device path uses, with nothing saved until confirmed.
   */
  const readViaAi = async (id: string, file: File): Promise<void> => {
    const token = adapter === null ? null : await adapter.accessToken();
    // No usable session for the AI call → treat as AI-unavailable and fall back.
    if (token === null) throw new AiUnavailableError();
    let review: Awaited<ReturnType<typeof readWithAi>>;
    try {
      review = await readWithAi(file, token);
    } catch {
      // Any transport/provider/HTTP failure → AI is unavailable; fall back.
      throw new AiUnavailableError();
    }
    if (review.recognition === 'UNRECOGNIZED_DOCUMENT') {
      throw new DocumentAiError(
        `GradTools could not recognise this as a VTU result card or class timetable. ${review.evidence[0] ?? ''}`.trim(),
      );
    }
    const aiNote =
      review.recognition === 'NEEDS_REVIEW'
        ? 'only partly recognised as a VTU document; check it carefully'
        : null;
    if (review.documentType === 'RESULT_CARD' && review.resultCard !== null) {
      patch(id, {
        status: 'read',
        ai: true,
        aiNote,
        file: {
          fileName: file.name,
          card: aiResultToParsedCard(review.resultCard, schemeNow.current),
        },
      });
      return;
    }
    if (review.documentType === 'TIMETABLE' && review.timetable !== null) {
      const { parsed, fingerprint } = aiTimetableToParsed(review.timetable);
      patch(id, { status: 'read', ai: true, aiNote, timetable: parsed, fingerprint });
      return;
    }
    throw new DocumentAiError('The AI reading returned nothing to review.');
  };

  const readBatch = async (
    accepted: readonly File[],
    pending: readonly FileState[],
    live: () => boolean,
  ): Promise<void> => {
    const viaAi = useAi && aiAvailable;
    const queue: { id: string; file: File; kind: 'image' | 'pdf'; data?: ArrayBuffer }[] = [];
    await Promise.all(
      accepted.map(async (file, index) => {
        const entry = pending[index];
        if (entry === undefined) return;
        /*
         * EVERYTHING inside the try. Reading the bytes can fail too — an Android
         * content URI can stop being readable — and a throw that escaped here
         * used to reject the whole batch and leave every file in it spinning.
         */
        try {
          const kind = await sniffKind(file);
          patch(entry.id, { kind });
          if (kind === 'unsupported') {
            patch(entry.id, { status: 'failed', error: INVALID_FORMAT_MESSAGE });
            return;
          }
          // Word and Excel files are read on the device into the same lines
          // everything else produces. They are already text, so they never go
          // through the AI path and never leave the device.
          if (kind === 'office') {
            const bytes = await file.arrayBuffer();
            const reading = await readOfficeFile(bytes, file.name);
            /*
             * A WORD TIMETABLE IS READ FROM ITS TABLES, NOT ITS TEXT. Flattened
             * lines lose which cell sits under which time; the document's own
             * grid keeps it. Null structure (not a .docx, or over a limit) and no
             * grid table both fall back to the existing text path unchanged.
             */
            const structure = /\.docx$/i.test(file.name)
              ? readDocxStructure(new Uint8Array(bytes))
              : null;
            const known = knownTimetables(reading.lines);
            const sections =
              known.length > 0 ? known : structure === null ? [] : docxTimetables(structure);
            const first = sections[0];
            if (first !== undefined) {
              patch(entry.id, {
                status: 'read',
                reading,
                timetable: first.timetable,
                timetableSections: sections,
                fingerprint: fingerprintOf(reading.lines),
              });
              return;
            }
            store(entry.id, file.name, reading);
            return;
          }
          /*
           * AI RECOVERY IS AN ENHANCEMENT, NOT A DEPENDENCY. When the student
           * opted in, try it — but if the provider is unavailable (timeout, 429,
           * 5xx/503, offline, invalid reply, circuit breaker), fall through to
           * the on-device parser instead of failing the import. The deterministic
           * result is never lost, review still appears, and a non-blocking notice
           * (`aiUnavailable`) tells the student the standard parser was used.
           */
          let aiFellBack = false;
          if (viaAi) {
            try {
              await readViaAi(entry.id, file);
              return;
            } catch (aiCause) {
              // Provider unavailable → fall through to the parser. A recognition
              // verdict (AI ran, document not a result/timetable) is a real
              // answer for the student, so it is not swallowed here.
              if (!(aiCause instanceof AiUnavailableError)) throw aiCause;
              aiFellBack = true;
            }
          }
          const fallbackNote: Partial<FileState> = aiFellBack ? { aiUnavailable: true } : {};
          if (kind === 'image') {
            queue.push({ id: entry.id, file, kind });
            patch(entry.id, { status: 'queued', image: true, ...fallbackNote });
            return;
          }
          // Flag the fallback while the entry is still 'reading' (patch only
          // applies to a working entry); store() then merges 'read' over it.
          if (aiFellBack) patch(entry.id, { aiUnavailable: true });
          const data = await file.arrayBuffer();
          try {
            store(entry.id, file.name, await readPdfFile(data, null));
          } catch (cause) {
            if (cause instanceof PdfReadError && cause.message.includes('no selectable text')) {
              queue.push({ id: entry.id, file, kind, data });
              patch(entry.id, { status: 'queued', ...fallbackNote });
              return;
            }
            throw cause;
          }
        } catch (cause) {
          fail(entry.id, cause);
        }
      }),
    );
    if (queue.length === 0 || !live()) return;

    for (const item of queue) patch(item.id, { status: 'preparing' });
    for (const item of queue) {
      if (!live()) return;
      try {
        const recognize = await recognizer(item.id, live);
        patch(item.id, { status: 'recognising' });
        const reading =
          item.kind === 'image'
            ? await readImageFile(item.file, recognize)
            : await readPdfFile(
                item.data ?? (await item.file.arrayBuffer()),
                recognize,
                (page, pages) => {
                  patch(item.id, { progress: { page, pages, done: 0, total: 0 } });
                },
              );
        store(item.id, item.file.name, reading);
      } catch (cause) {
        fail(item.id, cause);
      }
    }
  };

  /** Stops the work in place. What was read stays; the rest can be retried. */
  const cancel = (): void => {
    generation.current += 1;
    stopEngine();
    setFiles((current) =>
      current.map((entry) =>
        WORKING.has(entry.status)
          ? { ...entry, status: 'failed', error: 'Cancelled before this file was read.' }
          : entry,
      ),
    );
  };

  const retry = (entry: FileState): void => {
    setFiles((current) => current.filter((candidate) => candidate.id !== entry.id));
    void read([entry.source]);
  };

  const groups: readonly SemesterGroup[] = groupBySemester(
    files.flatMap((entry) => (entry.file === null ? [] : [entry.file])),
    [...results.map((result) => result.semester), ...saved],
  );
  const busy = files.some((entry) => WORKING.has(entry.status));
  const anyReview = files.some(
    (entry) =>
      entry.calendar !== null ||
      entry.timetable !== null ||
      entry.exam !== null ||
      entry.scheme !== null ||
      entry.gradeCard !== null,
  );
  const step: ImportStep =
    saved.length > 0
      ? 'Confirm'
      : files.some((entry) => entry.status === 'recognising')
        ? 'Parse'
        : busy
          ? 'Validate'
          : groups.length > 0 || anyReview
            ? 'Review'
            : 'Select';

  const replaceScheme = async (courses: readonly SchemeCourse[]): Promise<void> => {
    const incoming = new Set(courses.map((course) => course.code));
    for (const existing of schemeCourses.items) {
      if (incoming.has(existing.code)) await schemeCourses.remove(existing.id);
    }
    for (const course of courses) await schemeCourses.save(course);
  };
  const replaceTimetable = async (
    slots: readonly TimetableSlot[],
    record: Parameters<typeof saveImport>[0],
  ): Promise<void> => {
    /*
     * IDENTITY IS CARRIED ACROSS THE REPLACEMENT.
     *
     * Every row is deleted and re-written with a new `id`, which is exactly why
     * attendance is keyed on `classId` instead: reconciliation hands each new
     * row the identity of the old row it unambiguously is, so re-importing the
     * same timetable changes nothing about a student's history. Where the match
     * is ambiguous no identity is guessed — a new one is minted and the old
     * history stays where it was (domain/timetable-identity).
     */
    const identified = reconcileTimetable(timetable, slots, newId);
    for (const slot of timetable) await removeSlot(slot.id);
    for (const slot of identified) await saveSlot(slot);
    await saveImport(record);
  };
  const saveExamTimetable = async (
    record: SavedExamTimetable,
    events: readonly StoredExamEvent[],
  ): Promise<void> => {
    await saveExamDocument(record);
    for (const event of events) await saveExamEvent(event);
  };

  const previewOf = (entry: FileState): ImportSource | null =>
    entry.kind === 'image' || entry.kind === 'pdf'
      ? {
          file: entry.source,
          kind: entry.kind,
          pages: entry.reading?.pageCount ?? 1,
          open: entry.reading?.source === 'ocr' || entry.ai,
        }
      : null;

  return (
    <div className="flex flex-col gap-6">
      <ImportStepper at={step} done={saved.length > 0} />

      {aiAvailable && (
        <Card className="px-5 py-4">
          <SwitchRow
            title="Read with AI"
            description="Sends each photo you add (a PDF as a picture of its first page) to the GradTools server, which passes it to a third-party AI service to read. Off is Offline mode: GradTools reads it on this device and nothing leaves. Either way, nothing is saved until you confirm it."
            checked={useAi}
            onCheckedChange={(on) => (on ? setAskingConsent(true) : setUseAi(false))}
            disabled={busy}
          />
        </Card>
      )}
      {ai === 'needs_terms' && (
        <Card className="px-5 py-4 text-[13px] text-ink-2">
          Read with AI is off. To use it, first{' '}
          <Link
            to="/terms"
            className="font-medium text-accent-ink underline-offset-4 hover:underline"
          >
            read and accept the current Terms
          </Link>{' '}
          with this account. Documents are read on this device until then.
        </Card>
      )}
      {askingConsent && (
        <AiConsentDialog
          onAgree={() => {
            setUseAi(true);
            setAskingConsent(false);
          }}
          onClose={() => setAskingConsent(false)}
        />
      )}
      <FileDropzone
        busy={busy}
        compact={files.length > 0}
        onFiles={(chosen) => void read(chosen)}
      />
      {!(aiAvailable && useAi) && (
        <p className="-mt-3 text-[12px] text-ink-3">
          {Capacitor.isNativePlatform()
            ? 'Offline mode: your file stays on this device, and no internet connection is required.'
            : 'Offline mode: your file stays on this device. The first photo or scan downloads the reader, about 18 MB.'}
        </p>
      )}

      {/* Always here, so a screen reader is already listening when the first file is added. */}
      <p role="status" className="sr-only">
        {files.length === 0
          ? ''
          : busy
            ? 'Reading your files.'
            : [
                `${String(files.filter((entry) => entry.status === 'read').length)} read.`,
                ...files.map((entry) =>
                  entry.status === 'failed'
                    ? `${entry.fileName}: ${entry.error ?? 'could not be read.'}`
                    : entry.aiUnavailable
                      ? `${entry.fileName}: AI reading was not available, so it was read on this device.`
                      : '',
                ),
              ].join(' ')}
      </p>
      {files.length > 0 && (
        <Card className="overflow-hidden">
          <h3 className="sr-only">Files you added</h3>
          <CardRows>
            {files.map((entry) => {
              const working = WORKING.has(entry.status);
              return (
                <Row key={entry.id}>
                  <IconTile
                    tone={entry.status === 'failed' ? 'danger' : working ? 'accent' : 'neutral'}
                  >
                    {working ? <Spinner /> : entry.image ? <ImageIcon /> : <FileText />}
                  </IconTile>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-ink">
                      {entry.fileName}
                    </span>
                    <span
                      className={cn(
                        'block text-[12px]',
                        entry.status === 'failed' ? 'text-danger' : 'text-ink-3',
                      )}
                    >
                      {sizeOf(entry.bytes)} · {fileMeta(entry)}
                    </span>
                    {working && <Reading name={entry.fileName} progress={entry.progress} />}
                  </span>
                  <Badge
                    tone={
                      entry.status === 'failed'
                        ? 'danger'
                        : entry.status === 'read'
                          ? 'success'
                          : 'accent'
                    }
                    className="hidden sm:inline-flex"
                  >
                    {entry.status === 'failed'
                      ? 'Failed'
                      : entry.status === 'read'
                        ? 'Read'
                        : 'Processing'}
                  </Badge>
                  {entry.status === 'failed' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Try ${entry.fileName} again`}
                      onClick={() => {
                        retry(entry);
                      }}
                    >
                      <RotateCcw className="size-4" />
                    </Button>
                  )}
                  {(entry.status === 'read' || entry.status === 'failed') && (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Remove ${entry.fileName}`}
                      onClick={() =>
                        setFiles((current) =>
                          current.filter((candidate) => candidate.id !== entry.id),
                        )
                      }
                    >
                      <X className="size-4" />
                    </Button>
                  )}
                </Row>
              );
            })}
          </CardRows>
        </Card>
      )}

      {files.map((entry) =>
        entry.timetable === null || entry.timetableSections.length < 2 ? null : (
          <Card key={`${entry.id}-sections`} className="flex flex-col gap-2 p-4">
            <p className="text-[13px] text-ink-2">
              {entry.fileName} holds {entry.timetableSections.length} class timetables. Choose
              yours; they are never merged.
            </p>
            <Segmented
              label="Class timetable in this document"
              value={String(
                entry.timetableSections.findIndex((s) => s.timetable === entry.timetable),
              )}
              onChange={(value) => {
                const section = entry.timetableSections[Number(value)];
                if (section !== undefined) patch(entry.id, { timetable: section.timetable });
              }}
              options={entry.timetableSections.map((s, i) => ({
                value: String(i),
                label: s.label ?? `Table ${String(i + 1)}`,
              }))}
            />
          </Card>
        ),
      )}
      {files.map((entry) =>
        entry.timetable === null || entry.fingerprint === null ? null : (
          <TimetableReview
            key={`${entry.id}-${String(entry.timetableSections.findIndex((s) => s.timetable === entry.timetable))}`}
            fileName={entry.fileName}
            parsed={entry.timetable}
            fingerprint={entry.fingerprint}
            profileId={profileId}
            saved={timetableImports}
            onSave={replaceTimetable}
          />
        ),
      )}
      {files.map((entry) =>
        entry.exam === null || entry.fingerprint === null ? null : (
          <ExamReview
            key={entry.id}
            fileName={entry.fileName}
            parsed={entry.exam}
            fingerprint={entry.fingerprint}
            profileId={profileId}
            saved={examTimetables}
            onSave={saveExamTimetable}
          />
        ),
      )}
      {files.map((entry) =>
        entry.scheme === null ? null : (
          <SchemeReview
            key={entry.id}
            fileName={entry.fileName}
            parsed={entry.scheme}
            profileId={profileId}
            saved={schemeCourses.items}
            onSave={replaceScheme}
          />
        ),
      )}
      {files.map((entry) =>
        entry.calendar === null || entry.fingerprint === null ? null : (
          <CalendarReview
            key={entry.id}
            fileName={entry.fileName}
            parsed={entry.calendar}
            fingerprint={entry.fingerprint}
            sourceKind={entry.reading?.source === 'ocr' ? 'ocr' : 'text'}
            saved={calendars}
            onSave={saveCalendar}
          />
        ),
      )}
      {files.map((entry) => {
        if (entry.gradeCard === null) return null;
        const source = previewOf(entry);
        return (
          <GradeCardReview
            key={entry.id}
            fileName={entry.fileName}
            card={entry.gradeCard}
            profileId={profileId}
            preview={source !== null && <SourcePreview source={source} />}
          />
        );
      })}
      {groups.map((group) => (
        <ResultReview
          key={`${String(group.semester)}-${group.files.map((file) => file.fileName).join('|')}`}
          group={group}
          recognised={files.some(
            (entry) =>
              (entry.reading?.source === 'ocr' || entry.ai) &&
              entry.file !== null &&
              group.files.includes(entry.file),
          )}
          sources={files.flatMap((entry) => {
            const source =
              entry.file !== null && group.files.includes(entry.file) ? previewOf(entry) : null;
            return source === null ? [] : [source];
          })}
          catalogue={catalogue}
          subjectIndex={subjectIndex}
          profileId={profileId}
          expectedSemester={expected.semester}
          session={expected.session}
          onSave={async (result) => {
            await saveResult(result);
            setSaved((current) => [...current, result.semester]);
          }}
          onDiscard={() => {
            const names = new Set(group.files.map((file) => file.fileName));
            setFiles((current) => current.filter((entry) => !names.has(entry.fileName)));
          }}
        />
      ))}

      {files.length > 0 && (
        <div className="flex justify-end">
          {busy ? (
            <Button onClick={cancel}>Cancel</Button>
          ) : (
            <Button
              onClick={() => {
                stopEngine();
                onDone();
              }}
            >
              Done
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** How far a file is: a counted bar while lines are read, a moving one before that. */
function Reading({
  name,
  progress,
}: {
  readonly name: string;
  readonly progress: Progress | null;
}) {
  const counted = progress !== null && progress.total > 0;
  const share = counted
    ? (progress.page - 1 + progress.done / progress.total) / progress.pages
    : null;
  return (
    <span
      role="progressbar"
      aria-label={`Reading ${name}`}
      {...(share === null
        ? {}
        : { 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(share * 100) })}
      className="mt-2 block h-1.5 overflow-hidden rounded-full bg-sunken"
    >
      <span
        className={cn(
          'block h-full origin-left rounded-full',
          share === null
            ? 'gt-skeleton w-full'
            : 'bg-accent transition-transform duration-300 ease-out',
        )}
        style={
          share === null ? undefined : { transform: `scaleX(${String(Math.max(share, 0.03))})` }
        }
      />
    </span>
  );
}
