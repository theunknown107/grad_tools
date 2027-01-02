/**
 * Reading a VTU result card, and refusing to guess at the parts it cannot read.
 *
 * Authority: docs/specs/08 §8.19 · docs/specs/32 OQ-049 · M10A.6 §10–§21, §31–§33, §48
 *
 * ---------------------------------------------------------------------------
 * WHAT THIS IS, AND WHAT IT REFUSES TO BE
 * ---------------------------------------------------------------------------
 *
 * Input is LINES OF TEXT with their page number — whether they came from a
 * PDF's text layer or, one day, from OCR. Output is a structured reading of the
 * card plus a list of everything that looked wrong. Nothing here saves, and
 * nothing here decides: the student confirms a reading before it becomes their
 * academic record (§28).
 *
 * The two failure modes worth naming, because both look like success:
 *
 *   SILENT REPAIR. A card whose columns do not add up is the single most
 *   valuable thing a parser can notice, and the easiest to "fix" by recomputing
 *   the total. That turns a transcription error into a confident wrong number
 *   (§17).
 *
 *   SILENT MATCHING. `BCS403` misread as `BCS408` is a real subject code that
 *   belongs to a different course. A parser that repairs codes against a
 *   catalogue by similarity produces rows that pass every check and describe
 *   someone else's degree (§32).
 *
 * So this reports, and the review screen shows. It does not correct.
 *
 * ---------------------------------------------------------------------------
 * WHY LINES RATHER THAN WORD GEOMETRY
 * ---------------------------------------------------------------------------
 *
 * A VTU result row is one printed row: code, title, three numbers, a status
 * letter and a date, left to right. A layout-preserving text extraction keeps
 * that on one line, so a line IS the row and the columns can be taken from its
 * ends inward. Word-level geometry would be needed for a document whose rows
 * wrap unpredictably; this one does not, and building a column-clustering pass
 * for it would be machinery serving no case that exists (§46).
 *
 * The parser reads from BOTH ENDS: the code anchors the left, the trailing
 * numeric-and-status group anchors the right, and whatever lies between them is
 * the title. A title with spaces, an ampersand or a hyphen therefore needs no
 * special handling, because it is never matched — it is what is left over.
 */

import { schemeCompatibility } from './scheme-compat.js';
import { readResultTables, type TableRow, type TableText } from './result-table.js';
import type { ResultSubject } from './types.js';
import { normalizeResultSubject } from './results.js';
import { subjectKey } from './subjects.js';

/* -------------------------------------------------------------------------- */
/* What a reading can go wrong in                                             */
/* -------------------------------------------------------------------------- */

export type RowWarningKind =
  /** The printed total does not equal internal + external. Never repaired. */
  | 'total_mismatch'
  /** The code does not look like any VTU course code. */
  | 'unreadable_code'
  /** The code belongs to a scheme family other than the student's (OQ-053). */
  | 'scheme_mismatch'
  | 'equivalence_course'
  /** No title was printed between the code and the marks. */
  | 'missing_title'
  /** A status letter the card's own legend does not list. */
  | 'unknown_status'
  /** A mark is present but not a whole number. */
  | 'non_numeric_mark'
  /** No pass/fail letter was read on a row that otherwise parsed. */
  | 'missing_status'
  /** A line looked like a subject row but could not be read as one. */
  | 'unreadable_row'
  /** The row carried more numbers than a result row has columns. */
  | 'ambiguous_marks'
  /** The recogniser was unsure of a value on this row. */
  | 'low_confidence'
  /** The page printed a semester outside the 1–8 the product models (OQ-057). */
  | 'unsupported_semester';

export interface RowWarning {
  readonly kind: RowWarningKind;
  /** Shown to the student verbatim, next to the row it concerns. */
  readonly message: string;
}

export interface ParsedRow {
  readonly subjectCode: string;
  readonly subjectTitle: string;
  readonly internal: number | null;
  readonly external: number | null;
  readonly total: number | null;
  readonly resultStatus: string | null;
  readonly announcedOn: string | null;
  /** The page this row was read from, for "where did this come from" (§11). */
  readonly page: number;
  /**
   * The line exactly as it was read.
   *
   * Kept so the review screen can show the student what the parser saw, rather
   * than only what it made of it. When a reading is wrong this is the only
   * thing that explains why.
   */
  readonly sourceLine: string;
  readonly warnings: readonly RowWarning[];
}

