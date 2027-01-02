/**
 * Turning positioned PDF text back into the rows a person sees.
 *
 * Authority: docs/specs/17 §17.20 · M10A.6 §6, §8, §46
 *
 * ---------------------------------------------------------------------------
 * WHY READING ORDER IS NOT ROW ORDER
 * ---------------------------------------------------------------------------
 *
 * A PDF has no rows. It has glyphs at coordinates, emitted in whatever order
 * the producer chose — which for a table is frequently column by column, or
 * header-then-body, or interleaved. `items.map(i => i.str).join(' ')` therefore
 * produces text that reads correctly to nobody and parses correctly to nothing.
 *
 * So the row is REBUILT from geometry: items sharing a baseline are one row,
 * ordered left to right by their x. That is deterministic, it does not depend
 * on the producer, and it is the only step that makes the rest of the import
 * pipeline able to work on lines.
 *
 * ---------------------------------------------------------------------------
 * THE TWO HEURISTICS, BOTH DELIBERATE
 * ---------------------------------------------------------------------------
 *
 * **Which items share a row.** Baselines of one printed row are not bit-equal —
 * a superscript, a different font size, or a rounding in the transform moves
 * them by a fraction of a point. So items within a tolerance of each other are
 * one row. The tolerance is derived from the items' own height rather than
 * fixed, because a 6pt footnote and a 20pt heading need different answers.
 *
 * **Whether two items need a space between them.** pdf.js routinely splits one
 * word into several items with no gap at all — kerning pairs, a change of font,
 * a ligature. Joining those with a space turns MATHEMATICS into MATHE MATICS
 * and destroys the subject title. So a space is inserted only where there is a
 * real horizontal gap, measured against the text size rather than in absolute
 * points.
 *
 * Neither heuristic guesses at MEANING. They reconstruct what was printed; the
 * parser decides what it says.
 */

import type { ImportLine } from './result-import.js';
import type { PositionedText } from './timetable/primitives.js';

/** One positioned run of text: moved verbatim to `timetable/primitives.ts` (Rust migration unit boundary). */
export type { PositionedText } from './timetable/primitives.js';

/**
 * How far apart two baselines may be and still be one row, as a fraction of
 * text height. Half a line is comfortably inside the gap to the next row and
 * comfortably outside the jitter within one.
 */
const ROW_TOLERANCE = 0.5;

/**
 * How wide a gap must be before it means a space, as a fraction of text height.
 * Below this the items are parts of one word that the producer happened to
 * split.
 */
const SPACE_THRESHOLD = 0.18;

/**
 * How close two runs' left edges must be to be the same COLUMN, as a fraction
 * of text height. A column's entries are set flush, so this is jitter-sized
 * rather than layout-sized; it must stay well under the gap between adjacent
 * columns of a dense table.
 */
const COLUMN_TOLERANCE = 0.5;

function medianHeight(items: readonly PositionedText[]): number {
  const heights = items
    .map((item) => item.height)
    .filter((height) => height > 0)
    .sort((a, b) => a - b);
  return heights.length === 0 ? 10 : (heights[Math.floor(heights.length / 2)] as number);
}

/**
 * Positioned text as printed lines, top to bottom.
 *
 * Empty items are dropped before clustering: a PDF is full of zero-width
 * positioning runs, and letting them vote on row membership widens rows for no
 * reason.
 */
