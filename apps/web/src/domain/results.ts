/**
 * What a result card says, and what follows from it.
 *
 * Authority: docs/specs/08 §8.19 · docs/specs/16 §16.13 · docs/specs/32 OQ-049, DEC-037
 *
 * ---------------------------------------------------------------------------
 * SOURCE AND COMPUTED ARE TWO DIFFERENT KINDS OF FACT
 * ---------------------------------------------------------------------------
 *
 * A `ResultSubject` holds ONLY what the student read off their card. Nothing in
 * this module writes to one. Everything derived — the total from the columns,
 * the grade from the rule set, the backlog state — comes back in a separate
 * `SubjectEvaluation`, so a screen can show both and say which is which, and so
 * no computed value can ever be persisted over the printed one (OQ-049 §3).
 *
 * ---------------------------------------------------------------------------
 * NO ARITHMETIC THAT A REGULATION OWNS HAPPENS HERE
 * ---------------------------------------------------------------------------
 *
 * Passing, backlog, grade banding and SGPA all come from
 * `@gradtools/academic-rules`. This module decides only ONE thing: whether the
 * inputs are sufficient to ask. That judgement is the whole substance of
 * OQ-049 — the old model made every field mandatory, so the question never
 * arose and a missing value was filled in by the student instead.
 */

import {
  calculateSGPA,
  evaluateCourseResult,
  gradeFromMarks,
  isOk,
  resolveGrade,
  type CourseResult,
  type RuleSet,
} from '@gradtools/academic-rules';
import type { ResultSubject, SemesterResult, SubjectProvenance } from './types.js';
import { resolveCourseKind, type ResolvedCourseKind } from './exams.js';
import { creditsFor, type SubjectIdentity } from './subjects.js';

/**
 * How a subject code is looked up in what the student has already recorded.
 *
 * WHY THIS IS A PARAMETER AND NOT AN IMPORT. A VTU grade card prints no
 * credits, and the catalogue does not carry every course a student takes — an
 * open elective, a self-study course, a departmental PE row. For those the
 * only source is the student's own record elsewhere in the product (their
 * semester plan, or the same code in another semester), and the subject index
 * is the thing that holds it.
 *
 * The default is "look nothing up", so a caller that has no index gets exactly
 * the old behaviour: the row's own credits or nothing. Nothing is ever
 * invented — `creditsFor` returns what was recorded, or null.
 */
export type SubjectLookup = (code: string | null) => SubjectIdentity | null;

const NO_LOOKUP: SubjectLookup = () => null;

/** This row's credits, from the row itself or from what the student recorded. */
export function creditsOf(subject: ResultSubject, identity: SubjectIdentity | null): number | null {
  /*
   * The row's OWN figure wins, as it does in `enrichRow`: a student who typed
   * a credit for this row said something specific about it, while the index
   * can only speak about the code in general.
   */
  return subject.credits ?? creditsFor(identity).credits;
}

/** The `courseKind` on an evaluation that never got as far as resolving one. */
const UNRESOLVED_KIND: ResolvedCourseKind = {
  kind: null,
  from: null,
  hasSee: null,
  countsTowardGpa: null,
};

/* -------------------------------------------------------------------------- */
/* Reading what is already stored                                             */
/* -------------------------------------------------------------------------- */

/**
 * A number, from wherever it came.
 *
 * STRINGS ARE NOT A LAPSE HERE. A `numeric` column comes back from postgres.js
 * as a string — `credits` has always arrived as `"4.0"` — and a form input is a
 * string too. Rejecting those would turn every synced credit and every typed
 * mark into "not available", which is precisely the silent emptying this
 * normaliser exists to prevent.
 */
