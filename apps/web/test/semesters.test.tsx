/**
 * The degree screen, the dashboard's semester context, and local persistence.
 *
 * Authority: docs/specs/18 §18.9 · M6 §23
 *
 * SYNTHETIC STUDENTS ONLY. Nothing here resembles a real person's record, and
 * nothing real may ever be added (M6 §18).
 */

import { afterEach, describe, expect, it } from 'vitest';
import { normalizeResultSubject } from '../src/domain/results.js';
import { cleanup } from '@testing-library/react';
import { screen, waitFor, within } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { VTU_2022_RULE_SET_ID } from '@gradtools/academic-rules';
import { SemestersPage } from '../src/features/semesters/SemestersPage.js';
import { DashboardPage } from '../src/features/dashboard/DashboardPage.js';
import { asStudentProfileId } from '../src/domain/identity.js';
import type {
  BacklogRecord,
  SemesterRecord,
  SemesterResult,
  SemesterStatus,
} from '../src/domain/types.js';
import { choose, createMemoryRepositories, emptyProfile, renderWith } from './helpers.js';

const profileId = asStudentProfileId('11111111-1111-1111-1111-111111111111');

function result(semester: number, subjects: readonly [string, number, string][]): SemesterResult {
  return {
    id: `r${String(semester)}`,
    profileId,
    semester,
    schemeId: 'vtu-2022',
    ruleSetId: VTU_2022_RULE_SET_ID,
    sgpaAsserted: null,
    subjects: subjects.map(([subjectCode, credits, gradeLetter], index) =>
      normalizeResultSubject({
        id: `${String(semester)}-${String(index)}`,
        subjectCode,
        subjectTitle: subjectCode,
        credits,
        gradeLetter,
      }),
    ),
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

function semester(number: number, status: SemesterStatus): SemesterRecord {
  return {
    id: `s${String(number)}`,
    profileId,
    number,
    status,
    startedOn: null,
    completedOn: null,
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

afterEach(cleanup);

/* -------------------------------------------------------------------------- */
/* The eight semesters                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Opens one semester's card.
 *
 * The approved design puts the eight semesters in a grid of cards and the
 * detail of one — its status control, its subjects, its warnings — behind the
 * card you press. Reaching them is one click; what they must say is unchanged.
 */
async function openSemester(number: number): Promise<void> {
  await userEvent.click(
    await screen.findByRole('button', { name: new RegExp(`^Semester ${String(number)}(?!\\d)`) }),
  );
}

describe('the degree screen', () => {
  it('shows all eight semesters to a student with nothing entered', async () => {
    renderWith(<SemestersPage />);

    // Queried as the cards' own names: "Semester 1" is also a backlog select
    // option, and the card's label carries the state as well as the number.
    expect(await screen.findByRole('button', { name: /^Semester 1(?!\d)/ })).toBeTruthy();
    for (const number of [2, 3, 4, 5, 6, 7, 8]) {
      expect(
        screen.getByRole('button', { name: new RegExp(`^Semester ${String(number)}(?!\\d)`) }),
      ).toBeTruthy();
    }
  });

  /* THE PILOT SHAPE (M6 §3): four behind, one running, three ahead. */
  it('shows a third-year student their history, their present and what is ahead', async () => {
    const { bundle } = createMemoryRepositories({
      semesters: [
        semester(1, 'completed'),
        semester(2, 'completed'),
        semester(3, 'completed'),
        semester(4, 'completed'),
        semester(5, 'in_progress'),
      ],
      results: [
        result(1, [['BMATS101', 4, 'A']]),
        result(2, [['BMATS201', 4, 'A']]),
        result(3, [['BCS301', 4, 'O']]),
        result(4, [['BCS401', 4, 'O']]),
      ],
    });
    renderWith(<SemestersPage />, { repositories: bundle });

    /*
     * Scoped to the Semesters panel. M10A added a Semester history panel above
     * it that also names the semester in progress, and counting "In progress"
     * across the whole page would now count that too — which would make the
     * assertion about how many panels mention the present rather than about how
     * many semesters ARE the present. The invariant under test is unchanged:
     * exactly one semester carries each lifecycle state.
     */
    await screen.findByRole('button', { name: /^Semester 1(?!\d)/ });
    const panel = screen.getByRole('heading', { name: 'Semester progression' }).closest('section');
    expect(panel).not.toBeNull();

    const pills = (label: string) =>
      within(panel as HTMLElement)
        .getAllByText(label)
        .filter((node) => node.tagName === 'SPAN');

    expect(pills('In progress').length).toBe(1);
    expect(pills('Completed').length).toBe(4);
    expect(pills('Planned').length).toBe(3);
  });

  it('records a lifecycle change', async () => {
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<SemestersPage />, { repositories: bundle });

    await openSemester(5);
    await screen.findByRole('combobox', { name: 'Semester 5 status' });
    await choose('Semester 5 status', 'In progress');

    await waitFor(() => {
      expect(peek.semesters().find((s) => s.number === 5)?.status).toBe('in_progress');
    });
  });

  /* At most one semester runs at a time, without the student tidying up. */
  it('stands down a previous in-progress semester', async () => {
    const { bundle, peek } = createMemoryRepositories({ semesters: [semester(4, 'in_progress')] });
    renderWith(<SemestersPage />, { repositories: bundle });

    await openSemester(5);
    await screen.findByRole('combobox', { name: 'Semester 5 status' });
    await choose('Semester 5 status', 'In progress');

    await waitFor(() => {
      expect(peek.semesters().find((s) => s.number === 4)?.status).toBe('planned');
      expect(peek.semesters().find((s) => s.number === 5)?.status).toBe('in_progress');
    });
  });

  it('announces semester progress once, in the units it is shown in', async () => {
    const { bundle } = createMemoryRepositories({
      results: [result(1, [['BMATS101', 4, 'O']]), result(2, [['BMATS201', 4, 'O']])],
    });
    renderWith(<SemestersPage />, { repositories: bundle });

    const bar = await screen.findByRole('progressbar', { name: 'Semesters graded' });
    expect(bar.getAttribute('aria-valuetext')).toBe('2 of 8');
    expect(screen.getByText('2 of 8').closest('[aria-hidden="true"]')).not.toBeNull();
    /*
     * An SGPA bar beside its own figure is decorative. Labelled, it was read
     * out as a percentage ("100%" for an SGPA of 10.00).
     */
    expect(screen.queryAllByRole('progressbar', { name: /SGPA/ })).toHaveLength(0);
  });

  it('lays the standing figures on the card, not in tiles inside it', async () => {
    renderWith(<SemestersPage />);
    const hero = await screen.findByLabelText('Degree standing');
    const figures = within(hero).getAllByRole('group');
    expect(
      figures.map(
        (group) =>
          document.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent,
      ),
    ).toEqual(['CGPA', 'Standing', 'Credits earned', 'Credits left']);
    for (const figure of figures) expect(figure.className).not.toMatch(/\bgt-metric\b|\brounded-/);
  });

  it('shows the cumulative standing from completed semesters', async () => {
    const { bundle } = createMemoryRepositories({
      results: [result(1, [['BMATS101', 4, 'O']]), result(2, [['BMATS201', 4, 'O']])],
    });
    renderWith(<SemestersPage />, { repositories: bundle });

    /*
     * Scoped to the hero: 10.00 is also each semester's own SGPA on its card.
     * The percentage moved to the SGPA & CGPA page, where the design puts it —
     * this page carries the standing, the credits and the backlog state.
     */
    const hero = await screen.findByLabelText('Degree standing');
    expect(within(hero).getByText('10.00')).toBeTruthy();
    /*
     * The hero also carries what the credits and the backlog state are, from
     * the same reading. Their VALUES are the domain's to decide — with the
     * final-exam applicability of these rows unknown, credits earned is
     * honestly 0 rather than 8 — so what is asserted here is that the figure
     * is present and labelled, not what it works out to.
     */
    expect(within(hero).getByText('Credits earned')).toBeTruthy();
    expect(within(hero).getByText('Standing')).toBeTruthy();
  });

  /*
   * NO INVENTED DENOMINATOR (M6 §13). Credits earned is real; credits remaining
   * is not knowable from this build, and the screen says which is which.
   */
  it('says credits remaining cannot be shown rather than inventing a total', async () => {
    const { bundle } = createMemoryRepositories({ results: [result(1, [['BMATS101', 4, 'O']])] });
    renderWith(<SemestersPage />, { repositories: bundle });

    expect(await screen.findByText(/not established in verified reference data/)).toBeTruthy();
  });
});

/* -------------------------------------------------------------------------- */
/* Subjects and strengths                                                     */
/* -------------------------------------------------------------------------- */

describe('subject insights', () => {
  /* "Not enough history yet" is an acceptable answer (M6 §9). */
  it('refuses to name strengths for a first-semester student', async () => {
    const { bundle } = createMemoryRepositories({
      results: [
        result(1, [
          ['BMATS101', 4, 'A'],
          ['BPHYS102', 4, 'B'],
        ]),
      ],
    });
    renderWith(<SemestersPage />, { repositories: bundle });

    expect(await screen.findByText(/Not enough history yet/)).toBeTruthy();
    expect(screen.queryByText('Strong')).toBeNull();
    expect(screen.queryByText('Weak')).toBeNull();
  });

  /* THE RULE IS PRINTED ON THE SCREEN, so a student can check it by hand. */
  it('states the rule it used when it does classify', async () => {
    const { bundle } = createMemoryRepositories({
      results: [
        result(1, [
          ['BCS301', 4, 'O'],
          ['BCS302', 4, 'A+'],
          ['BCS303', 4, 'A'],
          ['BCS304', 4, 'B+'],
          ['BCS305', 4, 'B'],
        ]),
      ],
    });
    renderWith(<SemestersPage />, { repositories: bundle });

    await userEvent.click(await screen.findByRole('button', { name: 'About Subjects' }));
    expect(await screen.findByText(/full grade point above your own average/)).toBeTruthy();
    expect(screen.getAllByText('Strong').length).toBe(2);
    expect(screen.getAllByText('Weak').length).toBe(2);
  });

  /* A direction is words as well as an arrow — never a glyph alone. */
  it('describes a subject taken once as taken once, not as flat', async () => {
    const { bundle } = createMemoryRepositories({
      results: [result(1, [['BMATS101', 4, 'A']])],
    });
    renderWith(<SemestersPage />, { repositories: bundle });

    expect(await screen.findByText('Taken once')).toBeTruthy();
    expect(screen.queryByText('Unchanged')).toBeNull();
  });

  it('shows a direction for a subject that was re-sat', async () => {
    const { bundle } = createMemoryRepositories({
      results: [result(1, [['BCS301', 4, 'C']]), result(3, [['BCS301', 4, 'A']])],
    });
    renderWith(<SemestersPage />, { repositories: bundle });

    expect(await screen.findByText('Improved')).toBeTruthy();
    expect(screen.getByText(/2 attempts/)).toBeTruthy();
  });
});

/* -------------------------------------------------------------------------- */
/* Backlogs                                                                   */
/* -------------------------------------------------------------------------- */

describe('backlogs', () => {
  it('adds a backlog and keeps it', async () => {
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<SemestersPage />, { repositories: bundle });

    await userEvent.type(await screen.findByLabelText('Subject code'), 'BCS301');
    await userEvent.click(screen.getByRole('button', { name: /Add backlog/ }));

    await waitFor(() => {
      expect(peek.backlogs()[0]?.subjectCode).toBe('BCS301');
      expect(peek.backlogs()[0]?.status).toBe('active');
    });
  });

  /* Sitting the exam is not clearing it: the result is not known yet. */
  it('counts an attempt without calling the subject cleared', async () => {
    const backlog: BacklogRecord = {
      id: 'b1',
      profileId,
      subjectCode: 'BCS301',
      subjectTitle: 'BCS301',
      originSemester: 3,
      status: 'active',
      attempts: 0,
      clearedInSemester: null,
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const { bundle, peek } = createMemoryRepositories({ backlogs: [backlog] });
    renderWith(<SemestersPage />, { repositories: bundle });

    await screen.findByRole('combobox', { name: 'Status for BCS301' });
    await choose('Status for BCS301', 'Sat, awaiting result');

    await waitFor(() => {
      expect(peek.backlogs()[0]?.status).toBe('attempted');
      expect(peek.backlogs()[0]?.attempts).toBe(1);
    });
  });

  /* A recorded re-exam pass clears the backlog and is kept whole; SGPA is untouched. */
  it('records a re-exam result and clears the backlog on a printed pass', async () => {
    const backlog: BacklogRecord = {
      id: 'b1',
      profileId,
      subjectCode: 'BCS301',
      subjectTitle: 'BCS301',
      originSemester: 3,
      status: 'active',
      attempts: 0,
      clearedInSemester: null,
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const { bundle, peek } = createMemoryRepositories({ backlogs: [backlog] });
    renderWith(<SemestersPage />, { repositories: bundle });

    await userEvent.click(
      await screen.findByRole('button', { name: /record a re-exam for BCS301/i }),
    );
    await userEvent.type(screen.getByLabelText('Exam session'), 'Summer / Makeup - 2026');
    await choose('Result', 'Passed (P)');
    await userEvent.click(screen.getByRole('button', { name: /^record$/i }));

    await waitFor(() => {
      expect(peek.courseAttempts()).toHaveLength(1);
      expect(peek.courseAttempts()[0]?.session).toBe('Summer / Makeup - 2026');
      expect(peek.courseAttempts()[0]?.resultStatus).toBe('P');
      expect(peek.backlogs()[0]?.status).toBe('cleared');
    });
  });

  /* A printed fail is another attempt, not a clear. */
  it('records a failed re-exam as another attempt, keeping the backlog uncleared', async () => {
    const backlog: BacklogRecord = {
      id: 'b1',
      profileId,
      subjectCode: 'BCS301',
      subjectTitle: 'BCS301',
      originSemester: 3,
      status: 'active',
      attempts: 0,
      clearedInSemester: null,
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const { bundle, peek } = createMemoryRepositories({ backlogs: [backlog] });
    renderWith(<SemestersPage />, { repositories: bundle });

    await userEvent.click(
      await screen.findByRole('button', { name: /record a re-exam for BCS301/i }),
    );
    await userEvent.type(screen.getByLabelText('Exam session'), 'Dec 2026');
    await choose('Result', 'Not passed (F)');
    await userEvent.click(screen.getByRole('button', { name: /^record$/i }));

    await waitFor(() => {
      expect(peek.courseAttempts()).toHaveLength(1);
      expect(peek.backlogs()[0]?.status).toBe('active');
      expect(peek.backlogs()[0]?.attempts).toBe(1);
    });
  });

  it('refuses an empty subject code', async () => {
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<SemestersPage />, { repositories: bundle });

    await userEvent.click(await screen.findByRole('button', { name: /Add backlog/ }));
    await waitFor(() => {
      expect(peek.backlogs().length).toBe(0);
    });
  });

  /* No exam-date field exists, and none may be added (M6 §10). */
  it('offers no exam date to enter', async () => {
    renderWith(<SemestersPage />);
    await screen.findByRole('heading', { name: 'Backlogs' });
    expect(screen.queryByLabelText(/exam date/i)).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Semester subjects                                                          */
/* -------------------------------------------------------------------------- */

describe('semester subjects', () => {
  it('adds a subject to a semester', async () => {
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<SemestersPage />, { repositories: bundle });

    await openSemester(5);

    await userEvent.type(screen.getByLabelText('Code'), 'BCS501');
    await userEvent.click(screen.getByRole('button', { name: /Add subject/ }));

    await waitFor(() => {
      expect(peek.semesterSubjects()[0]?.code).toBe('BCS501');
      expect(peek.semesterSubjects()[0]?.semester).toBe(5);
    });
  });

  /* Student-entered text is TEXT. It came from a keyboard, not from a parser. */
  it('renders a hostile subject name as text', async () => {
    const { bundle } = createMemoryRepositories({
      semesterSubjects: [
        {
          id: 'ss1',
          profileId,
          semester: 5,
          code: 'BCS501',
          title: '<img src=x onerror=alert(1)>',
          credits: 4,
          notes: null,
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
    });
    renderWith(<SemestersPage />, { repositories: bundle });

    await openSemester(5);

    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeTruthy();
    expect(document.querySelector('img')).toBeNull();
  });

  it('survives a very long subject name without breaking the row', async () => {
    const { bundle } = createMemoryRepositories({
      semesterSubjects: [
        {
          id: 'ss1',
          profileId,
          semester: 5,
          code: 'BCS501',
          title: 'Design and Analysis of Algorithms with Advanced Data Structures '.repeat(3),
          credits: 4,
          notes: null,
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
    });
    renderWith(<SemestersPage />, { repositories: bundle });

    await openSemester(5);
    expect(await screen.findByText(/Design and Analysis of Algorithms/)).toBeTruthy();
  });
});

/* -------------------------------------------------------------------------- */
/* Persistence and isolation                                                  */
/* -------------------------------------------------------------------------- */

describe('persistence', () => {
  /* What a reload actually is: the same repository, a fresh component tree. */
  it('keeps what was entered when the screen is remounted', async () => {
    const { bundle, peek } = createMemoryRepositories();
    const first = renderWith(<SemestersPage />, { repositories: bundle });

    await openSemester(5);
    await screen.findByRole('combobox', { name: 'Semester 5 status' });
    await choose('Semester 5 status', 'In progress');
    await waitFor(() => {
      expect(peek.semesters().length).toBe(1);
    });

    first.unmount();
    renderWith(<SemestersPage />, { repositories: bundle });

    await screen.findByRole('button', { name: /^Semester 5 ?in progress/i });
    expect(
      screen.getAllByText('In progress').filter((node) => node.tagName === 'SPAN').length,
    ).toBe(1);
  });

  /*
   * TWO STUDENTS, TWO BUNDLES, NOTHING SHARED. The repository boundary is what
   * a future signed-in mode swaps; one student's data must never be reachable
   * through another's bundle (M6 §23).
   */
  it('keeps two students separate at the repository boundary', async () => {
    const a = createMemoryRepositories({ backlogs: [] });
    const b = createMemoryRepositories({
      backlogs: [
        {
          id: 'b1',
          profileId: asStudentProfileId('22222222-2222-2222-2222-222222222222'),
          subjectCode: 'BCS999',
          subjectTitle: 'BCS999',
          originSemester: 3,
          status: 'active',
          attempts: 0,
          clearedInSemester: null,
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
    });

    const first = renderWith(<SemestersPage />, { repositories: a.bundle });
    await screen.findByRole('heading', { name: 'Backlogs' });
    expect(screen.queryByText('BCS999')).toBeNull();
    first.unmount();

    renderWith(<SemestersPage />, { repositories: b.bundle });
    // findAllByText: a backlog now appears on its card and in its row.
    expect((await screen.findAllByText('BCS999')).length).toBeGreaterThan(0);
    expect(a.peek.backlogs().length).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* The dashboard's current-semester context                                   */
/* -------------------------------------------------------------------------- */

describe('current semester on the dashboard', () => {
  it('leads with the semester the student is in', async () => {
    const { bundle } = createMemoryRepositories({
      semesters: [semester(5, 'in_progress')],
      semesterSubjects: [
        {
          id: 'ss1',
          profileId,
          semester: 5,
          code: 'BCS501',
          title: 'Software Engineering',
          credits: 4,
          notes: null,
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
      attendance: [
        {
          id: 'a1',
          profileId,
          semester: 5,
          subjectCode: 'BCS501',
          subjectTitle: 'Software Engineering',
          attended: 43,
          conducted: 50,
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
    });
    renderWith(<DashboardPage />, { repositories: bundle });

    /*
     * The dashboard still says which semester the student is in; the approved
     * design carries it as a badge in the hero rather than as the page's h1,
     * which now greets. The guarantee under test is that the page identifies
     * the semester, not which element does it.
     */
    expect((await screen.findAllByText(/Semester 5/)).length).toBeGreaterThan(0);
    /*
     * Scoped to the snapshot strip: the attendance list further down shows the
     * same figure per subject, so an unscoped match would prove nothing.
     */
    const strip = (await screen.findByRole('group', { name: 'Attendance' }))
      .parentElement as HTMLElement;
    expect(within(strip).getByRole('group', { name: 'Attendance' }).textContent).toMatch(
      /86\.0\s*%/,
    );
    /*
     * "Subjects" is not in the strip — it lives on My degree, where the subject
     * list itself is — and neither is semester progress, which the hero's bar
     * carries once. What matters here is unchanged: the attendance figure for
     * the semester in progress is on the dashboard, from the engine.
     */
    expect(within(strip).getByText('Attendance')).toBeTruthy();
    expect(within(strip).queryByRole('group', { name: 'Semesters' })).toBeNull();
  });

  /*
   * AN SGPA DOES NOT EXIST UNTIL THE SEMESTER ENDS. Showing a projection here
   * would be the most quietly misleading number on the screen.
   */
  it('never estimates an SGPA for a semester still running', async () => {
    const { bundle } = createMemoryRepositories({
      semesters: [semester(5, 'in_progress')],
      profile: emptyProfile(),
    });
    renderWith(<DashboardPage />, { repositories: bundle });

    /*
     * The dashboard still says which semester the student is in; the approved
     * design carries it as a badge in the hero rather than as the page's h1,
     * which now greets. The guarantee under test is that the page identifies
     * the semester, not which element does it.
     */
    expect((await screen.findAllByText(/Semester 5/)).length).toBeGreaterThan(0);
    const strip = (await screen.findByRole('group', { name: 'Attendance' }))
      .parentElement as HTMLElement;

    /*
     * The only SGPA on the snapshot is labelled as a PAST semester's. With no
     * results saved there is none — and it says so in words, never as a figure
     * that could be read as the running semester's.
     *
     * This used to assert an em dash, which was how absence rendered before
     * Phase 7C §1. The dash is gone; the guarantee it stood for is not, so the
     * assertion moved onto the guarantee itself.
     */
    expect(within(strip).getByText('Latest SGPA')).toBeTruthy();
    expect(within(strip).queryByText('Current SGPA')).toBeNull();

    const lastSgpa = within(strip).getByRole('group', { name: 'Latest SGPA' });
    expect(lastSgpa?.textContent ?? '').toMatch(/Unavailable/);
    expect(lastSgpa?.textContent ?? '').not.toMatch(/\d\.\d\d/);
  });

  it('shows no semester panel until one is marked in progress', async () => {
    renderWith(<DashboardPage />);
    await waitFor(() => {
      // No semester is in progress, so no status label appears beside the title.
      expect(screen.queryByText('In progress')).toBeNull();
    });
  });
});

/* -------------------------------------------------------------------------- */
/* An unavailable historical rule set                                         */
/* -------------------------------------------------------------------------- */

describe('a semester whose rules this build does not have', () => {
  function pinnedToMissing(): SemesterResult {
    return {
      ...result(2, [['BMATS201', 4, 'O']]),
      // A valid scheme, so the current rules ARE available. They must not be used.
      ruleSetId: 'vtu-2029-imaginary',
    };
  }

  /*
   * D. THE SCREEN SAYS SO. Silence here would be the worst outcome: a blank
   * SGPA that looks like an entry the student forgot, beside semesters that
   * worked.
   */
  it('says which rules are missing rather than leaving a silent blank', async () => {
    const { bundle } = createMemoryRepositories({ results: [pinnedToMissing()] });
    renderWith(<SemestersPage />, { repositories: bundle });
    await openSemester(2);

    expect(await screen.findByText(/rules this version of GradTools does not have/)).toBeTruthy();
    // Named beside the semester's own missing SGPA as well as in the notice,
    // so a student reading either one learns the same thing.
    expect(screen.getAllByText(/vtu-2029-imaginary/).length).toBeGreaterThan(0);
  });

  /*
   * E. AND WHEN THE RULES ARE FINE BUT THE ROWS ARE NOT. The reported bug:
   * four imported semesters, every subject without credits, and eight em
   * dashes that read as "you have not entered this" — which the student had.
   */
  it('names the subjects that stopped an SGPA rather than only dashing it', async () => {
    /*
     * A code the published catalogue does not cover (BXX299), graded but with no
     * credit the student recorded and none in the catalogue to fall back to, is
     * the genuine "no credits" case: SGPA cannot be formed and the subject is
     * named. (A code the catalogue knows now resolves its official credits and
     * no longer stalls here — see subject-metadata.test.ts.)
     */
    const noCredits: SemesterResult = {
      ...result(2, [['BXX299', 4, 'O']]),
      subjects: result(2, [['BXX299', 4, 'O']]).subjects.map((subject) => ({
        ...subject,
        credits: null,
      })),
    };
    const { bundle } = createMemoryRepositories({ results: [noCredits] });
    renderWith(<SemestersPage />, { repositories: bundle });
    await openSemester(2);

    expect(await screen.findByText(/BXX299 has no credits/)).toBeTruthy();
  });

  it('does not show an SGPA worked out under the current rules', async () => {
    const { bundle } = createMemoryRepositories({ results: [pinnedToMissing()] });
    renderWith(<SemestersPage />, { repositories: bundle });
    await openSemester(2);

    await screen.findByText(/rules this version of GradTools does not have/);
    // 'O' on 4 credits is 10.00 under the current rules. It must not appear.
    expect(screen.queryByText('10.00')).toBeNull();
  });

  /* The fallback wording belongs to a record with NO pin, and only that. */
  it('does not claim it was read under the current rules', async () => {
    const { bundle } = createMemoryRepositories({ results: [pinnedToMissing()] });
    renderWith(<SemestersPage />, { repositories: bundle });
    await openSemester(2);

    await screen.findByText(/rules this version of GradTools does not have/);
    expect(screen.queryByText(/read under the current rules/)).toBeNull();
  });

  it('still says so for a record saved before rule versions were recorded', async () => {
    const { bundle } = createMemoryRepositories({
      results: [{ ...result(2, [['BMATS201', 4, 'O']]), ruleSetId: null }],
    });
    renderWith(<SemestersPage />, { repositories: bundle });
    await openSemester(2);

    expect(await screen.findByText(/read under the current rules/)).toBeTruthy();
  });
});
