/**
 * Reading a picture of a timetable: a recogniser returns a box per WORD, not per
 * cell, so columns have to be found from the space between them. SYNTHETIC ONLY.
 */
import { describe, expect, it } from 'vitest';
import { parseTimetable, readDictionary, type PlacedLike } from '../src/domain/timetable-import.js';

const at = (text: string, x: number, y: number, width: number, height = 20): PlacedLike => ({
  text,
  x,
  y,
  width,
  height,
  page: 1,
});

/** Words set at word spacing from `x`, one box each, as a recogniser reports them. */
const words = (line: string, x: number, y: number): PlacedLike[] => {
  let left = x;
  return line.split(' ').map((word) => {
    const box = at(word, left, y, word.length * 9);
    left += box.width + 6;
    return box;
  });
};

const titles = (table: readonly PlacedLike[][]) =>
  readDictionary(
    table.map((runs) => runs.map((run) => run.text).join(' ')),
    table.map((runs) => ({ y: runs[0]!.y, runs })),
  ).map((entry) => entry.title);

const TITLES = ['Fundamentals of Management', 'Computer Networks', 'Theory of Computation'];
const CODES = ['BQAS501', 'BQAS502', 'BQAS503'];
const TEACHERS = ['Prof. A Sample', 'New Faculty', 'Dr. C Sample'];
const row = (i: number) => 600 - i * 40;

describe('the title column of a subject table read word by word', () => {
  it('keeps the whole title when code, title and faculty are separate boxes', () => {
    const table = CODES.map((code, i) => [
      at(code, 80, row(i), 70),
      ...words(TITLES[i]!, 180, row(i)),
      ...words(TEACHERS[i]!, 480, row(i)),
      at('2+2+2', 700, row(i), 50),
    ]);
    expect(titles(table)).toEqual(TITLES);
  });

  it('keeps the whole title when there is no faculty column', () => {
    const table = CODES.map((code, i) => [
      at(code, 80, row(i), 70),
      ...words(TITLES[i]!, 180, row(i)),
    ]);
    expect(titles(table)).toEqual(TITLES);
    const hours = table.map((runs, i) => [...runs, at('2+2+2', 700, row(i), 50)]);
    expect(titles(hours)).toEqual(TITLES);
  });

  it('keeps the whole title when code and title are one box', () => {
    const table = CODES.map((code, i) => [
      at(`${code} ${TITLES[i]!}`, 80, row(i), 320),
      ...words(TEACHERS[i]!, 480, row(i)),
    ]);
    expect(titles(table)).toEqual(TITLES);
  });

  it('ends the table at a heading or a date printed close under it', () => {
    const table = CODES.map((code, i) => [
      at(code, 80, row(i), 70),
      ...words(TITLES[i]!, 180, row(i)),
      ...words(TEACHERS[i]!, 480, row(i)),
    ]);
    table.push(words('With effective from: 12.09.2026', 200, row(3)));
    table.push(words('V (B) - Timetable for the Academic year 2026 -27', 110, row(4)));
    expect(titles(table)).toEqual(TITLES);
  });

  it('follows the columns of a sheet photographed at a slant', () => {
    const table = CODES.map((code, i) => [
      at(code, 80 + i * 40, row(i), 70),
      ...words(TITLES[i]!, 180 + i * 40, row(i)),
      ...words(TEACHERS[i]!, 480 + i * 40, row(i)),
    ]);
    expect(titles(table)).toEqual(TITLES);
  });
});

/* Hours 10:00, 10:55, 15:10 and 16:05; the line between the last two is x = 410. */
const HEADER = ['10:00-10:55', '10:55-11:50', '15:10-16:05', '16:05-17:00'].map((time, i) =>
  at(time, 120 + i * 100, 700, 80, 10),
);
const day = (name: string, ...cells: PlacedLike[]): PlacedLike[] => [
  at(name, 30, cells[0]!.y, 70, 10),
  ...cells,
];
const read = (...days: PlacedLike[][]) => parseTimetable([...HEADER, ...days.flat()]);
const flagged = (parsed: ReturnType<typeof read>) =>
  parsed.classes.filter((c) => c.hoursCheck !== undefined).map((c) => `${c.day} ${c.start}`);

describe('a block printed across the line between two hours', () => {
  it('flags a cell centred on the line, and changes none of its values', () => {
    const parsed = read(day('MONDAY', at('ABL-B1 LH-302', 382, 660, 60, 10)));
    expect(parsed.classes.map((c) => [c.start, c.end])).toEqual([['16:05', '17:00']]);
    expect(flagged(parsed)).toEqual(['Mon 16:05']);
    expect(parsed.warnings.join(' ')).toContain('Mon 16:05');
  });

  it('flags both halves of words set a space apart across the line', () => {
    const parsed = read(
      day('MONDAY', at('Mini', 370, 660, 36, 10), at('project', 412, 660, 56, 10)),
    );
    expect(parsed.classes.map((c) => [c.start, c.end])).toEqual([
      ['15:10', '16:05'],
      ['16:05', '17:00'],
    ]);
    expect(flagged(parsed)).toEqual(['Mon 15:10', 'Mon 16:05']);
  });

  it('flags nothing when each cell stands inside its own hour', () => {
    const parsed = read(
      day('MONDAY', at('MAT', 145, 660, 30, 10), at('PHY', 245, 660, 30, 10)),
      day('TUESDAY', at('POP', 345, 620, 30, 10), at('ETC', 445, 620, 30, 10)),
    );
    expect(parsed.classes).toHaveLength(4);
    expect(flagged(parsed)).toEqual([]);
  });
});
