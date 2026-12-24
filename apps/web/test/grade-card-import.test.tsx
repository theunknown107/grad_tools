/**
 * Tables read by their own headings, and a grade card from file to saved SGPA.
 * Every code, name and figure here is made up.
 */
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gradeCardDraft, isGradeCard, parseGradeCard } from '../src/domain/grade-card-import.js';
import { asStudentProfileId } from '../src/domain/identity.js';
import { parseResultCard, type ImportLine } from '../src/domain/result-import.js';
import type { TableText } from '../src/domain/result-table.js';
import { GradeCardReview } from '../src/features/import/GradeCardReview.js';
import { createMemoryRepositories, renderWith } from './helpers.js';

afterEach(cleanup);

/** Cells set at fixed columns, as a PDF places them (y grows up the page). */
function page(rows: readonly (readonly string[])[], columns: readonly number[]) {
  const placed: TableText[] = rows.flatMap((cells, row) =>
    cells.flatMap((text, column) =>
      text === ''
        ? []
        : [
            {
              text,
              x: columns[column] ?? 0,
              y: 700 - row * 24,
              width: text.length * 6,
              height: 10,
              page: 1,
            },
          ],
    ),
  );
  const lines: ImportLine[] = rows.map((cells) => ({ text: cells.join(' ').trim(), page: 1 }));
  return { placed, lines };
}

const MARKS = [20, 110, 330, 400, 470, 540];

describe('a result table is read by its headings', () => {
  it('knows external from internal when the card prints external first', () => {
    const { placed, lines } = page(
      [
        ['Semester : 4'],
        ['Subject Code', 'Subject Name', 'External', 'Internal', 'Total', 'Result'],
        ['BQAS401', 'ALGORITHMS', '34', '46', '80', 'P'],
        ['BQAS402', 'OPERATING SYSTEMS', '18', '40', '58', 'P'],
        ['BQAS403', 'DATABASE SYSTEMS', '40', '38', '78', 'P'],
      ],
      MARKS,
    );
    const { rows, semester } = parseResultCard(lines, { placed });
    expect(semester).toBe(4);
    expect(rows.map((row) => [row.internal, row.external, row.total])).toEqual([
      [46, 34, 80],
      [40, 18, 58],
      [38, 40, 78],
    ]);
  });

  it('leaves a mark that is not there empty, rather than sliding the next one into it', () => {
    const { placed, lines } = page(
      [
        ['Semester : 4'],
        ['Subject Code', 'Subject Name', 'Internal', 'External', 'Total', 'Result'],
        ['BQAS401', 'ALGORITHMS', '46', '', '80', 'P'],
        ['BQAS402', 'OPERATING SYSTEMS', '40', '18', '58', 'P'],
        ['BQAS403', 'DATABASE SYSTEMS', '38', '40', '78', 'P'],
      ],
      MARKS,
    );
    const [first] = parseResultCard(lines, { placed }).rows;
    expect([first?.internal, first?.external, first?.total]).toEqual([46, null, 80]);
    expect(first?.warnings.length).toBeGreaterThan(0);
  });

  it('keeps the next semester apart when its headings are not printed again', () => {
    const { placed, lines } = page(
      [
        ['Semester : 4'],
        ['Subject Code', 'Subject Name', 'Internal', 'External', 'Total', 'Result'],
        ['BQAS401', 'ALGORITHMS', '46', '34', '80', 'P'],
        ['BQAS402', 'OPERATING SYSTEMS', '40', '18', '58', 'P'],
        ['Semester : 5'],
        ['BQAS501', 'DATABASE SYSTEMS', '38', '40', '78', 'P'],
      ],
      MARKS,
    );
    const read = parseResultCard(lines, { placed });
    expect(read.semester).toBe(4);
    expect(read.rows.map((row) => row.subjectCode)).toEqual(['BQAS401', 'BQAS402']);
    expect(read.otherSemesterRows).toHaveLength(1);
  });
});

/* (4×9 + 3×8 + 1×10) / 8 = 8.75 */
const card = (sgpa: string) =>
  page(
    [
      ['GRADE CARD'],
      ['Semester : 4'],
      ['Course Code', 'Course Title', 'Credits', 'Grade', 'Credits Earned'],
      ['BQAS401', 'ALGORITHMS', '4', 'A+', '4'],
      ['BQAS402', 'OPERATING SYSTEMS', '3', 'A', '3'],
      ['BQAS403', 'DATABASE LAB', '1', 'O', '1'],
      [`SGPA : ${sgpa}`],
    ],
    [20, 110, 330, 400, 470],
  );
