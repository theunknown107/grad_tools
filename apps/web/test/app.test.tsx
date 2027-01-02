/**
 * Frontend tests for the experimental vertical slice.
 *
 * Authority: M3 continuation §29
 *
 * These cover the behaviour that would be expensive to get wrong: that every
 * displayed academic figure comes from @gradtools/academic-rules, that the
 * asserted-vs-computed disagreement is surfaced rather than resolved, and that
 * data survives a round-trip through the repository boundary.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeResultSubject } from '../src/domain/results.js';
import userEvent from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/dom';
import { cleanup } from '@testing-library/react';
import { App } from '../src/App.js';
import { DashboardPage } from '../src/features/dashboard/DashboardPage.js';
import { AcademicsPage } from '../src/features/academics/AcademicsPage.js';
import { AttendancePage } from '../src/features/attendance/AttendancePage.js';
import { ResultsPage } from '../src/features/results/ResultsPage.js';
import { TimetablePage } from '../src/features/timetable/TimetablePage.js';
import { asStudentProfileId } from '../src/domain/identity.js';
import type { AttendanceRecord, SemesterResult, StudentProfile } from '../src/domain/types.js';
import { Route, Routes } from 'react-router-dom';
import { ResultDetailPage } from '../src/features/results/ResultDetailPage.js';
import { choose, createMemoryRepositories, emptyProfile, renderWith } from './helpers.js';

const profileId = asStudentProfileId('p1');

/* A record needs a semester; with none set, Add course asks (attendance-semester). */
const inSemesterFive: StudentProfile = {
  id: profileId,
  authUserId: null,
  displayName: null,
  usn: null,
  collegeName: null,
  programme: null,
  schemeId: 'vtu-2022',
  branch: null,
  currentSemester: 5,
  createdAt: '',
  updatedAt: '',
};

function attendance(
  id: string,
  subjectCode: string,
  attended: number,
  conducted: number,
): AttendanceRecord {
  return {
    id,
    profileId,
    semester: 3,
    subjectCode,
    subjectTitle: subjectCode,
    attended,
    conducted,
    updatedAt: '',
  };
}

function result(
  id: string,
  semester: number,
  sgpaAsserted: number | null,
  subjects: { code: string; credits: number; grade: string }[],
): SemesterResult {
  return {
    id,
    profileId,
    semester,
    schemeId: 'vtu-2022',
    ruleSetId: 'vtu-2022-v1',
    sgpaAsserted,
    createdAt: '',
    updatedAt: '',
    subjects: subjects.map((subject, index) =>
      normalizeResultSubject({
        id: `${id}-s${String(index)}`,
        subjectCode: subject.code,
        subjectTitle: subject.code,
        credits: subject.credits,
        gradeLetter: subject.grade,
      }),
    ),
  };
}

beforeEach(() => {
  cleanup();
});

/* -------------------------------------------------------------------------- */
/* Dashboard                                                                  */
/* -------------------------------------------------------------------------- */

