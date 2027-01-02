/**
 * Rebuilding printed rows from PDF coordinates.
 *
 * Authority: docs/specs/22 §22.49 · M10A.6 §8
 *
 * A PDF has no rows — it has glyphs at coordinates, emitted in whatever order
 * the producer chose. For a table that is frequently column by column. So the
 * case that matters is not "does it join text", it is "does it still produce
 * the right rows when the items arrive in the wrong order".
 */

import { describe, expect, it } from 'vitest';
import { itemsToLines, type PositionedText } from '../src/domain/pdf-layout.js';

/** One run of text at a position. Height defaults to a typical body size. */
function at(text: string, x: number, y: number, width = text.length * 5, height = 10) {
  return { text, x, y, width, height };
}

describe('rebuilding rows from coordinates', () => {
  it('groups items on one baseline into one line, left to right', () => {
    const items = [at('80', 300, 700), at('BQAS401', 50, 700), at('ALGORITHMS', 120, 700)];
    expect(itemsToLines(items)).toEqual([{ text: 'BQAS401 ALGORITHMS 80', page: 1 }]);
  });

  it('rebuilds a table emitted COLUMN BY COLUMN', () => {
    /*
     * THE CASE THIS MODULE EXISTS FOR. Reading order here is every code, then
     * every title, then every mark — which joined naively produces one line of
     * nonsense and parses to nothing.
     */
    const items = [
      at('BQAS401', 50, 700),
      at('BQAS402', 50, 680),
      at('ALGORITHMS', 120, 700),
      at('FINANCE', 120, 680),
      at('80', 300, 700),
      at('59', 300, 680),
    ];
    expect(itemsToLines(items)).toEqual([
      { text: 'BQAS401 ALGORITHMS 80', page: 1 },
      { text: 'BQAS402 FINANCE 59', page: 1 },
    ]);
  });

  it('orders rows top to bottom, which is how a page is read', () => {
    // Larger y is HIGHER on the page, so descending y is reading order — and
    // the "Semester : N" line has to precede the rows the parser attaches to it.
    const items = [at('second row', 50, 600), at('Semester : 4', 50, 700)];
    expect(itemsToLines(items).map((line) => line.text)).toEqual(['Semester : 4', 'second row']);
  });

  it('tolerates baselines that differ by a fraction of a line', () => {
    // A superscript or a font change moves a baseline slightly. Those items are
    // still the same printed row.
    const items = [at('BQAS401', 50, 700), at('ALGORITHMS', 120, 700.3), at('80', 300, 699.6)];
    expect(itemsToLines(items)).toHaveLength(1);
  });

  it('keeps genuinely different rows apart', () => {
    const items = [at('BQAS401', 50, 700), at('BQAS402', 50, 680)];
    expect(itemsToLines(items)).toHaveLength(2);
  });

  it('anchors a row to its first item rather than chaining item to item', () => {
    /*
     * THE DIFFERENCE BETWEEN ANCHORING AND CHAINING. Each baseline below is
     * within tolerance (5) of the one before it, so a rule that compared each
     * item to its PREDECESSOR would chain all four into a single row that spans
     * 12 points — swallowing a genuinely separate printed row on the way.
     *
     * Anchoring to the row's first item bounds a row at +/- one tolerance, so
     * the drift stops: 712 and 708 are one row, 704 and 700 another.
     */
    const items = [at('A', 50, 700), at('B', 100, 704), at('C', 50, 708), at('D', 100, 712)];
    const lines = itemsToLines(items);
    expect(lines.map((line) => line.text)).toEqual(['C D', 'A B']);
  });
});

