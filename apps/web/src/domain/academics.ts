/**
 * Longitudinal academic analytics across the eight-semester degree.
 *
 * Authority: docs/specs/18 §18.9 · docs/specs/08 §8.13 · M6 §5–§9, §13
 *
 * ---------------------------------------------------------------------------
 * NO ACADEMIC ARITHMETIC IS INVENTED HERE
 * ---------------------------------------------------------------------------
 * Every SGPA, CGPA and percentage comes from `@gradtools/academic-rules`,
 * resolved against an explicit rule set. This module ORGANISES those results
 * across semesters — it never computes one. A second implementation of SGPA
 * living in the web app is exactly the drift the repository boundary exists to
 * prevent (M6 §4, §5).
 *
 * NO AI, and nothing qualitative. Every classification below is a rule you can
 * read, apply by hand, and disagree with. Where the data cannot support an
 * answer, the answer is "not enough history yet" rather than a guess (M6 §9).
 */

import {
  calculateCGPA,
  calculatePercentage,
  getRuleSet,
  getActiveRuleSetForScheme,
  isOk,
  resolveGrade,
  type RuleSet,
  type SemesterSummary,
} from '@gradtools/academic-rules';
import {
  SEMESTER_NUMBERS,
  type BacklogRecord,
  type SemesterRecord,
  type SemesterResult,
  type SemesterStatus,
} from './types.js';
import {
  resolveSubjectGrade,
  semesterSgpa,
  type SgpaInputs,
  type SubjectLookup,
} from './results.js';

/* -------------------------------------------------------------------------- */
/* Rule-set resolution                                                        */
/* -------------------------------------------------------------------------- */

/**
 * How a saved semester's rule set was determined.
 *
 *   pinned       the record named its rule set and it resolved. Authoritative
 *   fallback     the record named none, so the scheme's active set is used
 *   unavailable  the record named one this build does not have
 */
export type RuleSetResolution = 'pinned' | 'fallback' | 'unavailable';

export interface ResolvedRuleSet {
  readonly ruleSet: RuleSet | undefined;
  readonly resolution: RuleSetResolution;
  /** The pinned identifier that could not be resolved. Shown to the student. */
  readonly missingRuleSetId: string | null;
}

/**
 * The rule set a saved semester must be graded under.
 *
 * A PIN IS NOT A HINT. If a record names a rule set and this build does not
 * have it, the answer is `unavailable` — never the current one. Falling back
 * there would re-grade a completed semester under a regulation it was never
 * sat under, produce a plausible SGPA, and give no sign that anything had
 * happened. That is the exact failure pinning exists to prevent (M6 §6).
 *
 * Only a record with NO pin may fall back, and the caller is told which case it
 * is: "graded under the rules of its own time", "graded under whatever is
 * current", and "we cannot grade this" are three different claims.
 */
export function ruleSetForResult(result: SemesterResult): ResolvedRuleSet {
  if (result.ruleSetId !== null) {
    const pinned = getRuleSet(result.ruleSetId);
    return pinned === undefined
      ? { ruleSet: undefined, resolution: 'unavailable', missingRuleSetId: result.ruleSetId }
      : { ruleSet: pinned, resolution: 'pinned', missingRuleSetId: null };
  }
  return {
    ruleSet: getActiveRuleSetForScheme(result.schemeId),
    resolution: 'fallback',
    missingRuleSetId: null,
  };
}

/* -------------------------------------------------------------------------- */
/* Per-semester view                                                          */
/* -------------------------------------------------------------------------- */

export interface SemesterView {
  readonly number: number;
  readonly status: SemesterStatus;
  readonly result: SemesterResult | null;
  /** From academic-rules. Null when it could not be computed. */
  readonly sgpaComputed: number | null;
  /** What the grade card says, if the student entered it. */
  readonly sgpaAsserted: number | null;
  /** True when both exist and disagree beyond rounding. */
  readonly sgpaDisagrees: boolean;
  readonly credits: number;
  readonly subjectCount: number;
  /**
   * Subjects that stopped the SGPA being computed, and why (OQ-049).
   *
   * Empty when the semester is complete OR has no result at all. Non-empty is
   * the difference between "we cannot grade this" and "you have not finished
   * entering it", and only one of those is the student's to act on.
   */
  readonly sgpaMissing: readonly { readonly subjectCode: string; readonly reason: string }[];
  readonly ruleSetId: string | null;
  readonly ruleSetResolution: RuleSetResolution;
  /** The pinned identifier this build does not have, when `unavailable`. */
  readonly missingRuleSetId: string | null;
}