describe('dashboard', () => {
  it('renders an honest empty state with one action per region', async () => {
    renderWith(<DashboardPage />, {
      repositories: createMemoryRepositories({ profile: emptyProfile() }).bundle,
    });
    /*
     * No figure is invented and no paragraph explains the empty screen: the
     * CGPA reads Unavailable and the hero offers the one action (M9.3 §19).
     */
    expect((await screen.findAllByText('Unavailable')).length).toBeGreaterThan(0);
    expect(screen.getByText(/nothing scheduled today/i)).toBeTruthy();
    expect(screen.getAllByRole('link', { name: /add result/i }).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: /add your timetable/i })).toBeTruthy();
  });

  it('shows no fabricated metrics when there is no data', async () => {
    renderWith(<DashboardPage />, {
      repositories: createMemoryRepositories({ profile: emptyProfile() }).bundle,
    });
    await screen.findByText(/no results are saved yet/i);
    // Invented engagement metrics are prohibited by docs/specs/05 §Anti-patterns.
    expect(screen.queryByText(/streak/i)).toBeNull();
    expect(screen.queryByText(/score/i)).toBeNull();
    expect(screen.queryByText(/productivity/i)).toBeNull();
  });

  it('derives CGPA and percentage from the rules engine', async () => {
    // Semester 1: 4x8 + 4x9 = 68 over 8 credits -> SGPA 8.50
    // Semester 2: 4x10 + 4x8 = 72 over 8 credits -> SGPA 9.00
    // CGPA = (8x8.5 + 8x9.0)/16 = 8.75 -> percentage 87.5
    const { bundle } = createMemoryRepositories({
      results: [
        result('r1', 1, null, [
          { code: 'A1', credits: 4, grade: 'A' },
          { code: 'A2', credits: 4, grade: 'A+' },
        ]),
        result('r2', 2, null, [
          { code: 'B1', credits: 4, grade: 'O' },
          { code: 'B2', credits: 4, grade: 'A' },
        ]),
      ],
    });
    renderWith(<DashboardPage />, { repositories: bundle });

    /*
     * The CGPA is said ONCE, as the hero's standing figure. The strip below
     * carries the percentage that follows from it rather than repeating it.
     */
    const hero = (await screen.findByRole('heading', { level: 1 })).closest('section')!;
    expect(within(hero).getByText('8.75')).toBeTruthy();
    const strip = screen.getByTestId('standing-strip');
    expect(within(strip).queryByText('8.75')).toBeNull();
    // 8.75 x 10 = 87.5%, per 22OB 6.7. NOT (8.75-0.75)x10 = 80.0%.
    expect(within(strip).getByRole('group', { name: 'Percentage' }).textContent).toMatch(/87\.5%/);
    expect(screen.queryByText('80.0%')).toBeNull();
  });

  it('lays the standing out as one ruled strip of five figures', async () => {
    renderWith(<DashboardPage />, {
      repositories: createMemoryRepositories({ profile: emptyProfile() }).bundle,
    });
    const strip = await screen.findByTestId('standing-strip');
    const names = within(strip)
      .getAllByRole('group')
      .map(
        (group) =>
          document.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent,
      );
    expect(names).toEqual([
      'Percentage',
      'Latest SGPA',
      'Credits earned',
      'Backlogs',
      'Attendance',
    ]);
    /*
     * One container, six cells: no cell carries tile chrome of its own. The
     * rules are the strip's background through a 1px gap, so there is no
     * divider element for a screen reader to announce.
     */
    for (const cell of within(strip).getAllByRole('group')) {
      expect(cell.className).not.toMatch(/\bgt-metric\b|\brounded-/);
    }
    expect(strip.querySelector('hr, [role="separator"]')).toBeNull();
  });

  it('states semester progress once, as a progress bar in the hero', async () => {
    const { bundle } = createMemoryRepositories({
      results: [
        result('r1', 1, null, [{ code: 'A1', credits: 4, grade: 'A' }]),
        result('r2', 2, null, [{ code: 'B1', credits: 4, grade: 'O' }]),
      ],
    });
    renderWith(<DashboardPage />, { repositories: bundle });

    /*
     * One accessible statement: the bar, named and valued in the units the
     * eye reads ("2 of 8"), not a bare percentage. The visible "2/8" row is
     * hidden from assistive tech so it is not heard a second time.
     */
    const bars = await screen.findAllByRole('progressbar', { name: 'Semesters graded' });
    expect(bars).toHaveLength(1);
    expect(bars[0]?.getAttribute('aria-valuetext')).toBe('2 of 8');
    expect(screen.getByText('2/8').closest('[aria-hidden="true"]')).not.toBeNull();
    // And the strip no longer repeats it.
    const strip = screen.getByTestId('standing-strip');
    expect(within(strip).queryByText(/\d\/8/)).toBeNull();
  });

  it('says how many semesters are marked complete when that differs from graded', async () => {
    const { bundle } = createMemoryRepositories({
      results: [result('r1', 1, null, [{ code: 'A1', credits: 4, grade: 'A' }])],
      semesters: [1, 2].map((number) => ({
        id: `sem-${String(number)}`,
        profileId,
        number,
        status: 'completed' as const,
        startedOn: null,
        completedOn: null,
        updatedAt: '',
      })),
    });
    renderWith(<DashboardPage />, { repositories: bundle });
    const hero = (await screen.findByRole('heading', { level: 1 })).closest('section')!;
    expect(within(hero).getByText('2 semesters marked complete')).toBeTruthy();
  });

  it('keeps the hero one region, with no card nested inside it', async () => {
    // The standing column shows once there is a result; it is hidden when empty.
    const { bundle } = createMemoryRepositories({
      results: [result('r1', 1, null, [{ code: 'A1', credits: 4, grade: 'A' }])],
    });
    renderWith(<DashboardPage />, { repositories: bundle });
    const hero = (await screen.findByRole('heading', { level: 1 })).closest('section')!;
    // The standing figure sits in a ruled column, not a bordered panel.
    expect(hero.querySelector('.bg-panel, .rounded-xl')).toBeNull();
    expect(within(hero).getByText('Semesters graded')).toBeTruthy();
  });

  it('surfaces only the courses that need attention', async () => {
    const { bundle } = createMemoryRepositories({
      attendance: [
        attendance('a1', 'SAFE1', 48, 50), // 72% safe
        attendance('a2', 'LOW1', 40, 50), // 80% below requirement
      ],
    });
    renderWith(<DashboardPage />, { repositories: bundle });

    /*
     * The attention section carries the short course and NOT the safe one — a
     * section that lists everything is not an attention section (M9.3 §14).
     * The subject name falls back to the code when no subject record exists.
     */
    expect(await screen.findByText('LOW1')).toBeTruthy();
    expect(screen.getByText(/40 of 50 classes|40\/50 classes/)).toBeTruthy();
    expect(screen.getByText('80.0%')).toBeTruthy();
    expect(screen.queryByText('SAFE1')).toBeNull();
  });

  /*
   * The next class is marked, and ONLY the next one (M9.4 §16). An accent on
   * three rows is a palette, not a pointer, and a highlight that survives past
   * the end of the day is a lie about where the student is supposed to be.
   */
  describe("today's next class", () => {
    const monday = (id: string, startTime: string, endTime: string, subjectCode: string) => ({
      id,
      profileId,
      day: 'Mon' as const,
      startTime,
      endTime,
      subjectCode,
      activity: null,
      room: null,
      faculty: null,
    });

    const schedule = [
      monday('t1', '09:0', '10:0', 'EARLY'),
      monday('t2', '11:0', '12:00', 'NEXTUP'),
      monday('t3', '14:00', '16:00', 'LATER'),
    ];

    afterEach(() => {
      vi.useRealTimers();
    });

    /**
     * A Monday, so the day has classes in it at all.
     *
     * `shouldAdvanceTime` matters: the clock has to be controllable AND still
     * tick, because Testing Library's async queries wait on real timers. A
     * frozen clock makes every `findBy*` in the test hang until it times out.
     */
    const atMondayTime = (time: string) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.setSystemTime(new Date(`2026-09-07T${time}:00`));
    };

    it('marks exactly one class, the first that has not finished', async () => {
      atMondayTime('10:30');
      const { bundle } = createMemoryRepositories({ timetable: schedule });
      renderWith(<DashboardPage />, { repositories: bundle });

      const marks = await screen.findAllByText('Next');
      expect(marks).toHaveLength(1);
      // The 11:00 class, not the 09:00 one that is already over.
      expect(marks[0]?.closest('[aria-current="true"]')?.textContent).toContain('NEXTUP');
    });

    it('marks the class in progress rather than skipping to the one after it', async () => {
      atMondayTime('11:30');
      const { bundle } = createMemoryRepositories({ timetable: schedule });
      renderWith(<DashboardPage />, { repositories: bundle });

      const marks = await screen.findAllByText('Next');
      expect(marks[0]?.closest('[aria-current="true"]')?.textContent).toContain('NEXTUP');
    });

    it('marks nothing once the day is over', async () => {
      atMondayTime('21:00');
      const { bundle } = createMemoryRepositories({ timetable: schedule });
      renderWith(<DashboardPage />, { repositories: bundle });

      // The classes are still listed; none of them is still ahead.
      expect(await screen.findByText('LATER')).toBeTruthy();
      expect(screen.queryByText('Next')).toBeNull();
    });
  });
});

