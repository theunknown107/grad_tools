/**
 * One subject identity, across every part of the product.
 *
 * Authority: docs/specs/22 §22.41 · docs/specs/32 OQ-051, DEC-041
 *
 * ---------------------------------------------------------------------------
 * THE PAIR THAT RULES OUT NAME MATCHING
 * ---------------------------------------------------------------------------
 *
 * A real timetable and a real result card name `BPHYS102` "Applied Physics for
 * CSE stream" and "PHYSICS FOR CSE STREAM". A real catalogue and a real card
 * name `BMATS101` "Mathematics-I for CSE Stream" and "MATHEMATICS FOR CSE
 * STREAM-I". Any comparison loose enough to join the first pair also joins
 * "Mathematics-I" to "Mathematics-II".
 *
 * So the tests below never assert that two titles match. They assert that two
 * CODES do, that both wordings survive, and that a different code never merges
 * however similar its name.
 *
 * Codes and wordings here follow the structure of the real artifacts; the
 * student's marks, name and seat number appear nowhere in this repository.
 */

import { describe, expect, it } from 'vitest';
import type { Subject } from '@gradtools/shared-types';
import {
  creditsFor,
  buildSubjectIndex,
  displayTitle,
  otherTitles,
  resolveSubject,
  subjectKey,
} from '../src/domain/subjects.js';
import { normalizeResultSubject } from '../src/domain/results.js';
import { asStudentProfileId } from '../src/domain/identity.js';
import type {
  AttendanceRecord,
  BacklogRecord,
  SemesterResult,
  SemesterSubject,
  TimetableSlot,
} from '../src/domain/types.js';

const profileId = asStudentProfileId('p1');

function catalogueSubject(overrides: Partial<Subject> & Pick<Subject, 'code'>): Subject {
  return {
    id: `cat-${overrides.code}`,
    schemeId: 'vtu-2022',
    branchId: 'cse',
    semester: 1,
    title: overrides.code,
    credits: 4,
    category: 'core',
    cieMax: 50,
    seeMax: 100,
    hasSee: true,
    moduleCount: 5,
    provenance: { sourceUrl: 'https://example.test', verification: 'verified' },
    ...overrides,
  } as Subject;
}

function result(semester: number, rows: readonly Record<string, unknown>[]): SemesterResult {
  return {
    id: `r${String(semester)}`,
    profileId,
    semester,
    schemeId: 'vtu-2022',
    ruleSetId: 'vtu-2022-v1',
    sgpaAsserted: null,
    subjects: rows.map((row, index) => normalizeResultSubject({ id: `s${String(index)}`, ...row })),
    createdAt: '',
    updatedAt: '',
  };
}

function attendance(subjectCode: string, subjectTitle: string): AttendanceRecord {
  return {
    id: `a-${subjectCode}`,
    profileId,
    semester: 1,
    subjectCode,
    subjectTitle,
    attended: 30,
    conducted: 40,
    updatedAt: '',
  };
}

function slot(subjectCode: string): TimetableSlot {
  return {
    id: `t-${subjectCode}`,
    profileId,
    day: 'Mon',
    startTime: '10:00',
    endTime: '10:55',
    subjectCode,
    activity: null,
    room: 'B205',
    faculty: null,
  };
}

function backlog(subjectCode: string, subjectTitle: string): BacklogRecord {
  return {
    id: `b-${subjectCode}`,
    profileId,
    subjectCode,
    subjectTitle,
    originSemester: 1,
    status: 'active',
    attempts: 0,
    clearedInSemester: null,
    updatedAt: '',
  };
}

/* -------------------------------------------------------------------------- */

describe('the identity key', () => {
  it('is the code, cased and spaced however it was typed', () => {
    expect(subjectKey('bcs 301')).toBe('BCS301');
    expect(subjectKey('  BCS301  ')).toBe('BCS301');
    expect(subjectKey('BCS301')).toBe('BCS301');
  });

  it('keeps two electives that differ only in their suffix apart', () => {
    /*
     * A real timetable carries BESCK104B and a real card carries BETCK105I —
     * letter-suffixed electives from the same family. A rule that stripped the
     * suffix to be "helpful" would merge two subjects a student really took
     * separately.
     */
    expect(subjectKey('BESCK104B')).not.toBe(subjectKey('BESCK104C'));
    expect(subjectKey('BMATS101')).not.toBe(subjectKey('BMATS201'));
  });
});

