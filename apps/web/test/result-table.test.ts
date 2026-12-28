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

describe('watermark letters printed just below a row', () => {
  const headings = [
    at('Subject Code', 40, 700, 90),
    at('Subject Name', 150, 700, 90),
    at('Internal Marks', 400, 700, 90),
    at('External Marks', 500, 700, 70),
    at('Total', 580, 700, 34),
    at('Result', 660, 700, 40),
  ];
  const cells = (extra: ReturnType<typeof at>[]) =>
    readResultTables([...headings, ...row('BQAS401', 650, ['37', '41', '78', 'P']), ...extra])
      .marks[0]!.cells;

  it('do not join the values that stand on the row', () => {
    /* An "O" after the internal mark, an "E" before the letter, a word before the external. */
    expect(
      cells([
        at('O', 450, 642, 9),
        at('VTU', 494, 641, 14),
        /* A speck: on the line, half the height of the text beside it. */
        { ...at('1', 530, 649, 3), height: 5 },
        at('E', 660, 639, 9),
      ]),
    ).toMatchObject({ internal: '37', external: '41', total: '78', status: 'P' });
  });

  it('keep a value that is alone in its cell, however low it stands', () => {
    const { marks } = readResultTables([
      ...headings,
      ...row('BQAS401', 650, ['37', '41', '78', 'P']).filter((item) => item.x !== 510),
      at('41', 510, 642, 16),
    ]);
    expect(marks[0]!.cells.external).toBe('41');
  });
});