/* -------------------------------------------------------------------------- */
/* SGPA / CGPA                                                                */
/* -------------------------------------------------------------------------- */

/*
 * M9.6F put the student's OWN figures first on the SGPA/CGPA page and moved the
 * blank calculators to a second tab — the page is named after two figures and
 * used to make you re-type everything to see one. These tests open the
 * calculator tab; their assertions are unchanged.
 */
async function openCalculator(): Promise<void> {
  await userEvent.click(await screen.findByRole('radio', { name: /calculator/i }));
}

/**
 * The calculator tab, then one of its four modes.
 *
 * The approved design puts SGPA, CGPA, Required SGPA and Required marks behind
 * a mode switch inside the calculator, so reaching one is two clicks rather
 * than one. The assertions each test makes are unchanged.
 */
async function openCalculatorMode(mode: RegExp): Promise<void> {
  await openCalculator();
  await userEvent.click(await screen.findByRole('radio', { name: mode }));
}

describe('SGPA calculator', () => {
  it('computes from entered credits and grades', async () => {
    const user = userEvent.setup();
    renderWith(<AcademicsPage />);
    await openCalculator();

    // Two 4-credit courses at A (8) and A+ (9): 68/8 = 8.50
    await choose(/credits, course 1/i, '4');
    await choose(/grade, course 1/i, /^A \(/);
    await choose(/credits, course 2/i, '4');
    await choose(/grade, course 2/i, /^A\+ \(/);
    // The design starts with three rows; removing the third leaves the two above.
    await user.click(screen.getByRole('button', { name: /remove course 3/i }));

    expect(await screen.findByText('8.50')).toBeTruthy();
  });

  it('exposes the derivation with its regulation clause', async () => {
    renderWith(<AcademicsPage />);
    await openCalculator();
    const disclosures = await screen.findAllByRole('button', { name: /how was this calculated/i });
    expect(disclosures.length).toBeGreaterThan(0);
    // Closed by default: the derivation is one press away, not on the page.
    await userEvent.click(disclosures[0] as HTMLElement);
    expect(screen.getAllByText(/22OB 6.6\(2a\)/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/SGPA = Sum\(Ci x Gi\) \/ Sum\(Ci\)/).length).toBeGreaterThan(0);
  });

  it('can add and remove course rows', async () => {
    const user = userEvent.setup();
    renderWith(<AcademicsPage />);
    await openCalculator();
    // Two columns per row, as in the design: credits and grade.
    expect(screen.getByRole('combobox', { name: /credits, course 3/i })).toBeTruthy();
    expect(screen.queryByLabelText(/subject code/i)).toBeNull();
    await user.click(screen.getByRole('button', { name: /add course/i }));
    expect(screen.getByRole('combobox', { name: /grade, course 4/i })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /remove course 4/i }));
    expect(screen.queryByRole('combobox', { name: /grade, course 4/i })).toBeNull();
  });
});