export interface ParsedCard {
  /** Null when the document did not state one. NEVER taken from a filename (§11). */
  readonly semester: number | null;
  /**
   * The semester the page printed when it lies outside 1–8 (OQ-057), else null.
   *
   * Never stored and never offered as a choice: `semester` stays null, and the
   * import is refused with the reason rather than filed under 1–8.
   */
  readonly unsupportedSemester: number | null;
  readonly rows: readonly ParsedRow[];
  /**
   * Lines that begin with a course code but could not be read as a row.
   *
   * Shown to the student rather than discarded, because a row dropped in
   * silence is a subject missing from a semester with nothing to indicate it
   * (M10A.6C §6). The line is offered as text, for a person to compare against
   * their card — never repaired, never guessed at.
   */
  readonly unreadableRows: readonly ImportLine[];
  /**
   * Rows printed under a DIFFERENT semester's heading further down the page.
   *
   * Left out of `rows`, and shown to the student: filing them under the first
   * semester would put one semester's marks into another's SGPA.
   */
  readonly otherSemesterRows?: readonly ImportLine[];
  /**
   * Whether this document looks like a result card at all.
   *
   * False means the file is not refused outright — it means the import screen
   * says so and offers manual entry instead of presenting a confident reading
   * of something that is not a result (§48, §85).
   */
  readonly looksLikeResultCard: boolean;
  /**
   * The seat number, if printed. Extracted for CONFIRMATION CONTEXT ONLY.
   *
   * Never an identity, never an ownership check, never required to import
   * (§26, §41). It exists so a student can see they are importing their own
   * card, and for no other purpose.
   */
  readonly seatNumber: string | null;
  readonly warnings: readonly RowWarning[];
}

/* -------------------------------------------------------------------------- */
/* Recognisers                                                                */
/* -------------------------------------------------------------------------- */

/**
 * A VTU course code, in any scheme family this app can name.
 *
 * The optional leading digit is deliberate and is the M10A.3 lesson: a 2022
 * pattern run over a later-scheme code matches its tail, so `1BMATC101`
 * silently becomes `BMATC101` — a real code for a different course. Matching
 * the whole thing and reporting the mismatch is the only safe reading (§87).
 *
 * The second branch is the older schemes' two-digit year prefix (`18CS51`,
 * `21MAT11`), for the known years only. Without it an older-scheme card lost
 * every row instead of being read and compared with the student's scheme
 * (scheme-compat.ts). A USN (one leading digit), a date or a clause reference
 * such as "22OB 6.1" cannot match it.
 */
const COURSE_CODE = /^(1?B[A-Z]{2,6}\d{3}[A-Z]?|(?:10|15|17|18|21)[A-Z]{2,6}\d{2,3}[A-Z]?)\b/;

/**
 * The trailing block: three marks, then an optional status and date.
 *
 * BOTH TAILS ARE OPTIONAL, and that is a lesson from real cards rather than a
 * relaxation for its own sake. Recognition on a genuine result card dropped the
 * single status letter on three rows out of nine while reading all three marks
 * perfectly — and requiring the letter threw away the marks with it. Losing a
 * whole row because one smudged glyph was unreadable is the wrong trade: the
 * marks are the part that matters, and a missing status is reported and filled
 * in during review.
 *
 * The status also tolerates a trailing full stop or comma, because a table rule
 * next to the letter is routinely read as one. That is stripping punctuation,
 * never correcting a letter: `F` is never turned into `P` (M10A.6C §6).
 */
const TRAILING = /\s(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s+([A-Za-z]{1,2})[.,]?)?(?:\s+(\S+))?\s*$/;

/**
 * `Semester : 4`, however it is spaced or punctuated.
 *
 * One or two digits, so `Semester 10` is recognised and refused by name rather
 * than read as "not printed" (OQ-057). Not more: a year such as
 * `Semester 2024` must not become semester 2024.
 */