describe('one code, many wordings', () => {
  it('gathers every source under one identity', () => {
    /*
     * THE WHOLE MILESTONE IN ONE ASSERTION. Four sources, four wordings, one
     * subject — and no wording discarded.
     */
    const built = buildSubjectIndex({
      catalogue: [catalogueSubject({ code: 'BPHYS102', title: 'Applied Physics for CSE Stream' })],
      results: [
        result(1, [
          { subjectCode: 'BPHYS102', subjectTitle: 'PHYSICS FOR CSE STREAM', credits: 4 },
        ]),
      ],
      attendance: [attendance('bphys102', 'Physics')],
      timetable: [slot('BPHYS 102')],
    });

    expect(built.size).toBe(1);
    const identity = resolveSubject(built, 'BPHYS102');
    expect(identity?.code).toBe('BPHYS102');
    expect([...(identity?.sources ?? [])].sort()).toEqual([
      'attendance',
      'catalogue',
      'result',
      'timetable',
    ]);
    expect(identity?.titles.map((entry) => entry.title).sort()).toEqual([
      'Applied Physics for CSE Stream',
      'PHYSICS FOR CSE STREAM',
      'Physics',
    ]);
  });

  it('never merges two different codes, however alike their names', () => {
    const built = buildSubjectIndex({
      attendance: [
        attendance('BMATS101', 'Mathematics-I for CSE Stream'),
        attendance('BMATS201', 'Mathematics-I for CSE Stream'),
      ],
    });
    // Identical titles, two codes: two subjects. Titles are never compared.
    expect(built.size).toBe(2);
  });

  it('does not record the code itself as a title', () => {
    // Several screens fall back to the code when they have no name. Storing
    // that would make a nameless subject look like it had a wording.
    const built = buildSubjectIndex({ attendance: [attendance('BCS301', 'BCS301')] });
    expect(resolveSubject(built, 'BCS301')?.titles).toEqual([]);
  });

  it('records one wording once, however many sources print it', () => {
    const built = buildSubjectIndex({
      attendance: [attendance('BCS301', 'Data Structures')],
      backlogs: [backlog('BCS301', 'Data Structures')],
    });
    expect(resolveSubject(built, 'BCS301')?.titles).toHaveLength(1);
    expect([...(resolveSubject(built, 'BCS301')?.sources ?? [])].sort()).toEqual([
      'attendance',
      'backlog',
    ]);
  });

  it('ignores a blank code rather than creating a nameless subject', () => {
    expect(buildSubjectIndex({ attendance: [attendance('   ', 'Something')] }).size).toBe(0);
  });
});

describe('the canonical title', () => {
  it('comes from the catalogue, and only from the catalogue', () => {
    const built = buildSubjectIndex({
      catalogue: [catalogueSubject({ code: 'BMATS101', title: 'Mathematics-I for CSE Stream' })],
      results: [
        result(1, [
          { subjectCode: 'BMATS101', subjectTitle: 'MATHEMATICS FOR CSE STREAM-I', credits: 4 },
        ]),
      ],
    });
    expect(resolveSubject(built, 'BMATS101')?.canonicalTitle).toBe('Mathematics-I for CSE Stream');
  });

  it('stays unknown when no catalogue row exists', () => {
    /*
     * A student's own wording is a source title, never a canonical one. Calling
     * it canonical would claim the university endorses it.
     */
    const built = buildSubjectIndex({
      results: [result(1, [{ subjectCode: 'BESCK104B', subjectTitle: 'Intro to EEE' }])],
    });
    const identity = resolveSubject(built, 'BESCK104B');
    expect(identity?.canonicalTitle).toBeNull();
    expect(identity?.titles).toHaveLength(1);
  });

  it('stays unknown when two catalogue rows for one code disagree', () => {
    /*
     * Catalogue uniqueness is (scheme, branch, code), so one code can carry two
     * verified rows with different wording across branches. Picking either
     * would invent an answer the reference data does not give (§5).
     */
    const built = buildSubjectIndex({
      catalogue: [
        catalogueSubject({ code: 'BCS301', title: 'Data Structures' }),
        catalogueSubject({ code: 'BCS301', title: 'Data Structures and Applications' }),
      ],
    });
    const identity = resolveSubject(built, 'BCS301');
    expect(identity?.canonicalTitle).toBeNull();
    // Both wordings survive; neither is discarded to force an answer.
    expect(identity?.titles).toHaveLength(2);
  });
});

