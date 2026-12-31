/**
 * Reading a picture of a timetable: a recogniser returns a box per WORD, not per
 * cell, so columns have to be found from the space between them. SYNTHETIC ONLY.
 */
import { describe, expect, it } from 'vitest';
import {
  parseTimetable,
  readDictionary,
  readSlot,
  type PlacedLike,
} from '../src/domain/timetable-import.js';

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

  it('starts in the earlier hour when two printed lines are both centred on the line', () => {
    // A two-hour lab: the subject and its room, each centred on the merged cell.
    const parsed = read(
      day('MONDAY', at('ABL-B2', 384, 660, 56, 10), at('TAPI', 396, 640, 32, 10)),
      day('TUESDAY', at('MAT', 145, 600, 30, 10)),
    );
    expect(parsed.classes[0]).toMatchObject({ start: '15:10', end: '17:00', room: 'TAPI' });
    expect(flagged(parsed)).toEqual([]);
  });

  it('does not move two lines that stand right of the line', () => {
    const parsed = read(
      day('MONDAY', at('ABL-B2', 408, 660, 56, 10), at('TAPI', 420, 640, 32, 10)),
      day('TUESDAY', at('MAT', 145, 600, 30, 10)),
    );
    expect(parsed.classes[0]).toMatchObject({ start: '16:05', end: '17:00' });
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

/*
 * Times stacked as "start / to / end", with a narrow break column whose BREAK is
 * set one letter a line. The end of the break column is the part that varies.
 */
const stacked = (breakEnd: PlacedLike[]): PlacedLike[] => {
  const column = (start: string, end: string | null, x: number, width: number) => [
    at(start, x, 700, width - 4, 10),
    at('to', x + 10, 692, 12, 10),
    ...(end === null ? [] : [at(end, x, 685, width - 4, 10)]),
  ];
  return [
    ...column('10:00', '10:55', 120, 84),
    ...column('10:55', '11:50', 220, 84),
    ...column('11:50', null, 320, 40),
    ...breakEnd,
    ...column('12:10', '13:05', 420, 84),
  ];
};
/** "12:10" as a recogniser may report it: two boxes. */
const SPLIT_END = [at('12:', 320, 685, 18, 10), at('10', 339, 685, 14, 10)];
const BREAK_DOWN = ['B', 'R', 'E', 'A', 'K'].map((letter, i) =>
  at(letter, 336, 660 - i * 10, 8, 10),
);
const TWO_DAYS = [
  day('MONDAY', at('MAT', 145, 660, 30, 10), at('PHY', 245, 660, 30, 10)),
  day('TUESDAY', at('ETC', 145, 620, 30, 10), at('BIO', 245, 620, 30, 10)),
].flat();
const starts = (parsed: ReturnType<typeof read>, start: string) =>
  parsed.classes.filter((c) => c.start === start).map((c) => `${c.day} ${c.initials}`);

describe('a time column whose heading is read badly', () => {
  it('reads a time split into two words', () => {
    expect(readSlot('11:50 to 12: 10')).toEqual({ start: '11:50', end: '12:10' });
    const parsed = parseTimetable([...stacked(SPLIT_END), ...TWO_DAYS, ...BREAK_DOWN]);
    expect(parsed.slots.filter((s) => s.isBreak).map((s) => s.start)).toEqual(['11:50']);
    expect(starts(parsed, '10:55')).toEqual(['Mon PHY', 'Tue BIO']);
  });

  it('keeps the classes beside a break column it could not read, and says so', () => {
    const parsed = parseTimetable([
      ...stacked([at('1z.1O', 320, 685, 36, 10)]),
      ...TWO_DAYS,
      ...BREAK_DOWN,
    ]);
    expect(starts(parsed, '10:55')).toEqual(['Mon PHY', 'Tue BIO']);
    expect(parsed.warnings.join(' ')).toMatch(/BREAK.*10:55/);
    expect(parsed.warnings.join(' ')).toContain('heading could not be read');
  });
});

describe('text in the grid that does not become a class', () => {
  it('names a cell left out because its column is a break', () => {
    const parsed = parseTimetable([
      ...stacked([at('12:10', 320, 685, 36, 10)]),
      ...day('MONDAY', at('MAT', 145, 660, 30, 10), at('LUNCH', 322, 660, 34, 10)),
      ...day('TUESDAY', at('ETC', 145, 620, 30, 10), at('SEM', 325, 620, 30, 10)),
    ]);
    expect(parsed.classes.map((c) => c.initials)).toEqual(['MAT', 'ETC']);
    expect(parsed.warnings.join(' ')).toContain('Tue 11:50 "SEM"');
  });

  it('warns about a lone letter in an otherwise empty hour', () => {
    const parsed = read(
      day('MONDAY', at('MAT', 145, 660, 30, 10), at('C', 250, 660, 8, 10)),
      day('TUESDAY', at('ETC', 145, 620, 30, 10)),
    );
    expect(parsed.classes).toHaveLength(2);
    expect(parsed.warnings.join(' ')).toContain('Mon 10:55 "C"');
  });
});

const SUBJECTS = [
  [at('BQAS586', 80, 400, 70, 10), ...words('Mini project', 180, 400)],
  [at('BQAS501', 80, 380, 70, 10), ...words('Computer Networks', 180, 380)],
].flat();

describe('one block read as two across the line between two hours', () => {
  const hours = (parsed: ReturnType<typeof read>) =>
    parsed.classes.map((c) => [c.initials, c.subjectCode, c.start, c.end]);

  it('joins the halves when together they are a title in the subject list', () => {
    const parsed = read(
      day('MONDAY', at('--Mini', 370, 660, 36, 10), at('project..', 412, 660, 56, 10)),
      day('TUESDAY', at('MAT', 145, 620, 30, 10)),
      SUBJECTS,
    );
    expect(hours(parsed)[0]).toEqual(['Mini project', 'BQAS586', '15:10', '17:00']);
    expect(parsed.classes).toHaveLength(2);
  });

  it('joins the halves held together by an ampersand', () => {
    const parsed = read(
      day(
        'MONDAY',
        at('Placement', 340, 660, 66, 10),
        at('&', 412, 660, 8, 10),
        at('Training', 426, 660, 60, 10),
      ),
      day('TUESDAY', at('MAT', 145, 620, 30, 10)),
    );
    expect(hours(parsed)[0]).toEqual(['Placement & Training', null, '15:10', '17:00']);
    expect(parsed.classes).toHaveLength(2);
  });
});

describe('one batch alone in an hour, with its room named by a word', () => {
  const labs = [
    [at('BQASL502', 80, 400, 70, 10), ...words('Computer Networks Lab', 180, 400)],
    [at('BQAS501', 80, 380, 70, 10), ...words('Computer Networks', 180, 380)],
  ].flat();
  const parsed = () =>
    read(
      /* The room on the next line, as a PDF gives it, and beside it, as a picture can. */
      day('MONDAY', at('CNL-B1', 345, 660, 36, 10), at('TAPI', 350, 649, 24, 10)),
      day('TUESDAY', at('CNL-B2', 325, 600, 36, 10), at('TAPI', 367, 600, 24, 10)),
      labs,
    );

  it('is a lab batch of the subject, and the word after it is its room', () => {
    const result = parsed();
    expect(result.classes.map((c) => [c.day, c.initials, c.batch, c.subjectCode, c.room])).toEqual([
      ['Mon', 'CNL', 'B1', 'BQASL502', 'TAPI'],
      ['Tue', 'CNL', 'B2', 'BQASL502', 'TAPI'],
    ]);
    expect(result.batches).toEqual(['B1', 'B2']);
  });

  it('does not take a numbered room for a batch', () => {
    const one = read(day('MONDAY', at('LAB1', 345, 660, 36, 10)));
    expect(one.batches).toEqual([]);
  });
});

describe('a word that barely crosses into the break column', () => {
  it('does not carry the class through the break', () => {
    const parsed = parseTimetable([
      ...stacked([at('12:10', 320, 685, 36, 10)]),
      ...day('MONDAY', at('ACT', 260, 660, 51.5, 10), at('PHY', 145, 660, 30, 10)),
      ...day('TUESDAY', at('ETC', 145, 620, 30, 10), at('BIO', 245, 620, 30, 10)),
      ...BREAK_DOWN,
    ]);
    expect(parsed.classes.find((c) => c.initials === 'ACT')).toMatchObject({
      start: '10:55',
      end: '11:50',
    });
  });
});

describe('a subject code that turns up inside a title', () => {
  const EXPECTED = [
    ['BQAS501', 'Research Methodology and IPR'],
    ['BQAS508', 'Environmental Studies and E-waste Management'],
  ];
  const SECOND = 'Environmental Studies and E-waste Management';
  const read2 = (table: readonly PlacedLike[][]) =>
    readDictionary(
      table.map((runs) => runs.map((run) => run.text).join(' ')),
      table.map((runs) => ({ y: runs[0]!.y, runs })),
    ).map((entry) => [entry.subjectCode, entry.title]);
  const first = [at('BQAS501', 80, 400, 70), ...words('Research Methodology and IPR', 180, 400)];

  it('starts a new row when it is glued to the next title on the line below', () => {
    const second = words(`BQAS508${SECOND}`, 80, 380);
    expect(read2([first, second])).toEqual(EXPECTED);
  });

  it('starts a new row when two printed rows were read as one line', () => {
    const second = words(`BQAS508${SECOND}`, 460, 400);
    expect(read2([[...first, ...second]])).toEqual(EXPECTED);
  });

  it('leaves alternative codes of one subject, joined by slashes, in one row', () => {
    const row = [at('BQAS559/BPEQ559', 80, 400, 150), ...words('Yoga Practice', 280, 400)];
    expect(read2([row]).map(([code]) => code)).toEqual(['BQAS559']);
  });
});