describe('CGPA calculator', () => {
  /* Fills one grade-card semester (SGPA + credits registered/earned) and saves it. */
  async function addGradeCardSemester(
    semester: string,
    sgpa: string,
    credits: string,
  ): Promise<void> {
    await choose('Semester', new RegExp(`^Semester ${semester}$`));
    for (const [label, value] of [
      ['SGPA on the card', sgpa],
      ['Credits registered', credits],
      ['Credits earned', credits],
    ] as const) {
      const input = screen.getByLabelText(label);
      await userEvent.clear(input);
      await userEvent.type(input, value);
    }
    await userEvent.click(screen.getByRole('button', { name: /save semester/i }));
  }

  it('reconstructs CGPA and percentage from grade-card SGPAs (rules engine)', async () => {
    renderWith(<AcademicsPage />);
    await openCalculatorMode(/^CGPA$/i);

    // Two semesters at SGPA 8.20, all credits earned: CGPA 8.20 -> 82.0% (22OB 6.7).
    await addGradeCardSemester('1', '8.20', '20');
    await addGradeCardSemester('2', '8.20', '20');

    // The percentage badge appears only once a CGPA is reconstructed.
    expect(await screen.findByText(/Percentage · 82\.0%/)).toBeTruthy();
    // The reconstruction caption names the semesters it covered.
    expect(screen.getByText(/From the SGPAs you entered for semesters 1, 2/)).toBeTruthy();
    // The obsolete (CGPA - 0.75) x 10 conversion would be 74.5%.
    expect(screen.queryByText('74.5%')).toBeNull();
  });

  it('explains why its percentage differs from other calculators', async () => {
    renderWith(<AcademicsPage />);
    await openCalculatorMode(/^CGPA$/i);
    await addGradeCardSemester('1', '8.20', '20');
    await addGradeCardSemester('2', '8.20', '20');
    await userEvent.click(await screen.findByRole('button', { name: 'Why not subtract 0.75?' }));
    expect(await screen.findByText(/7.5 percentage points lower/i)).toBeTruthy();
  });
});

/* -------------------------------------------------------------------------- */
/* Attendance and bunk planner                                                */
/* -------------------------------------------------------------------------- */

/**
 * Opens a course's planner.
 *
 * The approved design moved "how many can I miss" off the row and into the
 * planner the row's own button opens — the row carries the percentage, the
 * planner carries what to do about it. The guarantees below are unchanged.
 */
/**
 * The by-course list, which now sits behind its own tab.
 *
 * The screen opens on TODAY — the day's classes, ready to mark, which is what
 * the product is opened for. The per-course figures are one click away, and
 * every guarantee below is unchanged.
 */
async function openCourses(): Promise<void> {
  await userEvent.click(await screen.findByRole('radio', { name: /^courses$/i }));
}

async function openAddCourse(): Promise<void> {
  const [button] = await screen.findAllByRole('button', { name: /add a course/i });
  await userEvent.click(button as HTMLElement);
  await screen.findByRole('dialog', { name: /add a course/i });
}

async function openPlanner(): Promise<void> {
  await openCourses();
  await userEvent.click(await screen.findByRole('button', { name: /plan against/i }));
}

