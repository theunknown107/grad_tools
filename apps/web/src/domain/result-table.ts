/**
 * The rows of a printed result table, read by COLUMN.
 *
 * Authority: docs/architecture/DOCUMENT_PROCESSING_ENGINE_DECISION.md
 *
 * A line of text says a row holds 34, 46 and 80; it does not say which is the
 * internal mark. Reading them in the usual order swapped internal and external,
 * without a warning, on any card that prints external first. Here every value
 * is named by the heading printed above it, so the order does not matter, and
 * the credits and letters of a grade card are read by the same rule.
 *
 * Course codes find the rows and headings find the columns. A page with no
 * headings gives no rows here, and `result-import.ts` reads its lines instead.
 * Nothing is corrected: a cell that is not what its column holds stays empty.
 */

import type { PositionedText } from './timetable/primitives.js';

/** Positioned text, with the recogniser's confidence when it came from a picture. */
export interface TableText extends PositionedText {
  readonly page: number;
  readonly confidence?: number;
}

export type Column =
  'internal' | 'external' | 'total' | 'status' | 'date' | 'credits' | 'earned' | 'grade';

export interface TableRow {
  readonly code: string;
  readonly title: string;
  readonly cells: Readonly<Partial<Record<Column, string>>>;
  readonly page: number;
  /** The semester named by the last heading above the row, 1 or more digits. */
  readonly semester: number | null;
  /** The least sure value on the row, 0-100. Null for text that was not recognised. */
  readonly confidence: number | null;
  /** The row's own words, left to right, to show the student. */
  readonly line: string;
}

export interface ResultTables {
  /** Rows with an internal, external and total column. */
  readonly marks: readonly TableRow[];
  /** Rows with a credits and a grade column. */
  readonly grades: readonly TableRow[];
}

const CODE = /^(1?B[A-Z]{2,6}\d{3}[A-Z]?|(?:10|15|17|18|21)[A-Z]{2,6}\d{2,3}[A-Z]?)(?![A-Z0-9])/;
const SEMESTER = /semester\s*[:-]?\s*(\d{1,2})(?!\d)/i;
/** Most specific first: "Credits Earned" is not "Credits". */
const HEADINGS: readonly (readonly [Column | 'title', RegExp])[] = [
  ['internal', /INTERNAL|\bCIE\b/],
  ['external', /EXTERNAL|\bSEE\b/],
  ['earned', /EARNED/],
  ['grade', /GRADE/],
  ['credits', /CREDITS?/],
  ['total', /TOTAL/],
  ['status', /RESULT/],
  ['date', /ANNOUNCED|UPDATED|\bDATE\b/],
  ['title', /NAME|TITLE/],
];
const HEADING = /INTERNAL|EXTERNAL|CREDITS?|GRADE|TOTAL|RESULT|TITLE|SUBJECT NAME/;
/** The heading of the title column, which sits just where the first title does. */
const TITLE_HEADING = /^(SUBJECT|COURSE)?\s*(NAME|TITLE)$/;
/** Printed above or below a table, and never a column heading or a title. */
const NOT_TABLE =
  /SEMESTER|UNIVERSITY|SEAT|STUDENT|PROVISIONAL|GRADE CARD|NOMENCLATURE|->|ELIGIBLE|SGPA|CGPA|TOTAL CREDITS/;

/** A phrase: words set at word spacing. `y` grows DOWN the page here. */
interface Phrase {
  text: string;
  x0: number;
  x1: number;
  y: number;
  h: number;
  confidence: number;
}

const middle = (p: { x0: number; x1: number }): number => (p.x0 + p.x1) / 2;
const shared = (a: Phrase, b: Phrase): number => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
const median = (values: readonly number[]): number =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