/** Rounding on a VTU grade card is two decimals; below that is not a conflict. */
const SGPA_TOLERANCE = 0.005;

/**
 * THE result for a semester: the earliest-created record, `id` breaking ties.
 *
 * One result per semester is the invariant, but legacy storage can hold two
 * (a card imported before the chosen-semester check existed). Reading the
 * first in storage order made the answer depend on insertion and sync order,
 * so a later one-subject card could stand in for the whole semester. This is a
 * DATA tie-break that keeps the original — not an academic rule about which
 * attempt counts, which the repository does not establish (research C10).
 * Nothing is hidden or deleted; the other record stays where it is.
 */
export function resultForSemester(
  results: readonly SemesterResult[],
  semester: number,
): SemesterResult | null {
  let chosen: SemesterResult | null = null;
  for (const candidate of results) {
    if (candidate.semester !== semester) continue;
    if (
      chosen === null ||
      candidate.createdAt < chosen.createdAt ||
      (candidate.createdAt === chosen.createdAt && candidate.id < chosen.id)
    ) {
      chosen = candidate;
    }
  }
  return chosen;
}

/**
 * All eight semesters, whether or not the student has reached them.
 *
 * The degree has eight semesters and the view says so from day one: a student
 * in their third year should see the four behind them, the one they are in, and
 * the three ahead. Building the list from what happens to be saved would make
 * the shape of the degree depend on how much has been typed in (M6 §2).
 */
export function buildSemesterViews(
  semesters: readonly SemesterRecord[],
  results: readonly SemesterResult[],
  /*
   * Optional, and null-by-default: a caller with the subject index lets a
   * course whose credits the student recorded elsewhere count, instead of
   * being reported as "no credits" on every screen at once (results.ts).
   */
  identify?: SubjectLookup,
): SemesterView[] {
  return SEMESTER_NUMBERS.map((number) => {
    const record = semesters.find((candidate) => candidate.number === number);
    const result = resultForSemester(results, number);

    let sgpaComputed: number | null = null;
    let credits = 0;
    let inputs: SgpaInputs = { courses: [], complete: false, missing: [] };
    let ruleSetId: string | null = null;
    let resolution: RuleSetResolution = 'fallback';
    let missingRuleSetId: string | null = null;

    if (result !== null) {
      const resolved = ruleSetForResult(result);
      resolution = resolved.resolution;
      missingRuleSetId = resolved.missingRuleSetId;
      ruleSetId = resolved.ruleSet?.id ?? null;
      /*
       * NOTHING IS COMPUTED WHEN THE RULE SET IS UNAVAILABLE. `resolved.ruleSet`
       * is undefined in that case, so no SGPA is produced and no substitute is
       * reached for.
       */
      /*
       * AND ONLY FROM A COMPLETE SEMESTER (OQ-049 §16). A provisional result
       * carries marks and no grades; grading six of its nine subjects would
       * produce a credit-weighted average of part of a semester and present it
       * as the SGPA. `semesterSgpa` is where that condition lives, so every
       * screen applies it identically.
       */
      const graded = semesterSgpa(result, resolved.ruleSet, identify);
      sgpaComputed = graded.sgpa;
      credits = graded.credits;
      inputs = graded.inputs;
    }

    const asserted = result?.sgpaAsserted ?? null;

    return {
      number,
      /*
       * A saved result means the semester is completed even when no status was
       * recorded — a student typing in history should not also have to set a
       * status for every year behind them.
       */
      status: record?.status ?? (result !== null ? 'completed' : 'planned'),
      result,
      sgpaComputed,
      sgpaAsserted: asserted,
      sgpaDisagrees:
        sgpaComputed !== null &&
        asserted !== null &&
        Math.abs(sgpaComputed - asserted) > SGPA_TOLERANCE,
      credits,
      subjectCount: result?.subjects.length ?? 0,
      sgpaMissing: inputs.missing,
      ruleSetId,
      ruleSetResolution: resolution,
      missingRuleSetId,
    };
  });
}