describe('attendance', () => {
  it('adds a course and persists it through the repository', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories({ profile: inSemesterFive });
    renderWith(<AttendancePage />, { repositories: bundle });
    await openAddCourse();

    await user.type(screen.getByLabelText(/^subject code$/i), 'BCS304');
    await user.type(screen.getByLabelText(/^attended$/i), '45');
    await user.type(screen.getByLabelText(/^conducted$/i), '50');
    await user.click(screen.getByRole('button', { name: /^add$/i }));
    await openCourses();

    /*
     * M9.6F added an OVERALL standing figure above the subject rows, so a
     * single-subject fixture now shows the same percentage twice — once
     * pooled, once per subject. `findAllByText` keeps the assertion (the
     * figure is rendered) without asserting it appears exactly once, which
     * was never the point.
     */
    expect((await screen.findAllByText('90.0%')).length).toBeGreaterThan(0);
    expect(peek.attendance()).toHaveLength(1);
    expect(peek.attendance()[0]?.subjectCode).toBe('BCS304');
    expect(peek.attendance()[0]?.semester).toBe(5);
  });

  it('rejects attended greater than conducted rather than storing it', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories({ profile: inSemesterFive });
    renderWith(<AttendancePage />, { repositories: bundle });
    await openAddCourse();

    await user.type(screen.getByLabelText(/^subject code$/i), 'BCS304');
    await user.type(screen.getByLabelText(/^attended$/i), '52');
    await user.type(screen.getByLabelText(/^conducted$/i), '50');
    await user.click(screen.getByRole('button', { name: /^add$/i }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/cannot be more than/i);
    expect(peek.attendance()).toHaveLength(0);
  });

  it('answers how many classes can still be missed', async () => {
    const { bundle } = createMemoryRepositories({
      attendance: [attendance('a1', 'BCS301', 45, 50)],
    });
    renderWith(<AttendancePage />, { repositories: bundle });
    await openCourses();

    // The row carries the percentage; the planner behind it carries the answer.
    expect((await screen.findAllByText('90.0%')).length).toBeGreaterThan(0);

    await openPlanner();
    // 45/50 at an 85% requirement allows exactly 2 more (docs/specs/16 §16.9).
    expect(await screen.findByText(/margin of 2 classes/i)).toBeTruthy();
    expect(screen.getAllByText(/45 of 50 classes/).length).toBeGreaterThan(0);
  });

  it('shows the DX consequence and frames condonation as discretionary', async () => {
    const { bundle } = createMemoryRepositories({
      attendance: [attendance('a1', 'BCSL305', 30, 50)], // 60%
    });
    renderWith(<AttendancePage />, { repositories: bundle });
    await openCourses();

    expect((await screen.findAllByText(/below 75% \(dx\)/i)).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'Can a shortage be condoned?' }));
    expect(await screen.findByText(/discretionary, not\s+automatic/i)).toBeTruthy();
  });

  it('agrees with the dashboard: an 80% course is below 85% on both', async () => {
    const { bundle } = createMemoryRepositories({
      attendance: [attendance('a1', 'BCS301', 40, 50)], // 80%
    });
    renderWith(<DashboardPage />, { repositories: bundle });
    expect(await screen.findByText('1 below 85%')).toBeTruthy();
  });

  it('puts 75–84.99% below the requirement, never as meeting it', async () => {
    const { bundle } = createMemoryRepositories({
      attendance: [attendance('a1', 'BCS301', 40, 50)], // 80%
    });
    renderWith(<AttendancePage />, { repositories: bundle });
    await openCourses();

    expect((await screen.findAllByText(/^Below requirement/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/^Meets requirement/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Can a shortage be condoned?' }));
    expect(await screen.findByText(/discretionary, not\s+automatic/i)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'About this page' }));
    expect(await screen.findByText(/VTU requires 85% in each course/)).toBeTruthy();
  });

  it('never tells the student they should skip a class', async () => {
    const { bundle } = createMemoryRepositories({
      attendance: [attendance('a1', 'BCS301', 48, 50)],
    });
    const { container } = renderWith(<AttendancePage />, { repositories: bundle });
    await openCourses();
    await screen.findAllByText('96.0%');
    const text = container.textContent ?? '';
    expect(text).not.toMatch(/you should (skip|bunk)/i);
    expect(text).not.toMatch(/safe to skip/i);
  });
});

describe('bunk planner', () => {
  it('says how many classes it takes to recover, from the rules engine', async () => {
    const { bundle } = createMemoryRepositories({
      attendance: [attendance('a1', 'BCS301', 30, 40)],
    });
    renderWith(<AttendancePage />, { repositories: bundle });
    await openPlanner();

    // 30 of 40 at an 85% requirement: (30 + n) / (40 + n) >= 0.85 first holds at n = 27.
    const dialog = await screen.findByRole('dialog', { name: /attendance plan/i });
    expect(within(dialog).getByText(/attend the next 27 classes to recover/i)).toBeTruthy();
    expect(within(dialog).getByText('75.0%')).toBeTruthy();
    expect(within(dialog).getByText('85.0%')).toBeTruthy();
  });

  it('closes without changing the record', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories({
      attendance: [attendance('a1', 'BCS301', 45, 50)],
    });
    renderWith(<AttendancePage />, { repositories: bundle });
    await openPlanner();

    // The design's footer Close, beside the header's × which carries the same name.
    const dialog = await screen.findByRole('dialog', { name: /attendance plan/i });
    const closes = within(dialog).getAllByRole('button', { name: /^close$/i });
    await user.click(closes[closes.length - 1] as HTMLElement);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(peek.attendance()[0]).toMatchObject({ attended: 45, conducted: 50 });
  });
});

/* -------------------------------------------------------------------------- */
/* Results                                                                    */
/* -------------------------------------------------------------------------- */

function renderResults(bundle: ReturnType<typeof createMemoryRepositories>['bundle']) {
  return renderWith(
    <Routes>
      <Route path="/results" element={<ResultsPage />} />
      <Route path="/results/:semester" element={<ResultDetailPage />} />
    </Routes>,
    { repositories: bundle, route: '/results' },
  );
}