function finiteOrNull(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function textOrNull(value: unknown): string | null {
  // A `date` column arrives as a Date. Kept as the calendar day it names, with
  // no timezone applied: an announcement date is a day printed on a page.
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/**
 * A stored subject row, read defensively.
 *
 * NOTHING TYPE-CHECKS INDEXEDDB. Rows written before OQ-049 carry `credits` and
 * `gradeLetter` and none of the marks fields, and a field added later reads as
 * `undefined` rather than null. A `ResultSubject` whose `internal` is
 * `undefined` passes `!== null` and reaches arithmetic as `NaN`, which is how a
 * page goes blank on a record that looks fine in storage — the same class of
 * bug the M9.6B sweep found on `sgpaAsserted`.
 *
 * So every read goes through here and an absent field becomes null, which is
 * what it means. A legacy row keeps its grade and credits and gains marks
 * fields that are honestly empty rather than zero: a zero would say the student
 * scored nothing.
 */
export function normalizeResultSubject(raw: unknown): ResultSubject {
  const row = (raw ?? {}) as Record<string, unknown>;
  const provenance: SubjectProvenance = row.provenance === 'catalogue' ? 'catalogue' : 'manual';
  /*
   * ABSENT STAYS ABSENT (§6, §21). A row may carry no code — the student is
   * recording something that has none — and '' would be a second way of
   * saying so that every reader would then have to know about. A legacy row
   * that stored '' is read as the absence it always meant.
   */
  const printed = typeof row.subjectCode === 'string' ? row.subjectCode.trim() : '';
  const code = printed === '' ? null : printed;

  return {
    id: typeof row.id === 'string' ? row.id : '',
    subjectCode: code,
    subjectTitle: typeof row.subjectTitle === 'string' ? row.subjectTitle : (code ?? ''),
    internal: finiteOrNull(row.internal),
    external: finiteOrNull(row.external),
    total: finiteOrNull(row.total),
    resultStatus: textOrNull(row.resultStatus),
    announcedOn: textOrNull(row.announcedOn),
    gradeLetter: textOrNull(row.gradeLetter),
    gradePoint: finiteOrNull(row.gradePoint),
    credits: finiteOrNull(row.credits),
    hasSee: typeof row.hasSee === 'boolean' ? row.hasSee : null,
    provenance,
    /*
     * A row written before links existed carries none, which is the truth:
     * nobody has said what catalogue course it is. It is not back-filled from
     * `provenance` — that would assert a link the student never made.
     */
    catalogueCode: textOrNull(row.catalogueCode),
  };
}

/** The same, for a whole saved semester. Applied at the storage boundary. */
export function normalizeResult(raw: SemesterResult): SemesterResult {
  const subjects = (raw as { subjects?: readonly unknown[] }).subjects ?? [];
  return { ...raw, subjects: subjects.map(normalizeResultSubject) };
}

/* -------------------------------------------------------------------------- */
/* Validation                                                                 */
/* -------------------------------------------------------------------------- */

export type ResultSubjectField =
  'subjectCode' | 'internal' | 'external' | 'total' | 'credits' | 'announcedOn';

export interface ResultSubjectIssue {
  readonly field: ResultSubjectField;
  readonly message: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The maxima a mark is checked against.
 *
 * A course with no SEE is assessed on CIE over the WHOLE course maximum (22OB
 * 6.1(3)) — which is why a real Physical Education row can print an internal
 * well above the ordinary CIE maximum. Where `hasSee` is unknown the ceiling is
 * the permissive one: refusing a mark on a guess about the course's structure
 * would stop a student entering what their own card prints.
 */
export function markMaxima(
  hasSee: boolean | null,
  ruleSet: RuleSet,
): { readonly internal: number; readonly external: number } {
  return {
    internal: hasSee === true ? ruleSet.cieMax : ruleSet.courseMax,
    external: ruleSet.courseMax - ruleSet.cieMax,
  };
}

/**
 * Everything wrong with one entered row, or an empty list.
 *
 * MISSING IS NOT INVALID (OQ-049 §4). A row carrying only a subject code and an
 * internal mark is a legitimate partial record of a card the student has in
 * front of them, and it saves. What does NOT save is a row that contradicts
 * itself — columns that do not add up are a transcription error, every figure
 * derived from them would be wrong, and so it is refused rather than repaired
 * (OQ-049 §8).
 */
export function validateResultSubject(
  subject: ResultSubject,
  ruleSet: RuleSet,
): ResultSubjectIssue[] {
  const issues: ResultSubjectIssue[] = [];

  /*
   * IDENTIFIABLE, NOT NECESSARILY CODED (§6, §21).
   *
   * A row has to be something the student can recognise on screen; it does
   * not have to carry a VTU code. "Placement & Training" has none, and a code
   * invented to get past this check would read exactly like a real one.
   */
  if ((subject.subjectCode ?? '').trim() === '' && subject.subjectTitle.trim() === '') {
    issues.push({ field: 'subjectCode', message: 'Enter a subject code or a name.' });
  }

  const maxima = markMaxima(subject.hasSee, ruleSet);
  const bounded = [
    ['internal', subject.internal, maxima.internal],
    ['external', subject.external, maxima.external],
    ['total', subject.total, ruleSet.courseMax],
  ] as const;

  for (const [field, value, max] of bounded) {
    if (value === null) continue;
    if (value < 0) {
      issues.push({ field, message: 'Marks cannot be negative.' });
      continue;
    }
    if (value > max) {
      issues.push({ field, message: `The maximum here is ${String(max)}.` });
    }
  }

  /*
   * The cross-field check, and the only one that can reject an otherwise
   * plausible row. It runs ONLY when all three are present: with one side
   * missing there is nothing to disagree with, and demanding the other side
   * would be demanding a number the card may not have printed.
   */
  if (subject.internal !== null && subject.external !== null && subject.total !== null) {
    const sum = subject.internal + subject.external;
    if (subject.total !== sum) {
      issues.push({
        field: 'total',
        message:
          `Total ${String(subject.total)} does not match ` +
          `${String(subject.internal)} + ${String(subject.external)} = ${String(sum)}. ` +
          'Check the card — nothing is corrected for you.',
      });
    }
  }

  if (subject.credits !== null && (subject.credits < 0 || subject.credits > 30)) {
    issues.push({ field: 'credits', message: 'Credits must be between 0 and 30.' });
  }

  if (subject.announcedOn !== null && !ISO_DATE.test(subject.announcedOn)) {
    issues.push({ field: 'announcedOn', message: 'Use the date format YYYY-MM-DD.' });
  }

  return issues;
}

/* -------------------------------------------------------------------------- */
/* Evaluation                                                                 */
/* -------------------------------------------------------------------------- */

/** A grade, and the points that go with it. */
export interface GradeReading {
  readonly letter: string;
  readonly points: number | null;
}

export interface SubjectEvaluation {
  /**
   * How this course is assessed, and where that was established.
   *
   * Carried on every evaluation, including the ones that could not go further,
   * so a screen can say WHY a row is unresolved — "we do not know whether this
   * course had a final exam" is actionable; a blank cell is not.
   */
  readonly courseKind: ResolvedCourseKind;
  /** `internal + external`, when both are present. Never written to the record. */
  readonly computedTotal: number | null;
  /** True when a printed total and the computed one disagree. Both stay visible. */
  readonly totalDisagrees: boolean;

  /** The full three-head outcome, when it could be asked for. */
  readonly outcome: CourseResult | null;
  /**
   * Whether this course must be carried.
   *
   * THREE-VALUED ON PURPOSE. `null` is "not known", and it is the honest answer
   * whenever `hasSee` is unknown or a mark is missing — because an external of
   * 0 reads identically as "this course has no SEE" and "sat it and scored
   * nothing", and those have opposite outcomes (DEC-037).
   */
  readonly backlog: boolean | null;
  /** Why there is no outcome. Shown to the student verbatim. Null when there is one. */
  readonly unavailableReason: string | null;

  /** What the source printed, if anything. */
  readonly sourceGrade: GradeReading | null;
  /** What the rule set makes of the marks. Never overwrites `sourceGrade` (§13, §14). */
  readonly computedGrade: GradeReading | null;
  /** Set when both exist and name different letters. */
  readonly gradeDisagrees: boolean;
  /**
   * The card PRINTS a pass or a fail, and the marks as read say the opposite.
   *
   * The printed result is the university's statement and decides `backlog`;
   * the marks are a reading of the card, and a reading can be wrong (OCR drops
   * a digit, a column is misplaced). So a disagreement is a thing to check, not
   * a failed course — and no letter is worked out from marks that contradict
   * the card.
   */
  readonly statusConflict: boolean;
}

/**
 * What a printed result column says about passing, when it says anything.
 *
 * Only P and F are read. Every other status a card prints (absent, withheld,
 * not eligible…) is kept as printed and decides nothing here — its meaning is
 * scheme-specific, and guessing it would put a course in or out of the
 * backlog count on a guess.
 */
export function printedPass(status: string | null): boolean | null {
  const printed = status?.trim().toUpperCase() ?? '';
  if (printed === 'P' || printed === 'PASS') return true;
  if (printed === 'F' || printed === 'FAIL') return false;
  return null;
}

function sourceGradeOf(subject: ResultSubject, ruleSet: RuleSet | undefined): GradeReading | null {
  if (subject.gradeLetter === null) return null;
  /*
   * The SOURCE's own grade point wins over the rule set's, and neither is
   * written over the other: a card printing both a letter and a point is
   * stating a fact, and if the rule set disagrees that is worth seeing.
   */
  if (subject.gradePoint !== null) {
    return { letter: subject.gradeLetter, points: subject.gradePoint };
  }
  if (ruleSet === undefined) return { letter: subject.gradeLetter, points: null };
  const resolved = resolveGrade(subject.gradeLetter, ruleSet);
  return { letter: subject.gradeLetter, points: isOk(resolved) ? resolved.value.points : null };
}

/**
 * Everything that follows from one printed row, and nothing that does not.
 *
 * ---------------------------------------------------------------------------
 * WHAT THIS REFUSES TO ANSWER
 * ---------------------------------------------------------------------------
 *
 * **A backlog state without `hasSee`.** The most dangerous inference available
 * in this product: reading `external < 18` as a backlog tells a student they
 * have failed a course the university passed them in, every time a CIE-only
 * course appears (DEC-037, OQ-049 §10, §11).
 *
 * **A grade for a carried course.** `gradeFromMarks` bands a percentage, and a
 * course that failed a head is not graded on its percentage. Rather than
 * implement a second, unverified rule for what letter a carried course earns,
 * no computed grade is offered and the reason says so. The one exception is a
 * course whose letter both readings agree on — see the F case below (OQ-054).
 *
 * **Anything at all without a rule set.** A pinned rule set this build does not
 * have stays unavailable; no substitute is reached for (M6 §6, OQ-049 §13).
 */
export function evaluateResultSubject(
  subject: ResultSubject,
  ruleSet: RuleSet | undefined,
): SubjectEvaluation {
  const computedTotal =
    subject.internal !== null && subject.external !== null
      ? subject.internal + subject.external
      : null;

  const sourceGrade = sourceGradeOf(subject, ruleSet);
  const base = {
    courseKind: UNRESOLVED_KIND,
    computedTotal,
    totalDisagrees:
      computedTotal !== null && subject.total !== null && subject.total !== computedTotal,
    outcome: null,
    backlog: null,
    sourceGrade,
    computedGrade: null,
    gradeDisagrees: false,
    statusConflict: false,
  } as const;

  if (ruleSet === undefined) {
    return {
      ...base,
      unavailableReason: 'The rule set this semester was graded under is not available here.',
    };
  }

  /*
   * `hasSee` comes through `resolveCourseKind` rather than straight off the
   * row: the catalogue answers where it can, a printed PP/NP/AU says what kind
   * of course it is, and a POSITIVE external proves an SEE was sat. A zero
   * external still resolves to nothing, which is DEC-037 intact.
   */
  const kind = resolveCourseKind(subject, null, ruleSet);
  if (kind.hasSee === null) {
    return {
      ...base,
      courseKind: kind,
      unavailableReason:
        'Whether this course has a semester-end exam is not known, so its pass or backlog state cannot be worked out. An external of 0 means both "no SEE" and "sat the SEE and scored nothing".',
    };
  }

  const total = subject.total ?? computedTotal;
  if (subject.internal === null || subject.external === null || total === null) {
    return {
      ...base,
      courseKind: kind,
      unavailableReason: 'Internal and external marks are needed to work this out.',
    };
  }

  const outcome = evaluateCourseResult(
    {
      /* The rules identify a course for their own messages; a row with no
         code is described by its title instead, and is evaluated the same. */
      subjectCode: subject.subjectCode ?? subject.subjectTitle,
      internal: subject.internal,
      external: subject.external,
      total,
    },
    ruleSet,
    { hasSee: kind.hasSee },
  );

  if (!isOk(outcome)) return { ...base, courseKind: kind, unavailableReason: outcome.detail };

  let computedGrade: GradeReading | null = null;
  const band = gradeFromMarks(total, ruleSet.courseMax, ruleSet);
  if (isOk(band)) {
    const reading = { letter: band.value.letter, points: band.value.points };
    if (outcome.value.passed) {
      computedGrade = reading;
    } else if (
      /*
       * THE ONE FAILED COURSE WHOSE LETTER IS CERTAIN (OQ-054).
       *
       * A band lying wholly below the overall minimum (F, 0-39 under 22OB 6.1)
       * means the overall head failed too, so both readings OQ-054 lists agree:
       * banding by percentage gives F, and "a failed course is F" gives F.
       * docs/specs/16 records 22OB 6.3(6) as "fails conditions -> F". The special
       * grades a blank letter could hide are ruled out: DX (a CIE shortfall,
       * 6.3(7)) by the CIE head passing, AB/IC by a positive external — an SEE
       * was sat. `hasSee` is known here; the early return above guarantees it.
       *
       * Everything else stays unresolved, as OQ-054 records: a total in a
       * passing band with a failed head (F or P?), a CIE shortfall (DX?), and
       * an external of 0 (AB?).
       */
      band.value.maxPct < ruleSet.overallMinPct &&
      outcome.value.cie === 'passed' &&
      subject.external > 0
    ) {
      computedGrade = reading;
    }
  }

  const printed = printedPass(subject.resultStatus);
  const statusConflict = printed !== null && printed !== outcome.value.passed;
  if (statusConflict) computedGrade = null;

  return {
    ...base,
    courseKind: kind,
    outcome: outcome.value,
    /* The card's own P or F decides; the marks decide only where it printed neither. */
    backlog: printed === null ? outcome.value.backlog : !printed,
    unavailableReason: null,
    computedGrade,
    gradeDisagrees:
      sourceGrade !== null && computedGrade !== null && sourceGrade.letter !== computedGrade.letter,
    statusConflict,
  };
}

/* -------------------------------------------------------------------------- */
/* What a semester can be graded on                                           */
/* -------------------------------------------------------------------------- */

export interface SgpaInputs {
  /** Every subject carrying BOTH credits and a grade letter. */
  readonly courses: readonly {
    readonly credits: number;
    readonly gradeLetter: string;
    readonly subjectCode: string;
  }[];
  /** True only when every subject in the semester qualifies. */
  readonly complete: boolean;
  /** Subjects that could not take part, and why. */
  readonly missing: readonly { readonly subjectCode: string; readonly reason: string }[];
}

/**
 * The grade a subject brings to its SGPA — printed, or worked out.
 *
 * ---------------------------------------------------------------------------
 * THE BUG THIS EXISTS TO FIX
 * ---------------------------------------------------------------------------
 *
 * `sgpaInputs` used to read `subject.gradeLetter` — the letter the CARD
 * printed — and nothing else. A VTU provisional result prints no letter, which
 * is stated three times in this file and in the type itself. So for every
 * imported result, every subject reported "no grade", `complete` was false, and
 * the SGPA was unavailable — even with credits present, `hasSee` known, and
 * `evaluateResultSubject` already returning a correct computed grade a few
 * lines away. The engine worked; nothing asked it.
 *
 * ---------------------------------------------------------------------------
 * PRINTED BEATS COMPUTED, AND NEITHER IS INVENTED
 * ---------------------------------------------------------------------------
 *
 * A card that prints a letter is stating the university's own decision, so that
 * wins. Where it prints none, the letter is banded from the total by the rule
 * set — which is 22OB 6.1 exactly: "total CIE + SEE marks are expressed as a
 * percentage to determine the letter grade". That is a derivation from the
 * published regulation, carrying an explanation, not a guess.
 *
 * `from` is kept so the UI can say which it is showing. A student comparing
 * GradTools against their grade card needs to know whether the letter came off
 * the card or out of the rules engine.
 *
 * WHAT IS STILL REFUSED: a grade for a course that did not pass. `gradeFromMarks`
 * bands a percentage, and a course that failed a HEAD — CIE below 40%, SEE below
 * 35% — is not graded on its percentage. The supplied regulations give the
 * bands and the passing standards but do not state what letter a failed course
 * carries, and the handoff index is explicit: "Do not invent credits or grades…
 * If authoritative metadata cannot be resolved, surface the unresolved state."
 * So it stays unresolved, and the reason says so rather than an F appearing
 * from nowhere. Recorded as OQ-054. The exception is a total in the F band with
 * the CIE passed and an SEE sat, where every reading gives F — see
 * `evaluateResultSubject`.
 */
export interface ResolvedGrade {
  readonly letter: string;
  readonly from: 'card' | 'computed';
}

export function resolveSubjectGrade(
  subject: ResultSubject,
  ruleSet: RuleSet | undefined,
): ResolvedGrade | null {
  if (subject.gradeLetter !== null) return { letter: subject.gradeLetter, from: 'card' };
  if (ruleSet === undefined) return null;
  const computed = evaluateResultSubject(subject, ruleSet).computedGrade;
  return computed === null ? null : { letter: computed.letter, from: 'computed' };
}

/**
 * The courses an SGPA may be computed from — all of them, or none.
 *
 * A PARTIAL SGPA IS A WRONG SGPA (OQ-049 §16). SGPA is credit-weighted across
 * the whole semester, so computing it from the six subjects that happen to
 * carry grades and ignoring the three that do not produces a plausible number
 * that is not the student's SGPA, with nothing on screen to say so.
 *
 * `complete` is therefore what a caller must check, and the subjects that held
 * it back are named — so the student sees what to fill in rather than being
 * told the figure is simply unavailable.
 */
export function sgpaInputs(
  result: SemesterResult,
  ruleSet: RuleSet | undefined,
  identify: SubjectLookup = NO_LOOKUP,
): SgpaInputs {
  const courses: { credits: number; gradeLetter: string; subjectCode: string }[] = [];
  const missing: { subjectCode: string; reason: string }[] = [];

  for (const subject of result.subjects) {
    const identity = identify(subject.subjectCode);
    /*
     * NON-CREDIT AND AUDIT COURSES ARE NOT IN THE AVERAGE.
     *
     * The regulations are explicit for CGPA — "Non-Credit Mandatory Courses are
     * not included in CGPA calculation" — and the same follows for SGPA
     * arithmetically: both are credit-weighted, so a course carrying no credits
     * contributes nothing either way. What matters is that it is EXCLUDED
     * rather than counted as missing: a semester containing an NCMC used to
     * report "no credits" against it and refuse to grade the whole semester,
     * which is the opposite of what the regulation says should happen.
     *
     * Excluded is not hidden. The course stays on the page with its own grade;
     * completion is mandatory for the degree.
     */
    if (resolveCourseKind(subject, identity, ruleSet).countsTowardGpa === false) continue;

    const grade = resolveSubjectGrade(subject, ruleSet);
    const credits = creditsOf(subject, identity);
    if (grade !== null && credits !== null) {
      courses.push({
        credits,
        gradeLetter: grade.letter,
        subjectCode: subject.subjectCode ?? subject.subjectTitle,
      });
      continue;
    }
    missing.push({
      subjectCode: subject.subjectCode ?? subject.subjectTitle,
      reason:
        grade === null && credits === null
          ? 'no grade or credits'
          : grade === null
            ? 'no grade'
            : 'no credits',
    });
  }

  return { courses, complete: missing.length === 0 && courses.length > 0, missing };
}

/**
 * The backlog count for a whole semester, and whether it is complete.
 *
 * A semester where one row's SEE applicability is unknown has an UNKNOWN
 * backlog count, not a smaller one. Reporting "1 backlog" while a second row
 * could not be evaluated would understate the thing a student most needs to be
 * right about.
 */
export function semesterBacklogs(
  result: SemesterResult,
  ruleSet: RuleSet | undefined,
): { readonly backlogs: number; readonly undetermined: number } {
  let backlogs = 0;
  let undetermined = 0;
  for (const subject of result.subjects) {
    const evaluation = evaluateResultSubject(subject, ruleSet);
    if (evaluation.backlog === null) undetermined += 1;
    else if (evaluation.backlog) backlogs += 1;
  }
  return { backlogs, undetermined };
}

/**
 * One semester's SGPA and known credits — the single place this pair is worked out.
 *
 * The dashboard, the results overview and the GPA page each used to map the
 * subjects into `calculateSGPA` themselves and sum the credits inline. Three
 * copies of a rule that has just become conditional is three chances to keep
 * grading an incomplete semester, so they now all call this (OQ-049 §29).
 */
export function semesterSgpa(
  result: SemesterResult,
  ruleSet: RuleSet | undefined,
  identify: SubjectLookup = NO_LOOKUP,
): {
  readonly sgpa: number | null;
  readonly credits: number;
  /**
   * False when NOT ONE subject had a credit figure — so a caller can tell
   * "this semester carries no credits" from "nobody has told us yet". `0` used
   * to mean both, and every screen guessed with `credits > 0`.
   */
  readonly creditsKnown: boolean;
  readonly inputs: SgpaInputs;
  /** Σ(Ci × Gi) from the same calculation — null whenever the SGPA is. */
  readonly gradePoints: number | null;
} {
  const inputs = sgpaInputs(result, ruleSet, identify);
  const resolved = result.subjects.map((subject) =>
    creditsOf(subject, identify(subject.subjectCode)),
  );
  const creditsKnown = resolved.some((value) => value !== null);
  const credits = resolved.reduce((total: number, value) => total + (value ?? 0), 0);

  if (ruleSet === undefined || !inputs.complete) {
    return { sgpa: null, credits, creditsKnown, inputs, gradePoints: null };
  }
  const outcome = calculateSGPA(inputs.courses, ruleSet);
  if (!isOk(outcome)) return { sgpa: null, credits, creditsKnown, inputs, gradePoints: null };
  const weighted = outcome.explanation.inputs['weightedPoints'];
  return {
    sgpa: outcome.value,
    credits,
    creditsKnown,
    inputs,
    gradePoints: typeof weighted === 'number' ? weighted : null,
  };
}

/**
 * One semester as CSV — what Export on the result record downloads.
 *
 * Values are the record's own: printed marks as printed, and a grade only
 * where the card or the rules engine gives one. A cell that a spreadsheet
 * would run as a formula is prefixed with an apostrophe, because titles can
 * come from an imported document.
 */
export function semesterCsv(result: SemesterResult, ruleSet: RuleSet | undefined): string {
  const cell = (value: string | number | null): string => {
    if (value === null) return '';
    let text = String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const header = [
    'Semester',
    'Code',
    'Course',
    'Internal',
    'External',
    'Total',
    'Credits',
    'Grade',
    'Result',
  ];
  const rows = result.subjects.map((subject) => [
    result.semester,
    subject.subjectCode,
    subject.subjectTitle,
    subject.internal,
    subject.external,
    subject.total,
    subject.credits,
    resolveSubjectGrade(subject, ruleSet)?.letter ?? null,
    subject.resultStatus,
  ]);
  return [header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