/* -------------------------------------------------------------------------- */
/* Saying why a figure is missing                                             */
/* -------------------------------------------------------------------------- */

export interface SgpaReading {
  /** The figure, when there is one. */
  readonly value: number | null;
  /** Why there is none. Null exactly when `value` is a number. */
  readonly reason: string | null;
  /** The subject codes holding it back, for a screen that can list them. */
  readonly blocking: readonly string[];
}

/**
 * One semester's SGPA and, failing that, the sentence explaining its absence.
 *
 * Every screen used to render a bare em dash for a null SGPA. An em dash is
 * indistinguishable from "you have not entered this yet", so a student whose
 * four imported semesters all lacked credits saw four dashes and no way to
 * learn that credits were the reason — the product knew, and did not say.
 *
 * The reasons come from what `buildSemesterViews` already recorded; nothing new
 * is decided here. It exists so that the degree page, the analytics page and
 * the dashboard cannot each phrase the same absence differently.
 */
export function sgpaReading(view: SemesterView): SgpaReading {
  if (view.sgpaComputed !== null) {
    return { value: view.sgpaComputed, reason: null, blocking: [] };
  }

  if (view.result === null) {
    return {
      value: null,
      reason:
        view.status === 'in_progress'
          ? 'This semester is still in progress.'
          : 'No result has been entered for this semester.',
      blocking: [],
    };
  }

  if (view.ruleSetResolution === 'unavailable') {
    return {
      value: null,
      reason: `This semester was graded under rule set ${view.missingRuleSetId ?? 'unknown'}, which this version does not have.`,
      blocking: [],
    };
  }

  /*
   * The useful case, and the one behind the reported bug. SGPA is
   * credit-weighted across the WHOLE semester, so one subject without credits
   * or without a resolvable grade stops the average for all of them — and the
   * student can act on that only if the subjects are named.
   */
  if (view.sgpaMissing.length > 0) {
    const blocking = view.sgpaMissing.map((entry) => entry.subjectCode);
    const reasons = [...new Set(view.sgpaMissing.map((entry) => entry.reason))];
    return {
      value: null,
      reason: `SGPA needs every subject in the semester. ${
        blocking.length === 1
          ? `${blocking[0] ?? ''} has`
          : `${String(blocking.length)} subjects have`
      } ${joinReasons(reasons)}.`,
      blocking,
    };
  }

  /* A semester with no course that counts towards the average at all. */
  return {
    value: null,
    reason: 'No subject in this semester carries credits that count towards an SGPA.',
    blocking: [],
  };
}

function joinReasons(reasons: readonly string[]): string {
  if (reasons.length <= 1) return reasons[0] ?? 'no grade or credits';
  return `${reasons.slice(0, -1).join(', ')} or ${reasons[reasons.length - 1] ?? ''}`;
}

/** The semester the student is in, if they have said. */
export function currentSemester(views: readonly SemesterView[]): SemesterView | null {
  return views.find((view) => view.status === 'in_progress') ?? null;
}

/* -------------------------------------------------------------------------- */
/* Cumulative standing                                                        */
/* -------------------------------------------------------------------------- */

export interface CumulativeStanding {
  readonly cgpa: number | null;
  readonly percentage: number | null;
  readonly creditsCompleted: number;
  readonly semestersCompleted: number;
  /**
   * Set when semesters were graded under DIFFERENT rule sets, which makes a
   * single CGPA a simplification worth admitting to (M6 §6).
   */
  readonly mixedRuleSets: boolean;
  readonly reason: string | null;
}

/**
 * CGPA and percentage across every completed semester.
 *
 * The percentage comes from the rule set's own formula, never from arithmetic
 * here. VTU's 2022 regulation is `CGPA × 10`; the older `(CGPA − 0.75) × 10`
 * that third-party calculators still publish is not in any rule set and cannot
 * be reached from this module (M6 §7).
 */