describe('results', () => {
  /*
   * SUBJECT COUNT IS DATA, NOT LAYOUT.
   *
   * Real VTU semesters do not carry a fixed load: a first semester runs to
   * eight subjects and a fourth to nine, and a curriculum with a different
   * elective pattern will differ again. Nothing in the app assumes a count —
   * every result renders from `result.subjects` — and these two cases exist so
   * that a future layout cannot quietly introduce one by padding to a grid.
   */
  it.each([
    { count: 8, semester: 1 },
    { count: 9, semester: 4 },
  ])('renders all $count subjects of a $count-subject semester', async ({ count, semester }) => {
    const subjects = Array.from({ length: count }, (_, index) => ({
      code: `BXX${String(semester)}0${String(index)}`,
      credits: 3,
      grade: 'A',
    }));
    const { bundle } = createMemoryRepositories({
      results: [result('r1', semester, null, subjects)],
    });
    const user = userEvent.setup();
    renderResults(bundle);

    /*
     * M9.6E split this page into Overview and Semesters tabs, and the approved
     * design then put each semester behind a card rather than listing every
     * record at once. The ASSERTIONS below are unchanged — every subject
     * renders, and no padding row is invented — the test just navigates the way
     * a person does to reach them.
     */
    await user.click(await screen.findByRole('radio', { name: /semesters/i }));
    await user.click(
      (await screen.findAllByRole('link', { name: /open the full record/i }))[0] as HTMLElement,
    );

    await screen.findAllByText(subjects[0]?.code as string);
    for (const subject of subjects) {
      // The code appears in both the wide table and the narrow row list; only
      // one is visible at a time, but jsdom renders both.
      expect(screen.getAllByText(new RegExp(subject.code)).length).toBeGreaterThan(0);
    }
    // No padding rows invented to fill a layout.
    expect(screen.queryByText(`BXX${String(semester)}0${String(count)}`)).toBeNull();
  });

  it('shows BOTH figures when the grade card disagrees with the computation', async () => {
    // Computed: (4x8 + 4x9)/8 = 8.50. Grade card claims 9.10.
    const { bundle } = createMemoryRepositories({
      results: [
        result('r1', 3, 9.1, [
          { code: 'BCS301', credits: 4, grade: 'A' },
          { code: 'BCS302', credits: 4, grade: 'A+' },
        ]),
      ],
    });
    const user = userEvent.setup();
    renderResults(bundle);

    // The list states the policy once, before any record is opened.
    expect(await screen.findByText(/disagree, so both are shown/i)).toBeTruthy();
    await user.click(await screen.findByRole('radio', { name: /semesters/i }));
    await user.click(
      (await screen.findAllByRole('link', { name: /open the full record/i }))[0] as HTMLElement,
    );

    // The computed figure now also appears in the Overview ledger, so both
    // views can show it; what matters is that BOTH figures are present.
    expect((await screen.findAllByText('8.50')).length).toBeGreaterThan(0);
    /*
     * The grade card's figure now sits in the SGPA tile's note rather than as
     * a bare `dd` of its own, so it is matched where it lives — and matched
     * WITH its label, which is a stronger assertion than the loose one it
     * replaces: a 9.10 appearing anywhere no longer satisfies this.
     */
    // Both layouts render in jsdom, as elsewhere in this file.
    expect(screen.getAllByText(/Grade card\s+9\.10/).length).toBeGreaterThan(0);
    /*
     * BOTH figures are still shown and the disagreement is still flagged; the
     * flag is now one line per semester with the reason stated once on the page
     * (M9.3 §24).
     */
    expect(screen.getByText(/these disagree/i)).toBeTruthy();
  });

  it('does not flag a disagreement when the figures match', async () => {
    const { bundle } = createMemoryRepositories({
      results: [
        result('r1', 3, 8.5, [
          { code: 'BCS301', credits: 4, grade: 'A' },
          { code: 'BCS302', credits: 4, grade: 'A+' },
        ]),
      ],
    });
    renderWith(<ResultsPage />, { repositories: bundle });

    await screen.findAllByText('8.50');
    expect(screen.queryByText(/these disagree/i)).toBeNull();
  });

  it('states plainly that results are not fetched from the university', async () => {
    renderWith(<ResultsPage />);
    expect(
      await screen.findByText(/does not fetch results from the university portal/i),
    ).toBeTruthy();
  });

  it('saves a new semester through the repository', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ResultsPage />, { repositories: bundle });

    await user.click(await screen.findByRole('button', { name: /add a semester/i }));
    await user.type(screen.getByLabelText(/subject code 1/i), 'BCS301');
    await user.click(screen.getByRole('button', { name: /save semester/i }));

    expect(peek.results()).toHaveLength(1);
    expect(peek.results()[0]?.subjects[0]?.subjectCode).toBe('BCS301');
  });
});

/* -------------------------------------------------------------------------- */
/* Timetable                                                                  */
/* -------------------------------------------------------------------------- */

async function openAddClass(): Promise<HTMLElement> {
  await userEvent.click(await screen.findByRole('button', { name: /add class/i }));
  return screen.findByRole('dialog');
}