const SEMESTER_LINE = /semester\s*[:-]?\s*(\d{1,2})\b/i;

/** Why a document printed with semester `printed` (outside 1–8) is not imported. */
export function unsupportedSemesterMessage(printed: number): string {
  return `This document is for semester ${String(printed)}. GradTools covers semesters 1–8 (B.E./B.Tech, 2022 scheme), so it cannot be imported.`;
}

/**
 * A seat-number shape: digit, two letters, two digits, two letters, three
 * digits. Recognised only to show it back, never to trust it.
 *
 * The pattern is described rather than exemplified on purpose — a specimen here
 * would be somebody's real seat number, and this file is public.
 */
const SEAT_NUMBER = /\b(\d[A-Z]{2}\d{2}[A-Z]{2}\d{3})\b/;

/**
 * The statuses a real card legends at the foot of the page.
 *
 * An unfamiliar letter is REPORTED, not rejected: the legend is what this
 * university printed, not a closed universe, and a card carrying a seventh
 * status is a fact about the card (docs/specs/08, DEC-040).
 */
const KNOWN_STATUSES = new Set(['P', 'F', 'A', 'W', 'X', 'NE']);

/** ISO, or the `YYYY-MM-DD` a VTU card prints. Anything else is kept as text. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Cues that this is a result card rather than any other PDF.
 *
 * Two or more, so a single stray word cannot promote an arbitrary document —
 * and so a card missing one heading is not refused (§48's "do not reject
 * legitimate formatting variation").
 */
const CARD_CUES = [
  /university\s+seat\s+number/i,
  /provisional\s+result/i,
  /internal\s+marks/i,
  /external\s+marks/i,
  /announced\s*\/?\s*updated/i,
  /visvesvaraya\s+technological/i,
];

export interface ImportLine {
  readonly text: string;
  readonly page: number;
}

/** Below this (0-100) a recognised row is put in front of the student to check. */
export const SURE = 80;

/* -------------------------------------------------------------------------- */
/* Parsing                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * A row with the table's own vertical rules taken out.
 *
 * A ruled table read from a picture brings its borders along as pipes, landing
 * INSIDE the row: `38 | 18 56 P`. The marks pattern wants three numbers
 * separated by whitespace, so a single border character between two columns
 * cost the whole row — on a real card this was the difference between seven
 * readable rows and two.
 *
 * A pipe is never data on a result card: it is not a digit, a letter of a
 * course code, or part of a status. Removing it is reading the table, not
 * correcting the marks (M10A.6C §6).
 */