export function cumulativeStanding(views: readonly SemesterView[]): CumulativeStanding {
  const completed = views.filter(
    (view) => view.result !== null && view.sgpaComputed !== null && view.credits > 0,
  );

  const creditsCompleted = completed.reduce((total, view) => total + view.credits, 0);
  const ruleSetIds = new Set(completed.map((view) => view.ruleSetId).filter((id) => id !== null));

  if (completed.length === 0) {
    return {
      cgpa: null,
      percentage: null,
      creditsCompleted: 0,
      semestersCompleted: 0,
      mixedRuleSets: false,
      reason: 'No completed semester has a result yet.',
    };
  }

  /*
   * The most recent semester's rule set governs the cumulative figures. Where
   * semesters were graded under different regulations, that is flagged rather
   * than resolved: silently averaging across regulations would present a
   * number no regulation actually defines.
   */
  const last = completed[completed.length - 1];
  const ruleSet = last?.ruleSetId === null ? undefined : getRuleSet(last?.ruleSetId ?? '');
  if (ruleSet === undefined) {
    return {
      cgpa: null,
      percentage: null,
      creditsCompleted,
      semestersCompleted: completed.length,
      mixedRuleSets: ruleSetIds.size > 1,
      reason: 'No verified rule set is available for these semesters.',
    };
  }

  const summaries: SemesterSummary[] = completed.map((view) => ({
    credits: view.credits,
    sgpa: view.sgpaComputed ?? 0,
    semester: view.number,
  }));

  const cgpaOutcome = calculateCGPA(summaries, ruleSet);
  if (!isOk(cgpaOutcome)) {
    return {
      cgpa: null,
      percentage: null,
      creditsCompleted,
      semestersCompleted: completed.length,
      mixedRuleSets: ruleSetIds.size > 1,
      reason: cgpaOutcome.reason,
    };
  }

  const percentageOutcome = calculatePercentage(cgpaOutcome.value, ruleSet);

  return {
    cgpa: cgpaOutcome.value,
    percentage: isOk(percentageOutcome) ? percentageOutcome.value : null,
    creditsCompleted,
    semestersCompleted: completed.length,
    mixedRuleSets: ruleSetIds.size > 1,
    reason: null,
  };
}

/* -------------------------------------------------------------------------- */
/* Subject performance                                                        */
/* -------------------------------------------------------------------------- */

export type SubjectTrend = 'improved' | 'declined' | 'unchanged' | 'single_attempt';

export interface SubjectPerformance {
  readonly subjectCode: string;
  readonly subjectTitle: string;
  /** Null where the subject is not in the catalogue and the card printed none. */
  readonly credits: number | null;
  /** The most recent grade recorded for this subject. */
  readonly gradeLetter: string;
  readonly gradePoint: number | null;
  readonly semester: number;
  /** Every semester this subject appears in, oldest first. */
  readonly attempts: readonly {
    semester: number;
    gradeLetter: string;
    gradePoint: number | null;
  }[];
  /**
   * A DIRECTION ONLY WHERE THERE IS SOMETHING TO COMPARE (M6 §8).
   *
   * A subject sat once has no trend, and `single_attempt` says so rather than
   * dressing a single point up as a flat line.
   */
  readonly trend: SubjectTrend;
}

/**
 * Grade points for a letter, from the rule set — never from a table here.
 *
 * `resolveGrade` returns a failure for a grade whose behaviour the regulation
 * does not state (`AB`, docs/specs/32 OQ-018). Null propagates that refusal instead of
 * substituting a zero, which would quietly drag an average down.
 */
function gradePointOf(gradeLetter: string, ruleSet: RuleSet | undefined): number | null {
  if (ruleSet === undefined) return null;
  const resolved = resolveGrade(gradeLetter, ruleSet);
  return isOk(resolved) ? resolved.value.points : null;
}

/**
 * Every subject the student has a grade for, newest attempt first.
 *
 * A subject appears more than once when it was carried and re-sat, which is the
 * only place a real trend exists in a degree where most subjects are taken once.
 */
