/** Result tables, read by column. SYNTHETIC CONTENT ONLY. */
import { describe, expect, it } from 'vitest';
import { readResultTables } from '../src/domain/result-table.js';

/* `y` grows up the page, as the text readers report it. */
const at = (text: string, x: number, y: number, width: number) => ({
  text,
  x,
  y,
  width,
  height: 12,
  page: 1,
  confidence: 90,
});

const row = (code: string, y: number, marks: readonly [string, string, string, string]) => [
  at(code, 40, y, 60),
  at('DATABASE MANAGEMENT', 150, y, 150),
  at(marks[0], 430, y, 16),
  at(marks[1], 510, y, 16),
  at(marks[2], 585, y, 16),
  at(marks[3], 672, y, 9),
];

describe('a column heading broken mid-word over two lines', () => {
  it('is still that column, and its values do not spill into the next', () => {
    const { marks } = readResultTables([
      at('Subject Code', 40, 700, 90),
      at('Subject Name', 150, 700, 90),
      at('Internal Marks', 400, 700, 90),
      at('External Marks', 500, 700, 70),
      at('Total', 580, 700, 34),
      at('Resul', 660, 700, 36),
      at('t', 674, 686, 6),
      ...row('BQAS401', 650, ['46', '34', '80', 'P']),
      ...row('BQAS402', 620, ['40', '18', '58', 'P']),
    ]);
    expect(marks.map((r) => [r.code, r.cells.total, r.cells.status])).toEqual([
      ['BQAS401', '80', 'P'],
      ['BQAS402', '58', 'P'],
    ]);
  });
});