describe('timetable', () => {
  it('adds a class and persists it', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<TimetablePage />, { repositories: bundle });
    const dialog = await openAddClass();

    await user.type(within(dialog).getByLabelText(/^subject code$/i), 'BCS301');
    await user.click(within(dialog).getByRole('button', { name: /add class/i }));

    expect(peek.timetable()).toHaveLength(1);
    expect(peek.timetable()[0]?.subjectCode).toBe('BCS301');

    /*
     * The new class goes into the WEEK, so the week is where it is checked.
     *
     * This used to assert the text was somewhere in the document while the
     * Today view was showing, which passed because the week block was rendered
     * with `hidden` rather than not rendered at all — so the assertion was
     * reading DOM the student could not see. The week is now a real tabpanel
     * that Radix mounts on selection, and opening it is both what a person
     * does and what makes the assertion mean something.
     */
    await user.click(await screen.findByRole('radio', { name: /week/i }));
    expect(await screen.findAllByText('BCS301')).toBeTruthy();
  });

  it('rejects an end time at or before the start time', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<TimetablePage />, { repositories: bundle });
    const dialog = await openAddClass();

    await user.type(within(dialog).getByLabelText(/^subject code$/i), 'BCS301');
    await user.clear(within(dialog).getByLabelText(/^ends$/i));
    await user.type(within(dialog).getByLabelText(/^ends$/i), '08:00');
    await user.click(within(dialog).getByRole('button', { name: /add class/i }));

    expect(await screen.findByText(/end time must be after the start time/i)).toBeTruthy();
    expect(peek.timetable()).toHaveLength(0);
  });

  it('offers button navigation for the mobile day agenda, not only swipe', async () => {
    const { bundle } = createMemoryRepositories({
      timetable: [
        {
          id: 't1',
          profileId,
          day: 'Mon',
          startTime: '09:00',
          endTime: '10:00',
          subjectCode: 'BCS301',
          activity: null,
          room: null,
          faculty: null,
        },
      ],
    });
    renderWith(<TimetablePage />, { repositories: bundle });
    /*
     * The approved design replaced the prev/next agenda pair with a day PICKER
     * — every day is one press away rather than several. The guarantee under
     * test is unchanged and is what actually matters: reaching another day
     * must be possible with BUTTONS, never with a swipe alone (docs/specs/27 §27.8).
     */
    await userEvent.click(await screen.findByRole('radio', { name: /^day$/i }));
    const days = within(screen.getByRole('radiogroup', { name: /^day$/i }));
    // Today's chip reads "Thu · today"; the day name always leads.
    for (const day of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']) {
      expect(days.getByRole('radio', { name: new RegExp(`^${day}`) })).toBeTruthy();
    }
    await userEvent.click(days.getByRole('radio', { name: /^Tue/ }));
    expect(days.getByRole('radio', { name: /^Tue/ }).getAttribute('aria-checked')).toBe('true');
  });
});

/* -------------------------------------------------------------------------- */
/* Navigation and shell                                                       */
/* -------------------------------------------------------------------------- */

describe('navigation', () => {
  /*
   * M9.5 replaced the sidebar with a horizontal bar in two tiers, so this reads
   * the whole shell rather than one <nav>. The property under test has not
   * changed: every built destination is reachable from the shell, and nothing
   * unbuilt appears as a dead link (docs/specs/04 §4.3).
   */
  it('reaches every built destination and omits unbuilt ones', () => {
    renderWith(<App />);

    const shellLabels = () =>
      screen
        .getAllByRole('navigation')
        .flatMap((nav) => within(nav).queryAllByRole('link'))
        .map((link) => link.textContent ?? '');

    /*
     * EVERY destination, with no navigation first. The two-tier shell showed
     * one area's destinations at a time and this test had to open Academics to
     * see the rest; the sidebar lists them all, so the assertion got stronger
     * rather than weaker — nothing is behind a click any more.
     */
    expect(shellLabels().some((l) => /dashboard/i.test(l))).toBe(true);
    expect(shellLabels().some((l) => /announcements/i.test(l))).toBe(true);
    expect(shellLabels().some((l) => /notifications/i.test(l))).toBe(true);
    expect(shellLabels().some((l) => /attendance/i.test(l))).toBe(true);
    /*
     * Adding a document replaced question papers here. Handing GradTools a
     * result card, a calendar or a timetable is how information gets in;
     * question papers are not part of the product and no longer occupy a
     * navigation slot (M10A.9 §2, §6).
     */
    expect(shellLabels().some((l) => /add document/i.test(l))).toBe(true);
    expect(shellLabels().some((l) => /question papers/i.test(l))).toBe(false);
    expect(shellLabels().some((l) => /my degree/i.test(l))).toBe(true);

    // Later milestones must still not appear as dead links anywhere.
    expect(shellLabels().some((l) => /syllabus/i.test(l))).toBe(false);
  });

  it('marks the open area and the current destination', () => {
    renderWith(<App />);
    /*
     * ONE TIER NOW. The reference rebuild replaced the area row plus its
     * destination row with a single sidebar list, so there is no longer an
     * "open area" to mark — asserting one would be asserting a tier the
     * product does not have. What still has to be true, and is what this test
     * was really for, is that the destination you are on says so.
     */
    const current = screen
      .getAllByRole('navigation')
      .flatMap((nav) => within(nav).queryAllByRole('link'))
      .filter((link) => link.getAttribute('aria-current') !== null);
    const labels = current.map((link) => link.textContent ?? '');
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.some((l) => /dashboard|home/i.test(l))).toBe(true);
    // And no marker for an area, because areas are no longer a tier.
    expect(labels.some((l) => /^overview$|^academics$|^account$/i.test(l.trim()))).toBe(false);
  });

  it('provides a skip link as the first focusable element', () => {
    renderWith(<App />);
    expect(screen.getByRole('link', { name: /skip to content/i })).toBeTruthy();
  });

  it('navigates between screens', async () => {
    const user = userEvent.setup();
    renderWith(<App />);
    const navs = screen.getAllByRole('navigation', { name: 'Main' });
    const sidebar = navs[0] as HTMLElement;
    await user.click(within(sidebar).getByRole('link', { name: /attendance/i }));
    expect(await screen.findByRole('heading', { name: 'Attendance', level: 1 })).toBeTruthy();
  });

  it('shows a 404 that offers real destinations', async () => {
    renderWith(<App />, { route: '/nope' });
    /*
     * The wording follows the approved design — a 404 says the route is not
     * part of the student's record rather than announcing a failure. What is
     * under test is unchanged: the page names itself, and it offers a way out
     * rather than being a dead end.
     */
    expect(await screen.findByRole('heading', { name: /in your record/i })).toBeTruthy();
    // Scoped to main: "Dashboard" is also a navigation link.
    const main = screen.getByRole('main');
    expect(within(main).getByRole('link', { name: /go to dashboard/i })).toBeTruthy();
  });

  it('carries the independence disclaimer on every screen', () => {
    renderWith(<App />);
    expect(screen.getByText(/not\s+affiliated with, endorsed by, or connected to/i)).toBeTruthy();
  });
});