export function subjectPerformance(views: readonly SemesterView[]): SubjectPerformance[] {
  const byCode = new Map<string, SubjectPerformance>();

  for (const view of views) {
    if (view.result === null) continue;
    const { ruleSet } = ruleSetForResult(view.result);

    for (const subject of view.result.subjects) {
      /*
       * A SUBJECT WITH NO RESOLVABLE GRADE HAS NO PERFORMANCE (OQ-049). A row
       * nobody can grade is a row that has not been graded yet — not a row
       * that scored nothing.
       *
       * THROUGH `resolveSubjectGrade`, which is the fix. This read
       * `subject.gradeLetter` directly, and a VTU provisional card prints NO
       * grade letter on any row — so every subject of every imported result
       * was skipped, and the strengths analysis on My Degree was permanently
       * empty for exactly the students who had imported the most. It is the
       * same defect `sgpaInputs` carried before 7bfe801, in the one other
       * place that had its own idea of what a grade is.
       */
      const resolvedGrade = resolveSubjectGrade(subject, ruleSet);
      if (resolvedGrade === null) continue;
      /*
       * This history is keyed BY CODE — it is how a repeated attempt at one
       * course is recognised across semesters. A row the student recorded
       * without a code has nothing to key by, and guessing one from its title
       * would merge two courses that merely read alike.
       */
      if (subject.subjectCode === null) continue;
      const code = subject.subjectCode.toUpperCase();
      const letter = resolvedGrade.letter;
      const gradePoint = gradePointOf(letter, ruleSet);
      const attempt = { semester: view.number, gradeLetter: letter, gradePoint };
      const existing = byCode.get(code);

      const attempts = [...(existing?.attempts ?? []), attempt].sort(
        (a, b) => a.semester - b.semester,
      );
      const latest = attempts[attempts.length - 1];
      const first = attempts[0];

      let trend: SubjectTrend = 'single_attempt';
      const latestPoint = latest?.gradePoint ?? null;
      const firstPoint = first?.gradePoint ?? null;
      if (attempts.length > 1 && latestPoint !== null && firstPoint !== null) {
        trend =
          latestPoint > firstPoint
            ? 'improved'
            : latestPoint < firstPoint
              ? 'declined'
              : 'unchanged';
      }

      byCode.set(code, {
        subjectCode: code,
        subjectTitle: subject.subjectTitle,
        credits: subject.credits,
        gradeLetter: latest?.gradeLetter ?? letter,
        gradePoint: latest?.gradePoint ?? gradePoint,
        semester: latest?.semester ?? view.number,
        attempts,
        trend,
      });
    }
  }

  return [...byCode.values()].sort(
    (a, b) => b.semester - a.semester || a.subjectCode.localeCompare(b.subjectCode),
  );
}

/* -------------------------------------------------------------------------- */
/* Strong and weak subjects                                                   */
/* -------------------------------------------------------------------------- */

export type SubjectStanding = 'strong' | 'typical' | 'weak';

export interface SubjectClassification {
  readonly performance: SubjectPerformance;
  readonly standing: SubjectStanding;
}

export interface StrengthAnalysis {
  readonly available: boolean;
  /** Why not, when `available` is false. Shown to the student verbatim. */
  readonly reason: string | null;
  /** The student's own mean grade point — the baseline everything is measured against. */
  readonly meanGradePoint: number | null;
  readonly threshold: number;
  readonly subjects: readonly SubjectClassification[];
}

/**
 * The minimum graded subjects before any subject is called strong or weak.
 *
 * Below this the "average" is one or two subjects and the comparison says
 * nothing. Five is the smallest number at which a VTU semester's spread is
 * represented at all.
 */
export const MIN_SUBJECTS_FOR_STRENGTH = 5;

/**
 * How far from the student's own mean counts as strong or weak.
 *
 * One full grade point. On VTU's ten-point scale that is exactly one letter
 * band, so the rule reads as "a whole grade above or below your own average" —
 * a sentence a student can check by hand.
 */
export const STRENGTH_THRESHOLD = 1;

/**
 * Strong and weak subjects, by a rule you can apply yourself.
 *
 *   mean       = the student's own mean grade point across every graded subject
 *   strong     = grade point >= mean + 1
 *   weak       = grade point <= mean - 1
 *   typical    = everything between
 *
 * NOT A PERCENTILE (M6 §9). A percentile would call the bottom of a uniformly
 * excellent set "weak" and rank a student against nothing but themselves in a
 * way that always produces losers. Measuring distance from the student's own
 * average produces no classification at all when performance is even — which
 * is the honest answer in that case.
 *
 * With fewer than five graded subjects this refuses to classify, and says why.
 */