describe('spacing between items', () => {
  it('does not split a word the producer emitted in pieces', () => {
    /*
     * pdf.js routinely splits one word across items — kerning pairs, a font
     * change, a ligature. A space between these would turn MATHEMATICS into
     * MATHE MATICS and destroy the subject title.
     */
    const items = [at('MATHE', 50, 700, 25), at('MATICS', 75, 700, 30)];
    expect(itemsToLines(items)[0]?.text).toBe('MATHEMATICS');
  });

  it('inserts a space where there is a real gap', () => {
    const items = [at('BQAS401', 50, 700, 35), at('ALGORITHMS', 120, 700, 50)];
    expect(itemsToLines(items)[0]?.text).toBe('BQAS401 ALGORITHMS');
  });

  it('inserts one space for a wide gap, not a run of them', () => {
    // The parser separates columns with `\s+`, so padding a gap to its visual
    // width buys nothing and makes every assertion depend on font metrics.
    const items = [at('BQAS401', 50, 700, 35), at('80', 400, 700, 10)];
    expect(itemsToLines(items)[0]?.text).toBe('BQAS401 80');
  });

  it('scales the gap threshold to the text size', () => {
    /*
     * ONE IDENTICAL GAP OF 4 POINTS, read two ways. At 6pt text that is most of
     * a character width and means a word break; at 24pt it is a kerning pair
     * inside one word. A fixed threshold has to be wrong for one of them.
     */
    const small = [at('AB', 50, 700, 6, 6), at('CD', 60, 700, 6, 6)];
    const large = [at('AB', 50, 700, 6, 24), at('CD', 60, 700, 6, 24)];
    expect(itemsToLines(small)[0]?.text).toBe('AB CD');
    expect(itemsToLines(large)[0]?.text).toBe('ABCD');
  });
});

describe('degenerate input', () => {
  it('returns nothing for an empty page', () => {
    expect(itemsToLines([])).toEqual([]);
  });

  it('ignores the zero-width positioning runs a PDF is full of', () => {
    const items = [at('', 50, 700, 0, 0), at('  ', 60, 700, 0, 0), at('BQAS401', 70, 700)];
    expect(itemsToLines(items)).toEqual([{ text: 'BQAS401', page: 1 }]);
  });

  it('survives items with no height rather than dividing by zero', () => {
    const items = [at('A', 50, 700, 5, 0), at('B', 100, 700, 5, 0)];
    expect(itemsToLines(items)).toHaveLength(1);
  });

  it('carries the page number through', () => {
    expect(itemsToLines([at('BQAS401', 50, 700)], 3)[0]?.page).toBe(3);
  });
});

describe('a whole synthetic result page, emitted out of order', () => {
  it('reconstructs lines the result parser can read', () => {
    /*
     * End to end for this module: a page whose items arrive column-first, as a
     * real producer emits a table, rebuilt into the lines the parser expects.
     * All values synthetic.
     */
    const items: PositionedText[] = [
      at('Semester : 4', 50, 760),
      at('University Seat Number : 9ZZ99ZZ999', 50, 780),
      // codes
      at('BQAS401', 50, 700),
      at('BQAS402', 50, 680),
      // titles
      at('ALGORITHMS', 130, 700),
      at('FINANCIAL MANAGEMENT', 130, 680),
      // marks, status, date
      at('46', 320, 700),
      at('34', 360, 700),
      at('80', 400, 700),
      at('P', 440, 700),
      at('2026-07-23', 470, 700),
      at('38', 320, 680),
      at('21', 360, 680),
      at('59', 400, 680),
      at('P', 440, 680),
      at('2026-07-23', 470, 680),
    ];

    expect(itemsToLines(items).map((line) => line.text)).toEqual([
      'University Seat Number : 9ZZ99ZZ999',
      'Semester : 4',
      'BQAS401 ALGORITHMS 46 34 80 P 2026-07-23',
      'BQAS402 FINANCIAL MANAGEMENT 38 21 59 P 2026-07-23',
    ]);
  });
});