function phrasesOf(items: readonly TableText[]): Phrase[] {
  const words = items
    .filter((item) => item.text.trim() !== '')
    .map((item) => ({
      text: item.text.replace(/[|¦]+/g, ' ').trim(),
      x0: item.x,
      x1: item.x + item.width,
      y: -item.y,
      h: item.height,
      confidence: item.confidence ?? 100,
      recognised: item.confidence !== undefined,
    }))
    .filter((word) => word.text !== '')
    .sort((a, b) => a.x0 - b.x0);
  const phrases: Phrase[] = [];
  for (const word of words) {
    const code = CODE.exec(word.text);
    const last = [...phrases]
      .reverse()
      .find(
        (p) =>
          Math.abs(p.y - word.y) < 0.4 * Math.min(p.h, word.h) &&
          word.x0 - p.x1 < 0.55 * Math.min(p.h, word.h) &&
          word.x0 - p.x1 > -0.5 * word.h,
      );
    /* Two headings set close together, `Total` and `Result`, are still two. */
    const headings =
      /^(INTERNAL|EXTERNAL|TOTAL|MARKS)$/i.test(last?.text ?? '') &&
      /^(INTERNAL|EXTERNAL|TOTAL|RESULT|ANNOUNCED)$/i.test(word.text);
    /* A code starts a cell and ends one, however close its title is set. */
    if (
      last === undefined ||
      headings ||
      code !== null ||
      CODE.exec(last.text)?.[0] === last.text
    ) {
      if (code !== null && code[0].length < word.text.length) {
        const cut = word.x0 + ((word.x1 - word.x0) * code[0].length) / word.text.length;
        phrases.push({ ...word, text: code[0], x1: cut });
        phrases.push({ ...word, text: word.text.slice(code[0].length).trim(), x0: cut });
      } else phrases.push({ ...word });
      continue;
    }
    /* A PDF often sets one word as runs with no gap between; recognised words are whole. */
    last.text += (!word.recognised && word.x0 - last.x1 < 0.12 * word.h ? '' : ' ') + word.text;
    last.x1 = Math.max(last.x1, word.x1);
    last.h = Math.max(last.h, word.h);
    last.confidence = Math.min(last.confidence, word.confidence);
  }
  return phrases;
}

type Columns = Map<Column | 'title', Phrase>;

/** The columns named above `top`. Empty when no headings are printed there. */
function columnsAbove(phrases: readonly Phrase[], top: number, height: number): Columns {
  const band = phrases.filter(
    (p) =>
      p.y > top - 7 * height &&
      p.y < top - 0.6 * height &&
      !NOT_TABLE.test(p.text.toUpperCase()) &&
      CODE.exec(p.text) === null,
  );
  const lowest = Math.max(
    ...band.filter((p) => HEADING.test(p.text.toUpperCase())).map((p) => p.y),
  );
  /* A heading wrapped over two or three lines is one heading. */
  const stacks: Phrase[] = [];
  for (const p of band
    .filter((p) => p.y > lowest - 3.2 * height && p.y < lowest + 2.2 * height)
    .sort((a, b) => a.y - b.y)) {
    const home = stacks.find((s) => shared(s, p) > 0.3 * Math.min(s.x1 - s.x0, p.x1 - p.x0));
    if (home === undefined) stacks.push({ ...p });
    else {
      home.text += ` ${p.text}`;
      home.x0 = Math.min(home.x0, p.x0);
      home.x1 = Math.max(home.x1, p.x1);
    }
  }
  const columns: Columns = new Map();
  for (const stack of stacks.sort((a, b) => a.x0 - b.x0)) {
    const named = (text: string) => HEADINGS.find(([, pattern]) => pattern.test(text))?.[0];
    const text = stack.text.toUpperCase();
    /* A heading wider than its column breaks mid-word: `Resul` over `t`. */
    const name = named(text) ?? named(text.replace(/\s+/g, ''));
    if (name !== undefined && !columns.has(name)) columns.set(name, stack);
  }
  return columns;
}

const has = (columns: Columns, ...names: Column[]): boolean =>
  names.every((name) => columns.has(name));

/** What a cell may hold, by column. Anything else is not that cell's value. */
function valueOf(column: Column, text: string): string | null {
  if (column === 'date') return text;
  const tight = text.replace(/[\s.,|]/g, '');
  if (column === 'status') return /^[A-Za-z]{1,2}$/.test(tight) ? tight : null;
  /* Between a letter O and a digit 0 the column decides; the shapes are the same. */
  if (column === 'grade') {
    const letter = tight.replace(/^0$/, 'O').toUpperCase();
    return /^[A-Z]{1,2}\+?$/.test(letter) ? letter : null;
  }
  const asDigits = (value: string): string => value.replace(/[Oo]/g, '0').replace(/[lI]/g, '1');
  /*
   * `4.0` IS FOUR, NEVER FORTY. Dropping the point scales every course alike,
   * which the SGPA check cannot see. No course carries more than 20 credits, so
   * a larger number is a point that was not recognised.
   */
  if (column === 'credits' || column === 'earned') {
    const whole = /^(\d{1,2})(?:[.,]0*)?$/.exec(asDigits(text.replace(/[\s|]/g, '')))?.[1];
    return whole !== undefined && Number(whole) <= 20 ? whole : null;
  }
  const digits = asDigits(tight);
  return /^\d{1,3}$/.test(digits) ? digits : null;
}