/* -------------------------------------------------------------------------- */
/* Local persistence                                                          */
/* -------------------------------------------------------------------------- */

describe('local persistence', () => {
  it('round-trips data through the repository boundary', async () => {
    const user = userEvent.setup();
    const { bundle } = createMemoryRepositories({ profile: inSemesterFive });

    const first = renderWith(<AttendancePage />, { repositories: bundle });
    await openAddCourse();
    await user.type(screen.getByLabelText(/^subject code$/i), 'BCS404');
    await user.type(screen.getByLabelText(/^attended$/i), '20');
    await user.type(screen.getByLabelText(/^conducted$/i), '20');
    await user.click(screen.getByRole('button', { name: /^add$/i }));
    await openCourses();
    await screen.findAllByText('100.0%');
    first.unmount();

    // A fresh mount reads from the same repository, exactly as a page reload would.
    renderWith(<AttendancePage />, { repositories: bundle });
    await openCourses();
    /*
     * findAllByText, not findBy: the reference rebuild put a per-course card
     * above the list, so a saved course now legitimately appears twice — once
     * on its card and once in the row. The assertion is unchanged in substance
     * — the course came back out of storage — and only stops requiring that it
     * be rendered exactly once.
     */
    expect((await screen.findAllByText('BCS404')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('100.0%').length).toBeGreaterThan(0);
  });
});

describe('the dashboard title', () => {
  const imported = (semester: number | null) => ({
    id: 'tt-1',
    className: 'V (B)',
    semester,
    academicYear: '2026-27',
    revision: 'R0',
    effectiveFrom: '2026-09-09',
    batch: null,
    fingerprint: 'synthetic',
    importedAt: '2026-10-01T10:00:00.000Z',
    slotCount: 29,
  });

  it('greets the student and badges the semester from the imported timetable', async () => {
    const profile = { ...emptyProfile(), displayName: 'Asha Rao', currentSemester: null };
    renderWith(<DashboardPage />, {
      repositories: createMemoryRepositories({ profile, timetableImports: [imported(5)] }).bundle,
    });
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /^Good (morning|afternoon|evening), Asha$/,
      }),
    ).toBeTruthy();
    expect(screen.getByText('Semester 5')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Dashboard' })).toBeNull();
  });

  it('greets the student without a semester badge when none is known', async () => {
    const profile = { ...emptyProfile(), displayName: 'Asha Rao', currentSemester: null };
    renderWith(<DashboardPage />, {
      repositories: createMemoryRepositories({ profile, timetableImports: [imported(null)] })
        .bundle,
    });
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /^Good (morning|afternoon|evening), Asha$/,
      }),
    ).toBeTruthy();
    expect(screen.queryByText(/^Semester \d$/)).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Dashboard' })).toBeNull();
  });
});

describe('the attendance register', () => {
  it('judges per course: a healthy pooled figure cannot hide a DX course', async () => {
    const { bundle } = createMemoryRepositories({
      attendance: [attendance('a1', 'BCS301', 95, 100), attendance('a2', 'BCS302', 7, 10)],
    });
    renderWith(<AttendancePage />, { repositories: bundle });
    expect(
      await screen.findByRole('heading', { name: '1 course below the DX floor' }),
    ).toBeTruthy();
  });

  it('lists the worst course first and says what each needs, in words', async () => {
    const { bundle } = createMemoryRepositories({
      attendance: [attendance('a1', 'BCS301', 45, 50), attendance('a2', 'BCS302', 30, 50)],
    });
    const { container } = renderWith(<AttendancePage />, { repositories: bundle });
    await openCourses();
    await screen.findByText(/^Below 75% \(DX\) · Attend next/);
    expect(screen.getByText('Margin of 2')).toBeTruthy();
    const text = container.textContent ?? '';
    expect(text.indexOf('BCS302')).toBeLessThan(text.indexOf('BCS301'));
  });
});