const read = (sgpa: string) => {
  const { placed, lines } = card(sgpa);
  expect(isGradeCard(lines)).toBe(true);
  return parseGradeCard(lines, placed);
};

describe('a grade card', () => {
  it('gives its credits, letters and SGPA, and agrees with itself', () => {
    const parsed = read('8.75');
    expect(parsed.rows.map((row) => [row.subjectCode, row.credits, row.gradeLetter])).toEqual([
      ['BQAS401', 4, 'A+'],
      ['BQAS402', 3, 'A'],
      ['BQAS403', 1, 'O'],
    ]);
    expect(parsed.warnings).toEqual([]);
    expect(gradeCardDraft(parsed)).toEqual({
      semester: '4',
      sgpa: '8.75',
      creditsRegistered: '8',
      creditsEarned: '8',
    });
  });

  it('says so when the letters do not give the printed SGPA, and changes neither', () => {
    const parsed = read('8.15');
    expect(parsed.sgpa).toBe('8.15');
    expect(parsed.warnings.join(' ')).toMatch(/8\.75.*8\.15/);
  });

  const graded = (...rows: string[][]) => {
    const { placed, lines } = page(
      [
        ['GRADE CARD'],
        ['Semester : 4'],
        ['Course Code', 'Course Title', 'Credits', 'Grade', 'Credits Earned'],
        ...rows,
      ],
      [20, 110, 330, 400, 470],
    );
    return parseGradeCard(lines, placed);
  };

  it('reads credits of 4.0 as four, and never as forty', () => {
    const parsed = graded(
      ['BQAS401', 'ALGORITHMS', '4.0', 'A+', '4.0'],
      ['BQAS402', 'OPERATING SYSTEMS', '40', 'A', '40'],
      ['SGPA : 9.00'],
    );
    expect(parsed.rows.map((row) => row.credits)).toEqual([4, null]);
    expect(parsed.rows[1]?.warning).toMatch(/credits/);
  });

  it('says a course is missing when its code could not be read', () => {
    const parsed = graded(
      ['BQAS401', 'ALGORITHMS', '4', 'A', '4'],
      ['8QAS402', 'OPERATING SYSTEMS', '3', 'A', '3'],
      ['Total Credits Earned : 7'],
      ['SGPA : 8.00'],
    );
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.warnings.join(' ')).toMatch(/One line looks like a course/);
    expect(parsed.warnings.join(' ')).toMatch(/come to 4 credits earned, but the card says 7/);
  });

  it('refuses to save two semesters as one', () => {
    const parsed = graded(
      ['BQAS401', 'ALGORITHMS', '4', 'A', '4'],
      ['Semester : 5'],
      ['BQAS501', 'OPERATING SYSTEMS', '3', 'A', '3'],
      ['SGPA : 8.00'],
    );
    expect(parsed).toMatchObject({ severalSemesters: true, semester: null });
  });

  const review = (sgpa: string) => {
    const { bundle } = createMemoryRepositories();
    renderWith(
      <GradeCardReview
        fileName="card.pdf"
        card={read(sgpa)}
        profileId={asStudentProfileId('p')}
        preview={null}
      />,
      { repositories: bundle },
    );
    return bundle;
  };
  const saveButton = () =>
    screen.getByRole<HTMLButtonElement>('button', { name: /save this grade card/i });

  it('waits for the student to compare a card that does not agree with itself', async () => {
    const bundle = review('8.15');
    expect(saveButton().disabled).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: /i compared the figures/i }));
    await userEvent.click(saveButton());
    expect(await screen.findByText('Grade card saved.')).toBeTruthy();
    expect(await bundle.gradeCards.list()).toMatchObject([{ sgpa: 8.15 }]);
  });

  it('does not call a card saved when it could not be stored', async () => {
    const bundle = review('8.75');
    vi.spyOn(bundle.gradeCards, 'upsert').mockRejectedValueOnce(new Error('full'));
    await userEvent.click(saveButton());
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('Already saved.')).toBeNull();
    expect(saveButton().disabled).toBe(false);
  });

  it('saves the SGPA and credits once confirmed, and nothing before', async () => {
    const { bundle } = createMemoryRepositories();
    renderWith(
      <GradeCardReview
        fileName="card.pdf"
        card={read('8.75')}
        profileId={asStudentProfileId('p')}
        preview={null}
      />,
      { repositories: bundle },
    );
    expect(await bundle.gradeCards.list()).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: /save this grade card/i }));
    expect(await screen.findByText('Grade card saved.')).toBeTruthy();
    expect(await bundle.gradeCards.list()).toMatchObject([
      { semester: 4, sgpa: 8.75, creditsRegistered: 8, creditsEarned: 8 },
    ]);
  });
});