/** One run of rows under one set of headings. */
function readRows(
  phrases: readonly Phrase[],
  anchors: readonly Phrase[],
  height: number,
  columns: Columns,
): Omit<TableRow, 'page' | 'semester'>[] {
  const [first, last] = [anchors[0], anchors.at(-1)];
  if (first === undefined || last === undefined) return [];
  const cells = anchors.map(() => new Map<Column, Phrase[]>());
  const titles = anchors.map((): Phrase[] => []);
  const codesEnd = Math.max(...anchors.map((a) => a.x1));
  const values = [...columns].filter(
    (entry): entry is [Column, Phrase] => entry[0] !== 'title' && middle(entry[1]) > codesEnd,
  );
  const valuesStart = Math.min(...values.map(([, heading]) => heading.x0));
  const nearest = (y: number): number =>
    anchors.reduce(
      (best, a, i) => (Math.abs(a.y - y) < Math.abs((anchors[best] as Phrase).y - y) ? i : best),
      0,
    );

  const loose: Phrase[] = [];
  for (const p of phrases) {
    if (anchors.includes(p) || p.y < first.y - 4 * height || p.y > last.y + 4 * height) continue;
    const upper = p.text.toUpperCase();
    if (NOT_TABLE.test(upper) || TITLE_HEADING.test(upper)) continue;
    const row = nearest(p.y);
    const near = Math.abs((anchors[row] as Phrase).y - p.y) < 1.2 * height;
    const under = values.reduce<readonly [Column, Phrase] | undefined>(
      (best, entry) =>
        best === undefined || shared(entry[1], p) > shared(best[1], p) ? entry : best,
      undefined,
    );
    if (under !== undefined && middle(p) > valuesStart - height) {
      const home =
        shared(under[1], p) > 0
          ? under
          : values.reduce((best, entry) =>
              Math.abs(middle(entry[1]) - middle(p)) < Math.abs(middle(best[1]) - middle(p))
                ? entry
                : best,
            );
      if (near) {
        const cell = cells[row]?.get(home[0]) ?? [];
        cells[row]?.set(home[0], [...cell, p]);
      }
    } else if (middle(p) > codesEnd - height && middle(p) < valuesStart) loose.push(p);
  }

  /*
   * A title wrapped over lines is set solid; a wider gap starts the next one.
   * Where even different rows are set solid, each line goes to its own row.
   */
  const groups: Phrase[][] = [];
  for (const p of loose.sort((a, b) => a.y - b.y || a.x0 - b.x0)) {
    const group = groups.at(-1);
    const reach = group === undefined ? -Infinity : Math.max(...group.map((g) => g.y));
    if (group !== undefined && p.y - reach < 1.45 * height) group.push(p);
    else groups.push([p]);
  }
  for (const group of groups) {
    const [top, bottom] = [
      Math.min(...group.map((g) => g.y)) - 0.8 * height,
      Math.max(...group.map((g) => g.y)) + 0.8 * height,
    ];
    const beside = anchors.flatMap((a, i) => (a.y > top && a.y < bottom ? [i] : []));
    if (beside.length > 1) {
      for (const p of group) titles[nearest(p.y)]?.push(p);
      continue;
    }
    const centre = (top + bottom) / 2;
    const row = beside[0] ?? nearest(centre);
    if (Math.abs((anchors[row] as Phrase).y - centre) < 2.2 * height) titles[row]?.push(...group);
  }

  return anchors.map((anchor, i) => {
    const row = cells[i] as Map<Column, Phrase[]>;
    const read: Partial<Record<Column, string>> = {};
    let confidence = anchor.confidence;
    for (const [column, near] of row) {
      /* What stands under the heading, before anything that only stands closest to it. */
      const under = near.filter((p) => shared(columns.get(column) as Phrase, p) > 0);
      let found = under.length > 0 ? under : near;
      /*
       * A WATERMARK CROSSING A ROW leaves letters just off its line, and joined
       * to a value they change it: `37` and an `O` read as 370. Where one word
       * of a cell stands clearly closer to the row than another, or is far
       * taller, it is the value. Marks and result only, which the row's arithmetic still checks.
       */
      if (['internal', 'external', 'total', 'status'].includes(column)) {
        const off = (p: Phrase) => Math.abs(p.y - anchor.y);
        const best = Math.min(...found.map(off));
        const tallest = Math.max(...found.map((p) => p.h));
        found = found.filter((p) => off(p) - best <= 0.4 * height && p.h >= 0.6 * tallest);
      }
      const text = [...found]
        .sort((a, b) => a.x0 - b.x0)
        .map((p) => p.text)
        .join(' ');
      const value = valueOf(column, text);
      if (value === null) continue;
      read[column] = value;
      if (column !== 'date') confidence = Math.min(confidence, ...found.map((p) => p.confidence));
    }
    const title = (titles[i] as Phrase[])
      .sort((a, b) => (Math.abs(a.y - b.y) < 0.4 * height ? a.x0 - b.x0 : a.y - b.y))
      .map((p) => p.text)
      .join(' ');
    const line = [
      anchor.text,
      title,
      ...[...row.values()]
        .flat()
        .sort((a, b) => a.x0 - b.x0)
        .map((p) => p.text),
    ];
    return {
      code: anchor.text,
      title: title
        .replace(/[[\]"~]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
      cells: read,
      confidence,
      line: line.filter((part) => part !== '').join(' '),
    };
  });
}

/** Every result table in a document, page by page, top to bottom. */
export function readResultTables(placed: readonly TableText[]): ResultTables {
  const marks: TableRow[] = [];
  const grades: TableRow[] = [];
  const recognised = placed.some((item) => item.confidence !== undefined);
  let semester: number | null = null;
  let carried: Columns = new Map();
  for (const page of [...new Set(placed.map((item) => item.page))].sort((a, b) => a - b)) {
    const phrases = phrasesOf(placed.filter((item) => item.page === page));
    const codes = phrases.filter((p) => CODE.exec(p.text)?.[0] === p.text);
    const height = median(codes.map((p) => p.h));
    const left = median(codes.map((p) => p.x0));
    const anchors = codes
      .filter((p) => Math.abs(p.x0 - left) < 6 * height)
      .sort((a, b) => a.y - b.y);
    /* `Semester` and `: 4` may be set apart, so the whole line is looked at. */
    const headings = phrases
      .filter((p) => /semester/i.test(p.text))
      .flatMap((p) => {
        const line = phrases
          .filter((q) => Math.abs(q.y - p.y) < 0.5 * p.h && q.x0 >= p.x0)
          .sort((a, b) => a.x0 - b.x0)
          .map((q) => q.text)
          .join(' ');
        const number = SEMESTER.exec(line)?.[1];
        return number === undefined ? [] : [{ y: p.y, semester: Number(number) }];
      })
      .sort((a, b) => a.y - b.y);

    const runs: Phrase[][] = [];
    for (const anchor of anchors) {
      const run = runs.at(-1);
      const above = run?.at(-1)?.y ?? -Infinity;
      const between = phrases.filter(
        (p) =>
          p.y > above + height &&
          p.y < anchor.y - height &&
          HEADING.test(p.text.toUpperCase()) &&
          !NOT_TABLE.test(p.text.toUpperCase()),
      );
      /* A new semester starts a new table, whether or not its headings are printed again. */
      const nextSemester = headings.some((h) => h.y > above && h.y < anchor.y);
      if (run === undefined || nextSemester || between.length >= 2) runs.push([anchor]);
      else run.push(anchor);
    }
    for (const run of runs) {
      const top = (run[0] as Phrase).y;
      const own = columnsAbove(phrases, top, height);
      const usable = (c: Columns): boolean =>
        has(c, 'internal', 'external', 'total') || has(c, 'credits', 'grade');
      /* A table that runs on to the next page may not repeat its headings. */
      const columns = usable(own) ? own : carried;
      semester = headings.filter((h) => h.y < top).at(-1)?.semester ?? semester;
      if (!usable(columns)) continue;
      carried = columns;
      const into = has(columns, 'internal', 'external', 'total') ? marks : grades;
      for (const row of readRows(phrases, run, height, columns))
        into.push({ ...row, page, semester, confidence: recognised ? row.confidence : null });
    }
  }
  return { marks, grades };
}