export function analyseStrengths(performances: readonly SubjectPerformance[]): StrengthAnalysis {
  const graded = performances.filter((entry) => entry.gradePoint !== null);

  if (graded.length < MIN_SUBJECTS_FOR_STRENGTH) {
    return {
      available: false,
      reason:
        graded.length === 0
          ? 'No graded subjects yet. Add a semester result to see subject strengths.'
          : `Not enough history yet — ${String(graded.length)} graded subject${graded.length === 1 ? '' : 's'} of ${String(MIN_SUBJECTS_FOR_STRENGTH)} needed.`,
      meanGradePoint: null,
      threshold: STRENGTH_THRESHOLD,
      subjects: [],
    };
  }

  const mean = graded.reduce((total, entry) => total + (entry.gradePoint ?? 0), 0) / graded.length;

  const subjects = graded.map((performance) => {
    const point = performance.gradePoint ?? 0;
    const standing: SubjectStanding =
      point >= mean + STRENGTH_THRESHOLD
        ? 'strong'
        : point <= mean - STRENGTH_THRESHOLD
          ? 'weak'
          : 'typical';
    return { performance, standing };
  });

  return {
    available: true,
    reason: null,
    meanGradePoint: mean,
    threshold: STRENGTH_THRESHOLD,
    subjects,
  };
}

/* -------------------------------------------------------------------------- */
/* Backlogs                                                                   */
/* -------------------------------------------------------------------------- */

export interface BacklogSummary {
  readonly active: number;
  readonly attempted: number;
  readonly cleared: number;
  readonly outstanding: number;
}

export function summariseBacklogs(records: readonly BacklogRecord[]): BacklogSummary {
  const count = (status: BacklogRecord['status']) =>
    records.filter((record) => record.status === status).length;
  const active = count('active');
  const attempted = count('attempted');
  return {
    active,
    attempted,
    cleared: count('cleared'),
    // Attempted is not cleared: the result is not known yet.
    outstanding: active + attempted,
  };
}

/* -------------------------------------------------------------------------- */
/* Graduation progress                                                        */
/* -------------------------------------------------------------------------- */

export interface GraduationProgress {
  readonly creditsCompleted: number;
  /** Null when the requirement could not be established from verified data. */
  readonly creditsRequired: number | null;
  readonly creditsRemaining: number | null;
  readonly semestersCompleted: number;
  readonly semestersTotal: number;
  /** Present whenever `creditsRequired` is null. Shown verbatim. */
  readonly reason: string | null;
}

/**
 * How far through the degree the student is.
 *
 * THE TOTAL IS NOT ASSUMED (M6 §13). There is no universal VTU credit
 * requirement in this codebase, and inventing one — 160, 170, whatever a forum
 * says — would put a fabricated denominator under a real numerator. When the
 * requirement cannot be established from verified reference data, the credits
 * completed and the semesters completed are still true and are still shown; the
 * remainder is reported as unknown.
 */