export function itemsToLines(items: readonly PositionedText[], page = 1): ImportLine[] {
  const usable = items.filter((item) => item.text.trim() !== '');
  if (usable.length === 0) return [];

  const tolerance = medianHeight(usable) * ROW_TOLERANCE;

  /*
   * Sorted by descending y so rows come out top-to-bottom, which is the order a
   * person reads and the order the parser's "Semester : N" line needs to
   * precede its rows in.
   */
  const sorted = [...usable].sort((a, b) => b.y - a.y || a.x - b.x);

  const rows: PositionedText[][] = [];
  for (const item of sorted) {
    const current = rows[rows.length - 1];
    /*
     * Compared against the row's FIRST item rather than a running mean: a mean
     * drifts as a row accumulates items, so a long row can slowly swallow the
     * row beneath it.
     */
    const anchor = current?.[0];
    if (current !== undefined && anchor !== undefined && Math.abs(anchor.y - item.y) <= tolerance) {
      current.push(item);
    } else {
      rows.push([item]);
    }
  }

  /*
   * A PRINTED LINE IS NOT A ROW OF THE TABLE.
   *
   * A cell too long for its column wraps, and the wrapped remainder is printed
   * on its own line with every other column of that row left blank:
   *
   *     BPOPS103  PRINCIPLES OF        39  27  66  P  2025-03-13
   *               PROGRAMMING USING
   *               C
   *
   * Read as three lines, the second and third are not subject rows — they have
   * no code and no marks — so they were dropped, and the subject was imported
   * as "PRINCIPLES OF". Six of the real Semester 1–4 cards' titles are cut this
   * way, and nothing on screen said a word was missing.
   *
   * A line is a continuation when it starts in a column the line above uses but
   * NOT in that line's first one, and every run it has stands in one of those
   * columns. That is the shape of a wrap and not the shape of a new row, a
   * heading or a legend: each of those either starts the table's first column
   * or stands somewhere the row above has nothing.
   */
  /*
   * The LEFTMOST item, not the first. Rows are ordered by height, so `row[0]`
   * is whichever word sits highest — on a PDF baseline that is also the
   * leftmost, but OCR reports ink, and in a recognised header `Code` (no
   * ascenders past its cap height) sat above `Subject`. The header's "first
   * column" became its second, the course row beneath it — whose every cell
   * stands under a header column — read as a wrapped continuation, and the
   * card's first course was glued onto the header and lost.
   */
  const leftmost = (items: readonly PositionedText[]): PositionedText | undefined =>
    items.reduce<PositionedText | undefined>(
      (best, item) => (best === undefined || item.x < best.x ? item : best),
      undefined,
    );
  const continues = (line: readonly PositionedText[], above: readonly PositionedText[]) => {
    const head = leftmost(line);
    const first = leftmost(above);
    if (head === undefined || first === undefined) return false;
    const slack = medianHeight(above) * COLUMN_TOLERANCE;
    // Starts in the row's first column → that is the next row, not a wrap.
    if (Math.abs(head.x - first.x) <= slack) return false;
    // Its first word stands UNDER one of the row's columns. A real wrap begins
    // in a column; a legend or note sits in the gutter between them.
    if (!above.some((column) => Math.abs(head.x - column.x) <= slack)) return false;
    /*
     * Every word then stays within the row's own horizontal extent. The old
     * rule required each word to line up with a column — true for a PDF, whose
     * wrapped cell is ONE positioned run, but false for OCR, which reports one
     * box per WORD. A real "ALGORITHMS LAB" wrapping under the title put LAB
     * between two columns, failed the per-word alignment, and the title lost its
     * last word on every multi-word wrap. Staying within the span still rejects
     * a line that spills past the row (a different structure), while a new row
     * and a legend are already excluded above.
     */
    const spanMin = Math.min(...above.map((column) => column.x));
    const spanMax = Math.max(...above.map((column) => column.x + column.width));
    return line.every((run) => run.x >= spanMin - slack && run.x + run.width <= spanMax + slack);
  };

  const byX = (a: PositionedText, b: PositionedText): number => a.x - b.x;
  const yOf = (line: readonly PositionedText[] | undefined): number => line?.[0]?.y ?? 0;

  /*
   * A CELL CENTRED AGAINST ITS ROW PRINTS HALF ITS TITLE ABOVE THE MARKS.
   *
   *               ANALYSIS & DESIGN OF
   *     BQS401                           46  34  80  P
   *               ALGORITHMS
   *
   * An HTML table cell is centred unless told otherwise. Read as "a wrap
   * belongs to the row above", the first half was given to the PREVIOUS course,
   * so one title gained words it never had and the next lost them, with nothing
   * on screen to say so. The marks' line has no title of its own here; the two
   * halves stand in the empty stretch between its code and its first mark.
   *
   * Half a line away is the signature. Two separately printed lines are never
   * closer than a full line, so a heading above a table cannot match.
   */
  const inEmptyCell = (line: readonly PositionedText[], row: readonly PositionedText[]) => {
    if (Math.abs(yOf(line) - yOf(row)) > medianHeight(row)) return false;
    const start = Math.min(...line.map((run) => run.x));
    const end = Math.max(...line.map((run) => run.x + run.width));
    const cells = [...row].sort(byX);
    const after = cells.findIndex((cell) => cell.x > start);
    const left = cells[after - 1];
    const right = cells[after];
    if (left === undefined || right === undefined) return false;
    return left.x + left.width <= start && end <= right.x;
  };

  /* A row, and the wrapped lines above and below that belong to it — kept apart until ordered. */
  interface TableRow {
    readonly base: PositionedText[];
    readonly before: PositionedText[][];
    readonly wraps: PositionedText[][];
  }
  const whole: TableRow[] = [];
  let above: PositionedText[] | null = null;
  rows.forEach((row, index) => {
    const next = rows[index + 1];
    const previous = whole[whole.length - 1];
    if (above === null && next !== undefined && inEmptyCell(row, next)) {
      above = row;
      return;
    }
    if (above === null && previous !== undefined && inEmptyCell(row, previous.base)) {
      previous.wraps.push(row);
      return;
    }
    whole.push({ base: row, before: above === null ? [] : [above], wraps: [] });
    above = null;
  });

  /*
   * A longer title also has lines a full line away, above and below. Which row
   * such a line belongs to is told by the space around it: lines of one cell are
   * set solid, and the widest gap in a run of them is the edge between two rows.
   * With no gap wider than the rest, the lines belong to the row above, which
   * is how a cell aligned to the top of its row prints.
   */
  const merged: TableRow[] = [];
  let loose: PositionedText[][] = [];
  const settle = (next: TableRow | undefined): void => {
    const previous = merged[merged.length - 1];
    if (previous === undefined || loose.length === 0) return;
    const ys = [
      yOf(previous.wraps[previous.wraps.length - 1] ?? previous.base),
      ...loose.map(yOf),
      ...(next === undefined ? [] : [yOf(next.before[0] ?? next.base)]),
    ];
    const gaps = ys.slice(1).map((y, index) => (ys[index] as number) - y);
    let split = loose.length;
    if (next !== undefined) {
      const cells = [...next.before.flat(), ...next.base];
      gaps.forEach((gap, index) => {
        const widest = gaps.every((other, at) => at === index || gap > other * 1.15);
        if (widest && loose.slice(index).every((line) => continues(line, cells))) split = index;
      });
    }
    previous.wraps.push(...loose.slice(0, split));
    next?.before.unshift(...loose.slice(split));
    loose = [];
  };
  for (const row of whole) {
    const previous = merged[merged.length - 1];
    if (
      previous !== undefined &&
      row.before.length === 0 &&
      row.wraps.length === 0 &&
      continues(row.base, [...previous.base, ...previous.before.flat(), ...previous.wraps.flat()])
    ) {
      loose.push(row.base);
      continue;
    }
    settle(row);
    merged.push(row);
  }
  settle(undefined);

  return merged.map(({ base, before: leading, wraps }) => {
    /*
     * A WRAPPED LINE STAYS WHOLE, AT THE END OF THE CELL IT WRAPPED FROM.
     *
     * Sorting everything by x put a wrapped title back into its row — for a
     * PDF, whose runs are whole phrases. OCR gives one item per WORD, and the
     * same sort interleaved them: "ANALYSIS ALGORITHMS & DESIGN OF". So the row
     * is ordered by x, and each wrapped line, itself in x order, goes at the
     * END OF THE CELL it stands under: from the row item it starts beneath,
     * through the words that follow at word spacing, up to the first gap wide
     * enough to be a column — so the marks still follow the whole title.
     */
    const ordered = [...base].sort(byX);
    const cellGap = medianHeight(ordered) * SPACE_THRESHOLD * 4;
    /* Lines printed above the marks open the cell, in printed order. */
    if (leading.length > 0) {
      const start = Math.min(...leading.flat().map((run) => run.x));
      const at = ordered.findIndex((item) => item.x > start - tolerance);
      ordered.splice(
        at === -1 ? ordered.length : at,
        0,
        ...leading.flatMap((line) => [...line].sort(byX)),
      );
    }
    for (const wrap of wraps) {
      const line = [...wrap].sort(byX);
      const start = line[0]?.x ?? 0;
      let at = ordered.findIndex((item) => item.x > start + tolerance);
      at = at === -1 ? ordered.length : at;
      /* Walk to the end of the cell: while the next word follows at word spacing. */
      while (at < ordered.length && at > 0) {
        const before = ordered[at - 1] as PositionedText;
        const next = ordered[at] as PositionedText;
        if (next.x - (before.x + before.width) > cellGap) break;
        at += 1;
      }
      ordered.splice(at, 0, ...line);
    }
    const gapThreshold = medianHeight(ordered) * SPACE_THRESHOLD;

    let text = '';
    let cursor: number | null = null;
    let baseline: number | null = null;
    for (const item of ordered) {
      if (cursor !== null) {
        /*
         * Two printed LINES are always two words, whatever their x says. The
         * same tolerance that decided they were different lines decides it
         * here, so a run nudged off its baseline within one line is unaffected.
         */
        if (baseline !== null && Math.abs(item.y - baseline) > tolerance) {
          text += ' ';
          cursor = null;
        }
      }
      if (cursor !== null) {
        const gap = item.x - cursor;
        /*
         * A gap wider than the threshold becomes ONE space, not a proportional
         * run of them. The parser separates columns with `\s+`, so padding the
         * gap to its visual width would add nothing it can use — and would make
         * every assertion in the tests depend on font metrics.
         */
        if (gap > gapThreshold) text += ' ';
      }
      text += item.text;
      cursor = item.x + item.width;
      baseline = item.y;
    }

    return { text: text.trim(), page };
  });
}