describe('reference credits and SEE applicability', () => {
  it('takes both from the catalogue', () => {
    const built = buildSubjectIndex({
      catalogue: [catalogueSubject({ code: 'BMATS101', credits: 4, hasSee: true })],
    });
    expect(resolveSubject(built, 'BMATS101')?.credits).toBe(4);
    expect(resolveSubject(built, 'BMATS101')?.hasSee).toBe(true);
  });

  it('leaves both unknown when nothing authoritative supplied them', () => {
    // UNKNOWN DOES NOT BECOME ZERO, AND IT DOES NOT BECOME FALSE (§9, §30).
    const built = buildSubjectIndex({
      results: [result(4, [{ subjectCode: 'BQA405B', subjectTitle: 'Graph Theory' }])],
    });
    const identity = resolveSubject(built, 'BQA405B');
    expect(identity?.credits).toBeNull();
    expect(identity?.hasSee).toBeNull();
  });

  it('ignores a hand-typed credit, and accepts a catalogue-backed one', () => {
    /*
     * A number typed into one result row is a fact about that row. Promoting it
     * to the answer on the timetable, the attendance screen and the degree page
     * would spread one student's guess across the product.
     */
    const manual = buildSubjectIndex({
      results: [
        result(1, [
          {
            subjectCode: 'BCS301',
            subjectTitle: 'DS',
            credits: 4,
            hasSee: true,
            provenance: 'manual',
          },
        ]),
      ],
    });
    expect(resolveSubject(manual, 'BCS301')?.credits).toBeNull();
    expect(resolveSubject(manual, 'BCS301')?.hasSee).toBeNull();

    const backed = buildSubjectIndex({
      results: [
        result(1, [
          {
            subjectCode: 'BCS301',
            subjectTitle: 'DS',
            credits: 4,
            hasSee: true,
            provenance: 'catalogue',
          },
        ]),
      ],
    });
    expect(resolveSubject(backed, 'BCS301')?.credits).toBe(4);
    expect(resolveSubject(backed, 'BCS301')?.hasSee).toBe(true);
  });

  it('keeps a catalogue that does not know from answering', () => {
    /*
     * SINCE M10A.2 THE CATALOGUE ITSELF IS THREE-VALUED (OQ-052). A reference
     * row may now say "this subject exists and nobody established whether it
     * has a semester-end examination", and that must survive the index rather
     * than being read as a no.
     *
     * The danger is not a type error — `hasSee ? a : b` compiles perfectly and
     * answers "no" for null. It is the shorter expression, and it is wrong.
     */
    const built = buildSubjectIndex({
      catalogue: [catalogueSubject({ code: 'BMATS101', credits: null, hasSee: null })],
    });
    const identity = resolveSubject(built, 'BMATS101');
    expect(identity?.hasSee).toBeNull();
    expect(identity?.hasSee).not.toBe(false);
    expect(identity?.credits).toBeNull();
    expect(identity?.credits).not.toBe(0);
  });

  it('carries a CIE-only course as false, which is not the same as unknown', () => {
    const built = buildSubjectIndex({
      catalogue: [
        catalogueSubject({ code: 'BPEK459', title: 'Physical Education', hasSee: false }),
      ],
    });
    expect(resolveSubject(built, 'BPEK459')?.hasSee).toBe(false);
  });
});

describe('what a screen shows', () => {
  const built = buildSubjectIndex({
    catalogue: [catalogueSubject({ code: 'BMATS101', title: 'Mathematics-I for CSE Stream' })],
    results: [
      result(1, [
        { subjectCode: 'BMATS101', subjectTitle: 'MATHEMATICS FOR CSE STREAM-I', credits: 4 },
      ]),
    ],
    attendance: [attendance('BMATS101', 'Maths I')],
    timetable: [slot('BMATS101')],
  });
  const identity = resolveSubject(built, 'BMATS101');

  it('prefers the wording the viewing screen itself used', () => {
    // So a row is recognisable against the paper document in the student's hand.
    expect(displayTitle(identity, 'result')).toBe('MATHEMATICS FOR CSE STREAM-I');
    expect(displayTitle(identity, 'attendance')).toBe('Maths I');
  });

  it('falls back to the catalogue where a screen has no wording of its own', () => {
    // The timetable stores a code and no title, so this is the real case.
    expect(displayTitle(identity, 'timetable')).toBe('Mathematics-I for CSE Stream');
  });

  it('falls back to the code, never to an empty cell', () => {
    const bare = resolveSubject(buildSubjectIndex({ timetable: [slot('BCS404')] }), 'BCS404');
    expect(displayTitle(bare, 'timetable')).toBe('BCS404');
  });

  it('lists the other wordings, and nothing when every source agrees', () => {
    expect(
      otherTitles(identity, 'MATHEMATICS FOR CSE STREAM-I')
        .map((entry) => entry.title)
        .sort(),
      // Sorted: "Mathematics" precedes "Maths" — 'e' before 's' at the fourth
      // character. Spelled out because the order is the assertion's, not the
      // module's; `otherTitles` preserves sighting order.
    ).toEqual(['Mathematics-I for CSE Stream', 'Maths I']);

    const agreed = resolveSubject(
      buildSubjectIndex({
        attendance: [attendance('BCS301', 'Data Structures')],
        backlogs: [backlog('BCS301', 'Data Structures')],
      }),
      'BCS301',
    );
    expect(otherTitles(agreed, 'Data Structures')).toEqual([]);
  });
});