describe('a printed line is not a row of the table', () => {
  /*
   * A title too long for its column WRAPS, and the remainder is printed on its
   * own line with every other column of that row left blank. Read as separate
   * lines, that remainder is not a subject row — no code, no marks — so it was
   * dropped, and the subject arrived as "PRINCIPLES OF".
   *
   * EVERY VALUE IS SYNTHETIC.
   */
  it('joins a wrapped cell back into its row, with the marks still at the end', () => {
    const items = [
      at('BQOPS103', 30, 700),
      at('PRINCIPLES OF', 110, 700),
      at('39', 290, 700),
      at('27', 360, 700),
      at('66', 415, 700),
      at('P', 470, 700),
      /* The wrap: in the title's column, and in no other. */
      at('PROGRAMMING USING', 110, 688),
      at('C', 110, 676),
    ];
    expect(itemsToLines(items).map((line) => line.text)).toEqual([
      'BQOPS103 PRINCIPLES OF PROGRAMMING USING C 39 27 66 P',
    ]);
  });

  it('does not join a line that starts in the row above\u2019s FIRST column', () => {
    /* That is the next row of the table, not the tail of this one. */
    const items = [
      at('BQOPS103', 30, 700),
      at('ALGORITHMS', 110, 700),
      at('BQOPS104', 30, 688),
      at('FINANCE', 110, 688),
    ];
    expect(itemsToLines(items).map((line) => line.text)).toEqual([
      'BQOPS103 ALGORITHMS',
      'BQOPS104 FINANCE',
    ]);
  });

  it('does not join a line that stands where the row above has nothing', () => {
    /* The legend under the table: its columns are its own. */
    const items = [
      at('BQOPS103', 30, 700),
      at('ALGORITHMS', 110, 700),
      at('P -> PASS', 60, 660),
      at('F -> FAIL', 160, 660),
    ];
    expect(itemsToLines(items).map((line) => line.text)).toEqual([
      'BQOPS103 ALGORITHMS',
      'P -> PASS F -> FAIL',
    ]);
  });

  it('joins an OCR-style wrapped title whose words fall between the row columns', () => {
    /*
     * OCR reports one box per WORD, so a multi-word wrap lands partly between the
     * row's columns. A real card wrapped "ALGORITHMS LAB" under the title: LAB
     * sat between two columns, failed the per-word column alignment the PDF path
     * relies on, and the title lost its last word. The wrap must still join as
     * long as its first word stands under a column and the whole line stays
     * within the row's extent.
     */
    const items = [
      at('BCSL404', 30, 700),
      at('ANALYSIS', 70, 700),
      at('&', 112, 700),
      at('DESIGN', 120, 700),
      at('OF', 152, 700),
      at('47', 200, 700),
      at('47', 215, 700),
      at('94', 230, 700),
      at('P', 245, 700),
      /* The wrap: ALGORITHMS under the title column, LAB between columns. */
      at('ALGORITHMS', 70, 688),
      at('LAB', 125, 688),
    ];
    expect(itemsToLines(items).map((line) => line.text)).toEqual([
      'BCSL404 ANALYSIS & DESIGN OF ALGORITHMS LAB 47 47 94 P',
    ]);
  });
});

describe('a cell centred against its row, which prints part of its title above the marks', () => {
  const cells = (code: string, y: number) => [
    at(code, 30, y),
    at('46', 290, y),
    at('34', 360, y),
    at('80', 415, y),
    at('P', 470, y),
  ];

  it('gives both halves of a two-line title to their own row, not the row above', () => {
    const items = [
      at('Code', 30, 730),
      at('Subject Name', 110, 730),
      at('Result', 470, 730),
      at('ANALYSIS AND DESIGN', 110, 706),
      ...cells('BQS401', 700),
      at('OF ALGORITHMS', 110, 694),
      at('DATABASE', 110, 676),
      ...cells('BQS402', 670),
      at('SYSTEMS', 110, 664),
    ];
    expect(itemsToLines(items).map((line) => line.text)).toEqual([
      'Code Subject Name Result',
      'BQS401 ANALYSIS AND DESIGN OF ALGORITHMS 46 34 80 P',
      'BQS402 DATABASE SYSTEMS 46 34 80 P',
    ]);
  });

  it('splits the lines between two rows at the widest gap', () => {
    const items = [
      ...cells('BQS401', 700),
      at('MICROCONTROLLERS', 110, 700),
      at('INTRODUCTION TO', 110, 672),
      ...cells('BQS402', 660),
      at('ELECTRONICS AND', 110, 660),
      at('COMMUNICATION', 110, 648),
    ];
    expect(itemsToLines(items).map((line) => line.text)).toEqual([
      'BQS401 MICROCONTROLLERS 46 34 80 P',
      'BQS402 INTRODUCTION TO ELECTRONICS AND COMMUNICATION 46 34 80 P',
    ]);
  });

  it('leaves a heading a full line above a table alone', () => {
    const items = [at('SEMESTER RESULTS', 110, 712), ...cells('BQS401', 700)];
    expect(itemsToLines(items).map((line) => line.text)).toEqual([
      'SEMESTER RESULTS',
      'BQS401 46 34 80 P',
    ]);
  });
});