export function graduationProgress(
  views: readonly SemesterView[],
  creditsRequired: number | null,
): GraduationProgress {
  const completed = views.filter((view) => view.status === 'completed');
  const creditsCompleted = completed.reduce((total, view) => total + view.credits, 0);

  return {
    creditsCompleted,
    creditsRequired,
    creditsRemaining:
      creditsRequired === null ? null : Math.max(0, creditsRequired - creditsCompleted),
    semestersCompleted: completed.length,
    semestersTotal: SEMESTER_NUMBERS.length,
    reason:
      creditsRequired === null
        ? 'The total credits for this scheme are not established in verified reference data, so credits remaining cannot be shown.'
        : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Semester history                                                           */
/* -------------------------------------------------------------------------- */

/** Why a semester takes no part in the comparison. Null when it does. */
export type SemesterExclusion =
  /** The student has not entered a result for it. */
  | 'no_result'
  /** A result exists, pinned to a rule set this build does not have (M6). */
  | 'ruleset_unavailable'
  /** A result exists and the rules refused to grade it — an unusable letter. */
  | 'not_gradeable'
  /** A result exists but not every subject carries a grade and credits (OQ-049). */
  | 'incomplete_entry';

export interface SemesterComparison {
  readonly number: number;
  readonly status: SemesterStatus;
  /** The COMPUTED figure. Never the asserted one — see the note below. */
  readonly sgpa: number | null;
  /**
   * Change from the semester immediately before this one, when BOTH are
   * comparable. Null across a gap: "change from the previous semester" has no
   * value when the previous semester is missing, and quietly reaching back two
   * semesters would invent a comparison the student never made.
   */
  readonly delta: number | null;
  readonly isHighest: boolean;
  readonly isLowest: boolean;
  readonly excluded: SemesterExclusion | null;
}

export interface SemesterHistory {
  /** All eight, in order, so the shape of the degree is always visible. */
  readonly entries: readonly SemesterComparison[];
  /** How many semesters carry a computed SGPA. */
  readonly comparable: number;
  /** True at two or more. Below that there is nothing to trend. */
  readonly available: boolean;
  /** Why not, when `available` is false. Shown to the student verbatim. */
  readonly reason: string | null;
  readonly highest: number | null;
  readonly lowest: number | null;
  /**
   * Set when the comparable semesters were graded under DIFFERENT rule sets,
   * which makes comparing their SGPAs a simplification worth admitting to.
   */
  readonly mixedRuleSets: boolean;
}

/** Two comparable semesters, below which there is no trend to show (M10A). */
export const MIN_SEMESTERS_FOR_TREND = 2;

/**
 * How each semester compares with the one before it.
 *
 * ---------------------------------------------------------------------------
 * WHAT THIS DELIBERATELY DOES NOT PRODUCE
 * ---------------------------------------------------------------------------
 *
 * **A mean SGPA.** It would be easy, it would look useful, and it would be a
 * second aggregate sitting next to CGPA that no regulation defines. CGPA is
 * credit-weighted; an unweighted mean of SGPAs is a different number, and a
 * student comparing the two would have no way to tell which one their college
 * means. `cumulativeStanding` already produces the authoritative aggregate, so
 * this reports what was actually observed — the highest and the lowest — and
 * leaves the averaging to the rules engine.
 *
 * **A figure for a semester that could not be graded.** A missing semester is
 * `no_result`, not a low semester. An unavailable rule set stays unavailable
 * and is excluded from highest, lowest and every delta rather than being
 * re-graded under a substitute (M6, M10A §20).
 *
 * **The asserted SGPA.** Where the grade card and the computation disagree,
 * `SemesterView` already carries both and the disagreement is shown once. The
 * comparison uses the computed figure throughout, because mixing an asserted
 * number into one row and a computed number into the next would make the
 * deltas meaningless (M10A §21).
 */
export function semesterHistory(views: readonly SemesterView[]): SemesterHistory {
  const exclusionOf = (view: SemesterView): SemesterExclusion | null => {
    if (view.result === null) return 'no_result';
    if (view.ruleSetResolution === 'unavailable') return 'ruleset_unavailable';
    if (view.sgpaMissing.length > 0) return 'incomplete_entry';
    if (view.sgpaComputed === null) return 'not_gradeable';
    return null;
  };

  const comparable = views.filter((view) => exclusionOf(view) === null);
  const sgpas = comparable.map((view) => view.sgpaComputed as number);
  const highest = sgpas.length > 0 ? Math.max(...sgpas) : null;
  const lowest = sgpas.length > 0 ? Math.min(...sgpas) : null;

  const ruleSetIds = new Set(
    comparable.map((view) => view.ruleSetId).filter((id): id is string => id !== null),
  );

  const entries = views.map((view) => {
    const excluded = exclusionOf(view);
    const sgpa = excluded === null ? view.sgpaComputed : null;

    /*
     * The semester immediately before, and only that one. `views` is always the
     * full eight in order, so index arithmetic is safe here.
     */
    const previous = views[view.number - 2];
    const previousSgpa =
      previous !== undefined && exclusionOf(previous) === null ? previous.sgpaComputed : null;

    return {
      number: view.number,
      status: view.status,
      sgpa,
      delta: sgpa !== null && previousSgpa !== null ? sgpa - previousSgpa : null,
      /*
       * Only marked when there is more than one semester to be highest OF. With
       * a single result, calling it both the highest and the lowest is true and
       * useless.
       */
      isHighest: sgpa !== null && highest !== null && sgpa === highest && sgpas.length > 1,
      isLowest: sgpa !== null && lowest !== null && sgpa === lowest && sgpas.length > 1,
      excluded,
    };
  });

  const available = comparable.length >= MIN_SEMESTERS_FOR_TREND;

  return {
    entries,
    comparable: comparable.length,
    available,
    reason: available
      ? null
      : comparable.length === 0
        ? 'No trend yet. Add a semester result to start one.'
        : 'No trend yet — one semester so far, and a trend needs two to compare.',
    highest,
    lowest,
    mixedRuleSets: ruleSetIds.size > 1,
  };
}

/* -------------------------------------------------------------------------- */
/* Data completeness                                                          */
/* -------------------------------------------------------------------------- */

export interface DataCompleteness {
  /** Semesters carrying a computed SGPA — what every figure is derived from. */
  readonly gradedSemesters: readonly number[];
  readonly missingResults: readonly number[];
  readonly unavailableRuleSets: readonly number[];
  readonly notGradeable: readonly number[];
  /** Results entered without a grade and credits on every subject (OQ-049). */
  readonly incompleteResults: readonly number[];
  /** One sentence naming what the analysis rests on. Always present. */
  readonly basis: string;
  /** One sentence per gap. Empty when there is nothing missing. */
  readonly gaps: readonly string[];
  /** True when anything at all is missing or unusable. */
  readonly hasGaps: boolean;
}

/**
 * What the analysis is based on, and what it is missing.
 *
 * INTELLIGENCE THAT DOES NOT KNOW ITS INPUT IS INCOMPLETE IS NOT INTELLIGENCE
 * (M10A §19). Every figure on the degree page is computed from some subset of
 * eight semesters, and a student cannot judge "CGPA 7.85" without knowing
 * whether it rests on four semesters or on one. This states the subset in
 * words, and names each gap and its reason rather than letting an absent
 * semester quietly read as a completed one.
 *
 * A semester in progress is not a gap. It has no result because it has not
 * finished, which is the normal state of the semester a student is sitting in.
 */
export function dataCompleteness(views: readonly SemesterView[]): DataCompleteness {
  const graded: number[] = [];
  const missing: number[] = [];
  const unavailable: number[] = [];
  const notGradeable: number[] = [];
  const incomplete: number[] = [];

  for (const view of views) {
    if (view.result === null) {
      /* Neither a planned semester nor the one being sat is missing data. */
      if (view.status === 'completed') missing.push(view.number);
      continue;
    }
    if (view.ruleSetResolution === 'unavailable') unavailable.push(view.number);
    else if (view.sgpaMissing.length > 0) incomplete.push(view.number);
    else if (view.sgpaComputed === null) notGradeable.push(view.number);
    else graded.push(view.number);
  }

  const list = (numbers: readonly number[]) => numbers.map((n) => String(n)).join(', ');
  const plural = (numbers: readonly number[], one: string, many: string) =>
    numbers.length === 1 ? one : many;

  const gaps: string[] = [];
  if (missing.length > 0) {
    gaps.push(
      `${plural(missing, 'Semester', 'Semesters')} ${list(missing)} ${plural(missing, 'is', 'are')} marked completed but ${plural(missing, 'has', 'have')} no result entered.`,
    );
  }
  if (unavailable.length > 0) {
    gaps.push(
      `${plural(unavailable, 'Semester', 'Semesters')} ${list(unavailable)} cannot be calculated because the rule set it was graded under is not available in this version.`,
    );
  }
  if (incomplete.length > 0) {
    gaps.push(
      `${plural(incomplete, 'Semester', 'Semesters')} ${list(incomplete)} ${plural(incomplete, 'has', 'have')} a result entered, but not every subject in ${plural(incomplete, 'it', 'them')} carries both a grade and credits — so no SGPA is calculated.`,
    );
  }
  if (notGradeable.length > 0) {
    gaps.push(
      `${plural(notGradeable, 'Semester', 'Semesters')} ${list(notGradeable)} could not be graded — a grade letter may not be one this scheme uses.`,
    );
  }

  return {
    gradedSemesters: graded,
    missingResults: missing,
    unavailableRuleSets: unavailable,
    notGradeable,
    incompleteResults: incomplete,
    basis:
      graded.length === 0
        ? 'Nothing is calculated yet — no semester has a result that could be graded.'
        : `Based on ${String(graded.length)} graded semester${graded.length === 1 ? '' : 's'} of ${String(SEMESTER_NUMBERS.length)}.`,
    gaps,
    hasGaps: gaps.length > 0,
  };
}