describe('across the whole product', () => {
  /*
   * A student whose subject appears in all five student collections plus a
   * question paper, under four wordings and three spellings of the code.
   */
  const built = buildSubjectIndex({
    results: [
      result(3, [{ subjectCode: 'BCS301', subjectTitle: 'DATA STRUCTURES AND APPLICATIONS' }]),
    ],
    attendance: [attendance('bcs301', 'Data Structures')],
    timetable: [slot('BCS 301')],
    backlogs: [backlog('BCS301', 'Data Structures & Applications')],
    papers: [{ subjectCode: 'BCS301', subjectTitle: 'Data Structures', semester: 3 }],
  });

  it('is one subject, not five', () => {
    expect(built.size).toBe(1);
    expect([...(resolveSubject(built, 'BCS301')?.sources ?? [])].sort()).toEqual([
      'attendance',
      'backlog',
      'paper',
      'result',
      'timetable',
    ]);
  });

  it('resolves from any spelling of the code', () => {
    for (const spelling of ['BCS301', 'bcs301', 'BCS 301', '  bcs 301 ']) {
      expect(resolveSubject(built, spelling)?.code).toBe('BCS301');
    }
  });

  it('reports the semesters it was seen in, without inventing a range', () => {
    // Result semester 3, backlog origin 3, paper semester 3 — one semester, not
    // an assumption that a code belongs to one semester forever (§7).
    expect(resolveSubject(built, 'BCS301')?.semesters).toEqual([1, 3]);
  });

  it('returns null for a code nothing knows about', () => {
    expect(resolveSubject(built, 'BCS999')).toBeNull();
    expect(displayTitle(null, 'result')).toBe('');
    expect(otherTitles(null, 'anything')).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* Credit resolution                                                          */
/* -------------------------------------------------------------------------- */

function planned(code: string, credits: number): SemesterSubject {
  return {
    id: `plan-${code}`,
    profileId,
    semester: 4,
    code,
    title: code,
    credits,
    notes: null,
    updatedAt: '',
  };
}

describe('credits for a subject', () => {
  it('takes the catalogue as the answer when it has one', () => {
    const index = buildSubjectIndex({
      catalogue: [catalogueSubject({ code: 'BCS401', credits: 4 })],
      semesterSubjects: [planned('BCS401', 3)],
    });

    /*
     * The student said 3 and the catalogue says 4, and the catalogue wins: a
     * number typed before the reference data was reachable may well have been a
     * guess, and the university's own answer outranks it.
     */
    expect(creditsFor(resolveSubject(index, 'BCS401'))).toEqual({ credits: 4, from: 'catalogue' });
  });

  it('falls back to what the student already recorded on their semester plan', () => {
    const index = buildSubjectIndex({ semesterSubjects: [planned('BCS401', 3)] });

    /*
     * THE GAP THIS CLOSES. With no catalogue reachable, credits used to resolve
     * to null even for a subject the student had already described — so the
     * import asked for a number they had given once already, and the SGPA was
     * unavailable until they typed it a second time.
     */
    expect(creditsFor(resolveSubject(index, 'BCS401'))).toEqual({ credits: 3, from: 'yours' });
  });

  it('reuses credits typed on an earlier result for the same code', () => {
    const index = buildSubjectIndex({
      results: [
        result(3, [
          { subjectCode: 'BCS301', subjectTitle: 'DSA', credits: 4, provenance: 'manual' },
        ]),
      ],
    });
    // A repeat attempt at a carried subject is the case that matters here.
    expect(creditsFor(resolveSubject(index, 'BCS301'))).toEqual({ credits: 4, from: 'yours' });
  });

  it('keeps a hand-typed credit out of the reference tier', () => {
    const index = buildSubjectIndex({ semesterSubjects: [planned('BCS401', 3)] });
    const identity = resolveSubject(index, 'BCS401');

    // `credits` is a claim about what the SCHEME says, and nothing here can
    // make that claim. The figure lives in the student tier and is attributed.
    expect(identity?.credits).toBeNull();
    expect(identity?.studentCredits).toBe(3);
  });

  it('keeps a zero-credit course, rather than treating 0 as absent', () => {
    // A non-credit mandatory course is worth 0 credits, which is a real answer
    // and not a missing one.
    const index = buildSubjectIndex({ semesterSubjects: [planned('BNSK459', 0)] });
    expect(creditsFor(resolveSubject(index, 'BNSK459'))).toEqual({ credits: 0, from: 'yours' });
  });

  it('resolves to nothing, and says so, when no source knows', () => {
    const index = buildSubjectIndex({});
    // No default, no scheme-wide average, no "most courses are 3".
    expect(creditsFor(resolveSubject(index, 'BCS999'))).toEqual({ credits: null, from: null });
    expect(creditsFor(null)).toEqual({ credits: null, from: null });
  });
});

/*
 * A CODE SHARED ACROSS PROGRAMMES WITH DIFFERENT CREDITS (the BBOK407 case).
 *
 * The verified values are the ones the official 2022 scheme PDFs print: 3 in
 * the civil / mining / biotech programmes, 2 in CE / AIDS / AIML. A single
 * student is in one programme, so their credit is one of these — never a guess
 * between them.
 */
describe('a shared code with divergent credits across programmes', () => {
  const threeCredit = catalogueSubject({ code: 'BBOK407', semester: 4, credits: 3 });
  const twoCredit = catalogueSubject({ code: 'BBOK407', semester: 4, credits: 2 });

  it('resolves to the correct credit when the catalogue holds one programme only', () => {
    expect(
      resolveSubject(buildSubjectIndex({ catalogue: [threeCredit] }), 'BBOK407')?.credits,
    ).toBe(3);
    expect(resolveSubject(buildSubjectIndex({ catalogue: [twoCredit] }), 'BBOK407')?.credits).toBe(
      2,
    );
  });

  it('resolves to UNKNOWN, never an arbitrary value, when both programmes are present', () => {
    const credits = resolveSubject(
      buildSubjectIndex({ catalogue: [threeCredit, twoCredit] }),
      'BBOK407',
    )?.credits;
    expect(credits).toBeNull();
  });

  it('is deterministic: the order of the rows does not change the result', () => {
    const forward = resolveSubject(
      buildSubjectIndex({ catalogue: [threeCredit, twoCredit] }),
      'BBOK407',
    )?.credits;
    const reverse = resolveSubject(
      buildSubjectIndex({ catalogue: [twoCredit, threeCredit] }),
      'BBOK407',
    )?.credits;
    expect(forward).toBeNull();
    expect(reverse).toBeNull();
  });

  it('keeps an agreed credit when two rows match', () => {
    expect(
      resolveSubject(
        buildSubjectIndex({ catalogue: [threeCredit, { ...threeCredit, id: 'cat-2' }] }),
        'BBOK407',
      )?.credits,
    ).toBe(3);
  });

  it('does not let a catalogue-provenance result row refill a conflicted credit', () => {
    const index = buildSubjectIndex({
      catalogue: [threeCredit, twoCredit],
      results: [
        result(4, [
          {
            subjectCode: 'BBOK407',
            subjectTitle: 'Biology for Engineers',
            credits: 2,
            provenance: 'catalogue',
          },
        ]),
      ],
    });
    expect(resolveSubject(index, 'BBOK407')?.credits).toBeNull();
  });

  it('still lets a single unconflicted catalogue credit stand', () => {
    const index = buildSubjectIndex({
      catalogue: [threeCredit],
      results: [
        result(4, [
          {
            subjectCode: 'BBOK407',
            subjectTitle: 'Biology for Engineers',
            credits: 2,
            provenance: 'catalogue',
          },
        ]),
      ],
    });
    expect(resolveSubject(index, 'BBOK407')?.credits).toBe(3); // catalogue wins, result does not overwrite
  });
});