function stripRules(text: string): string {
  // A ruled table's vertical borders come back from OCR not only as pipes but as
  // brackets and quotes — a real card read "ALGORITHMS LAB ]" and
  // "UNIVERSAL HUMAN "VALUES COURSE", the ] and " being a column rule beside the
  // title. None of `| ¦ [ ] "` is ever a digit, a letter of a course code, or
  // part of a status or a VTU subject title, so removing them reads the table
  // rather than altering a value (M10A.6C §6). `~` is what the specks left by an
  // erased border come back as.
  return text.replace(/[|¦[\]"~]+/g, ' ').replace(/\s+$/, '');
}

/**
 * Whether a line begins with something shaped like a course code.
 *
 * The weaker half of `parseRow`'s test: enough to say "this was meant to be a
 * subject row", not enough to read one. It exists so a line that fails the full
 * parse can be COUNTED rather than dropped.
 */
function looksLikeSubjectRow(text: string): boolean {
  return COURSE_CODE.test(
    stripRules(text)
      .trimStart()
      .replace(/^[^A-Za-z0-9]+/, ''),
  );
}

/**
 * Whether a line ENDS in a marks triple (internal, external, total, with
 * internal + external = total) even though its leading code is unreadable.
 *
 * The other half of catch-don't-drop. `looksLikeSubjectRow` keys on the course
 * code; when OCR corrupts the code's first glyph (`BCS408` → `8CS408`) the code
 * test fails, yet the row still plainly carries its marks. Without this such a
 * line matches neither the full parse nor the code test and vanishes silently —
 * the exact nine-becomes-eight loss the block below exists to prevent. The
 * internal + external = total invariant is a strong, low-false-positive signal
 * (a date or a clause reference does not satisfy it); the total floor rules out
 * a coincidental small sum. A false positive only asks the student to check a
 * line, which is far cheaper than a dropped subject.
 */
function looksLikeMarksRow(text: string): boolean {
  const numbers = stripRules(text)
    .split(/\s+/)
    .filter((token) => /^\d{1,3}$/.test(token));
  const triple = rightmostConsistentTriple(numbers);
  return triple !== null && (wholeNumber(triple[2]) ?? 0) >= 10;
}

/**
 * Trailing whole numbers on the stretch between the code and the marks.
 *
 * These are the EXTRA numbers: a row's three marks are matched separately, so
 * anything numeric still sitting at the end of the title is a token the reader
 * produced that a result row has no column for.
 */
function trailingNumbers(between: string): string[] {
  const tokens = between.split(/\s+/).filter((token) => token !== '');
  const extras: string[] = [];
  while (tokens.length > 0 && /^\d{1,3}$/.test(tokens[tokens.length - 1] as string)) {
    extras.unshift(tokens.pop() as string);
  }
  return extras;
}

/**
 * The rightmost three consecutive numbers where the first two make the third.
 *
 * The card prints internal, external and total, and the total is their sum. On
 * a row carrying more numbers than columns that invariant says which three are
 * the columns — without changing any of them.
 */
function rightmostConsistentTriple(values: readonly string[]): [string, string, string] | null {
  for (let i = values.length - 3; i >= 0; i -= 1) {
    const triple = values.slice(i, i + 3) as [string, string, string];
    const numbers = triple.map((value) => wholeNumber(value));
    const [a, b, c] = numbers;
    if (
      a !== null &&
      a !== undefined &&
      b !== null &&
      b !== undefined &&
      c !== null &&
      c !== undefined &&
      a + b === c
    ) {
      return triple;
    }
  }
  return null;
}

function wholeNumber(raw: string): number | null {
  if (!/^\d{1,3}$/.test(raw)) return null;
  return Number(raw);
}

/** Everything about one row's values that the student should look at. */
function rowWarnings(
  row: {
    readonly code: string;
    readonly title: string;
    readonly internal: number | null;
    readonly external: number | null;
    readonly total: number | null;
    readonly status: string | undefined;
  },
  profileSchemeId: string,
): RowWarning[] {
  const { code, title, internal, external, total, status } = row;
  const warnings: RowWarning[] = [];

  if (internal === null || external === null || total === null) {
    warnings.push({
      kind: 'non_numeric_mark',
      message: 'A mark on this row could not be read as a whole number.',
    });
  } else if (total !== internal + external) {
    /*
     * REPORTED, NEVER REPAIRED (§17). Recomputing the total here would turn a
     * transcription or OCR error into a confident wrong number, and the student
     * would have no way to see that it had happened.
     */
    warnings.push({
      kind: 'total_mismatch',
      message: `Total does not match the component marks: ${String(internal)} + ${String(external)} = ${String(internal + external)}, but ${String(total)} was read.`,
    });
  }

  if (title === '') {
    warnings.push({ kind: 'missing_title', message: 'No subject name was read on this row.' });
  }

  if (status === undefined) {
    warnings.push({
      kind: 'missing_status',
      message: 'No pass or fail letter was read on this row. Choose one before importing.',
    });
  } else if (!KNOWN_STATUSES.has(status)) {
    warnings.push({
      kind: 'unknown_status',
      message: `"${status}" is not one of the statuses this card legends. It has been kept as printed.`,
    });
  }

  /*
   * ANOTHER SCHEME'S CODE IS NOT REINTERPRETED (§87, OQ-053). `1BMATC101` is a
   * real course in a scheme this student may not be on; stripping the digit to
   * make it match would attribute someone else's course to their degree. A
   * VTU-notified equivalence is named as one; anything else is a mismatch to
   * check (scheme-compat.ts).
   */
  const compatibility = schemeCompatibility(code, profileSchemeId);
  if (compatibility.message !== null) {
    warnings.push({
      kind: compatibility.status === 'equivalence' ? 'equivalence_course' : 'scheme_mismatch',
      message: compatibility.message,
    });
  }

  return warnings;
}

/**
 * A row read by its table's own headings (result-table.ts).
 *
 * Null when it holds no mark at all, so a code printed in passing is not a row.
 */
function tableRow(row: TableRow, profileSchemeId: string): ParsedRow | null {
  const mark = (column: 'internal' | 'external' | 'total'): number | null =>
    wholeNumber(row.cells[column] ?? '');
  const [internal, external, total] = [mark('internal'), mark('external'), mark('total')];
  if (internal === null && external === null && total === null) return null;
  const { code, title, page, line } = row;
  const { status, date } = row.cells;
  const warnings = rowWarnings({ code, title, internal, external, total, status }, profileSchemeId);
  if (row.confidence !== null && row.confidence < SURE) {
    warnings.push({
      kind: 'low_confidence',
      message: 'Part of this row was hard to read. Check it against your card.',
    });
  }
  return {
    subjectCode: subjectKey(code),
    subjectTitle: title,
    internal,
    external,
    total,
    resultStatus: status ?? null,
    announcedOn: date !== undefined && ISO_DATE.test(date) ? date : null,
    page,
    sourceLine: line,
    warnings,
  };
}

/**
 * One printed row, read from both ends.
 *
 * Returns null when the line is not a subject row at all — a heading, a legend,
 * a page number. That is the common case and is not a warning: most lines of a
 * result card are not rows.
 */
export function parseRow(
  line: ImportLine,
  profileSchemeId: string,
  /** The page's headings name the external mark before the internal one. */
  externalFirst = false,
): ParsedRow | null {
  const text = stripRules(line.text);
  /*
   * Leading punctuation is stripped before the code is matched. A table's
   * vertical rule at the left edge of a scanned row comes back as a stray
   * quote or pipe attached to the code — `'BQEK459` — and an anchored pattern
   * then fails to see a code that is plainly there. Removing non-alphanumeric
   * noise cannot invent a code where there is none.
   */
  const code = COURSE_CODE.exec(text.trimStart().replace(/^[^A-Za-z0-9]+/, ''))?.[1];
  if (code === undefined) return null;

  const trailing = TRAILING.exec(text);
  if (trailing === null) return null;

  const [, rawInternal, rawExternal, rawTotal, status, rawDate] = trailing;

  /*
   * The title is what is LEFT OVER between the code and the marks, never
   * matched. A title containing an ampersand, a hyphen, digits or a bracket
   * therefore needs no special case — the two anchors define it.
   */
  const start = text.indexOf(code) + code.length;
  const between = text.slice(start, text.length - trailing[0].length).trim();

  const warnings: RowWarning[] = [];

  /*
   * MORE NUMBERS THAN COLUMNS.
   *
   * On a real card, recognition inserted a stray digit after the total:
   * `... 27 39 66 3 2025-03-13`. Reading three marks from the right then
   * shifted every column left by one and produced marks that were wrong rather
   * than missing — the failure this whole workflow exists to prevent.
   *
   * Where the row carries extra trailing numbers, the columns are chosen by the
   * card's OWN ARITHMETIC: the rightmost run of three where internal + external
   * equals the total. That picks an ALIGNMENT; it never alters a value, and it
   * never invents one. When no run adds up, the rightmost three stand exactly
   * as before and the existing mismatch warning says so.
   *
   * Either way the row is flagged, because a row whose columns had to be
   * inferred is a row a person should look at.
   */
  const extras = trailingNumbers(between);
  const candidates = [...extras, rawInternal ?? '', rawExternal ?? '', rawTotal ?? ''];
  let [rawA, rawB, rawC] = candidates.slice(-3) as [string, string, string];

  if (extras.length > 0) {
    const consistent = rightmostConsistentTriple(candidates);
    if (consistent !== null) [rawA, rawB, rawC] = consistent;
    warnings.push({
      kind: 'ambiguous_marks',
      message:
        consistent === null
          ? 'This row had more numbers on it than a result row has columns, and none of them add up. The three nearest the end were used — check them against your card.'
          : 'This row had more numbers on it than a result row has columns. The three that add up were used — check them against your card.',
    });
  }

  const internal = wholeNumber(externalFirst ? rawB : rawA);
  const external = wholeNumber(externalFirst ? rawA : rawB);
  const total = wholeNumber(rawC);

  /* Whatever was taken as a mark is not part of the printed subject name. */
  const title = between
    .split(/\s+/)
    .slice(0, between.split(/\s+/).length - extras.length)
    .join(' ')
    .trim();

  warnings.push(
    ...rowWarnings({ code, title, internal, external, total, status }, profileSchemeId),
  );

  return {
    subjectCode: subjectKey(code),
    subjectTitle: title,
    internal,
    external,
    total,
    resultStatus: status ?? null,
    announcedOn: rawDate !== undefined && ISO_DATE.test(rawDate) ? rawDate : null,
    page: line.page,
    sourceLine: text.trim(),
    warnings,
  };
}

/**
 * Whether three or more rows could only have come off a result: a VTU course
 * code, internal + external = total, and one of the card's own result letters.
 *
 * A screenshot cropped to the table has no heading left to recognise it by, and
 * was refused although every row had been read. A scheme or syllabus table can
 * print a code and marks that add up, but never a pass or fail beside them.
 */
export function hasResultRows(rows: readonly ParsedRow[]): boolean {
  return (
    rows.filter(
      (row) =>
        row.internal !== null &&
        row.external !== null &&
        row.internal + row.external === row.total &&
        row.resultStatus !== null &&
        KNOWN_STATUSES.has(row.resultStatus) &&
        !row.warnings.some((warning) => warning.kind === 'ambiguous_marks'),
    ).length >= 3
  );
}

/**
 * A whole document.
 *
 * The semester comes from the PAGE, never from the filename: `result_s3.pdf` is
 * a name somebody typed, and a name is not evidence about what is inside the
 * file (§11). Where the page does not say, `semester` is null and the import
 * screen asks.
 */
export function parseResultCard(
  lines: readonly ImportLine[],
  /** The student's recorded scheme; the codes on the card are compared with it. */
  options: {
    readonly profileSchemeId?: string;
    /** The same text with its positions, where the document has them. */
    readonly placed?: readonly TableText[];
  } = {},
): ParsedCard {
  const profileSchemeId = options.profileSchemeId ?? 'vtu-2022';
  const joined = lines.map((line) => line.text).join('\n');
  /*
   * ROWS READ BY COLUMN WIN OVER ROWS READ BY ORDER. A line says what is on a
   * row; only the headings say which number is the internal mark.
   */
  const table = readResultTables(options.placed ?? []).marks;
  const headed = lines.find((line) => /internal/i.test(line.text) && /external/i.test(line.text));
  const externalFirst =
    headed !== undefined &&
    headed.text.toLowerCase().indexOf('external') < headed.text.toLowerCase().indexOf('internal');

  const rows: ParsedRow[] = [];
  /*
   * A LINE THAT LOOKS LIKE A SUBJECT ROW AND DID NOT PARSE IS KEPT.
   *
   * Silently dropping it is the worst available outcome: a nine-subject card
   * arrives as eight rows, every one of them correct, and nothing on screen
   * says a subject is missing. The student has no way to notice — the card does
   * not print how many subjects it has. On a real card this happened where
   * recognition lost one mark out of a row, and the row vanished with it.
   */
  const unreadable: ImportLine[] = [];
  const elsewhere: ImportLine[] = [];
  let first: string | undefined;
  let current: string | undefined;
  for (const line of lines) {
    const heading = SEMESTER_LINE.exec(line.text)?.[1];
    if (heading !== undefined) {
      current = heading;
      first ??= heading;
    }
    if (current !== first && looksLikeSubjectRow(line.text)) {
      elsewhere.push(line);
      continue;
    }
    const row = parseRow(line, profileSchemeId, externalFirst);
    if (row !== null) {
      rows.push(row);
    } else if (looksLikeSubjectRow(line.text) || looksLikeMarksRow(line.text)) {
      unreadable.push(line);
    }
  }

  const semesterMatch = SEMESTER_LINE.exec(joined);
  const printed = semesterMatch?.[1] === undefined ? null : Number(semesterMatch[1]);

  const leftOut = new Set<string>();
  const read = table.flatMap((row) => {
    const parsed = tableRow(row, profileSchemeId);
    if (parsed === null) return [];
    if (row.semester !== null && printed !== null && row.semester !== printed) {
      leftOut.add(parsed.subjectCode);
      if (!elsewhere.some((line) => line.text.includes(row.code)))
        elsewhere.push({ text: row.line, page: row.page });
      return [];
    }
    return [parsed];
  });
  if (read.length > 0) {
    const codes = new Set(read.map((row) => row.subjectCode));
    const others = rows.filter(
      (row) => !codes.has(row.subjectCode) && !leftOut.has(row.subjectCode),
    );
    rows.splice(0, rows.length, ...read, ...others);
    const isRead = (line: ImportLine): boolean =>
      table.some((row) => codes.has(subjectKey(row.code)) && line.text.includes(row.code));
    unreadable.splice(0, unreadable.length, ...unreadable.filter((line) => !isRead(line)));
  }

  const cues = CARD_CUES.filter((cue) => cue.test(joined)).length;
  /*
   * A document is a result card when it says so AND has rows in it. Rows alone
   * would admit any table; cues alone would admit a covering letter about
   * results that contains no marks. The exception is rows that nothing but a
   * result prints (`hasResultRows`).
   */
  const looksLikeResultCard = (cues >= 2 && rows.length > 0) || hasResultRows(rows);

  // A printed 0 stays "not printed", as before.
  const semester = printed !== null && printed >= 1 && printed <= 8 ? printed : null;
  const unsupportedSemester = printed !== null && printed > 8 ? printed : null;

  const warnings: RowWarning[] = [];
  if (unreadable.length > 0) {
    warnings.push({
      kind: 'unreadable_row',
      message:
        unreadable.length === 1
          ? 'One line looks like a subject row but could not be read. Check it against your card and add it by hand if it is missing.'
          : `${String(unreadable.length)} lines look like subject rows but could not be read. Check them against your card and add any that are missing by hand.`,
    });
  }
  if (unsupportedSemester !== null) {
    warnings.push({
      kind: 'unsupported_semester',
      message: unsupportedSemesterMessage(unsupportedSemester),
    });
  } else if (looksLikeResultCard && semester === null) {
    warnings.push({
      kind: 'unknown_status',
      message: 'The semester was not printed on this document. Choose it before importing.',
    });
  }

  return {
    semester,
    unsupportedSemester,
    rows,
    unreadableRows: unreadable,
    otherSemesterRows: elsewhere,
    looksLikeResultCard,
    seatNumber: SEAT_NUMBER.exec(joined)?.[1] ?? null,
    warnings,
  };
}

/* -------------------------------------------------------------------------- */
/* Becoming a result                                                          */
/* -------------------------------------------------------------------------- */

/**
 * A parsed row as a stored subject.
 *
 * SOURCE FIELDS ONLY (§16). Grade, grade point, credits and SEE applicability
 * are absent from a provisional card, so they are absent here — the grade a
 * student would otherwise be made to invent is exactly what OQ-049 removed.
 * `evaluateResultSubject` computes what it can on read, and says so.
 *
 * `credits` and `hasSee` are filled in by the caller from the verified
 * catalogue where it covers the subject, and stay null where it does not.
 */
export function rowToSubject(
  row: ParsedRow,
  id: string,
  reference: { readonly credits: number | null; readonly hasSee: boolean | null } | null,
): ResultSubject {
  return normalizeResultSubject({
    id,
    subjectCode: row.subjectCode,
    subjectTitle: row.subjectTitle === '' ? row.subjectCode : row.subjectTitle,
    internal: row.internal,
    external: row.external,
    total: row.total,
    resultStatus: row.resultStatus,
    announcedOn: row.announcedOn,
    gradeLetter: null,
    gradePoint: null,
    credits: reference?.credits ?? null,
    hasSee: reference?.hasSee ?? null,
    /* `catalogue` only when the reference actually supplied a value — a match
       with nothing in it has vouched for nothing. */
    provenance:
      reference !== null && (reference.credits !== null || reference.hasSee !== null)
        ? 'catalogue'
        : 'manual',
  });
}
