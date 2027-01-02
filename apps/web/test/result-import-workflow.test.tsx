/**
 * Upload, review, correct, confirm — and only then a saved result.
 *
 * Authority: docs/specs/22 §22.50 · M10A.6 §15, §16, §17, §18, §19, §37
 *
 * The pipeline below is driven through the SCREEN, with the PDF read replaced
 * by a stub. What the extraction layer produces is already proved against a
 * real engine over real generated PDFs in `pdf-text.test.ts`; what this file
 * asks is a different question — whether a student can see what was read,
 * correct it, and end up with an ordinary result record.
 *
 * The assertion that matters most is the negative one: nothing is saved until
 * the confirm button is pressed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor } from '@testing-library/dom';
import { cleanup } from '@testing-library/react';
import type { ImportLine } from '../src/domain/result-import.js';
import type { PlacedText } from '../src/lib/pdf-text.js';
import { asStudentProfileId } from '../src/domain/identity.js';
import { normalizeResultSubject } from '../src/domain/results.js';
import type { SemesterResult, StudentProfile } from '../src/domain/types.js';
import { Route, Routes } from 'react-router-dom';
import { choose as pick, createMemoryRepositories, renderWith } from './helpers.js';

/* ---------------------------------------------------------------------- */
/* The PDF read, stubbed at the module boundary                            */
/* ---------------------------------------------------------------------- */

const extractions = new Map<
  string,
  { lines: ImportLine[]; hasTextLayer: boolean; placed?: PlacedText[] }
>();
let failWith: string | null = null;
/** A raw error, as a parser bug would throw — its text must never reach the screen. */
let failPlain: string | null = null;

/*
 * Hoisted so the mock factory and the tests share ONE error class. Throwing a
 * look-alike would fail the component's `instanceof` check and silently take
 * the generic branch — the test would pass for the wrong reason.
 */
const { PdfReadError } = vi.hoisted(() => ({
  PdfReadError: class PdfReadError extends Error {},
}));

vi.mock('../src/lib/pdf-text.js', () => ({
  MAX_FILE_BYTES: 10 * 1024 * 1024,
  PdfReadError,
  extractPdfLines: vi.fn(async () => {
    if (failWith !== null) throw new PdfReadError(failWith);
    if (failPlain !== null) throw new Error(failPlain);
    const next = [...extractions.values()][0];
    return Promise.resolve({
      lines: next?.lines ?? [],
      /*
       * A scheme is read from POSITIONS, not lines — its credits column is
       * identified by where it sits — so the stub has to be able to hand back
       * placed text as well.
       */
      placed: next?.placed ?? [],
      pageCount: 1,
      hasTextLayer: next?.hasTextLayer ?? true,
    });
  }),
  renderPdfPage: vi.fn(() => Promise.resolve({ width: 800, height: 1000, getContext: () => null })),
}));

/* ---------------------------------------------------------------------- */
/* The recogniser, stubbed at the same boundary                            */
/* ---------------------------------------------------------------------- */

/*
 * What the recogniser does with a picture is not what this file is asking about, and
 * jsdom has no canvas to give it. So the ENGINE is replaced and the pipeline
 * around it is exercised: whether a scan reaches the recogniser at all, whether
 * one worker serves the batch, whether it is closed, and whether the review
 * says plainly that these figures came from a picture.
 *
 * `ocrLines` is what the stub "recognises"; `ocrFailsWith` makes the engine
 * refuse to start, which is a real outcome on a device that cannot fetch it.
 */
let ocrLines: ImportLine[] = [];
let ocrFailsWith: string | null = null;
/** The engine accepts a page and never answers — a worker the WebView killed. */
let ocrHangs = false;
const ocrCalls = { started: 0, recognised: 0, closed: 0 };

const { OcrError } = vi.hoisted(() => ({ OcrError: class OcrError extends Error {} }));

vi.mock('../src/lib/ocr.js', () => ({
  OcrError,
  MAX_IMAGE_BYTES: 20 * 1024 * 1024,
  decodeImage: vi.fn(() =>
    Promise.resolve({
      canvas: { width: 800, height: 1000, getContext: () => null },
      width: 800,
      height: 1000,
      sourceWidth: 2400,
      sourceHeight: 3200,
    }),
  ),
  startOcr: vi.fn((signal?: AbortSignal) => {
    if (ocrFailsWith !== null) return Promise.reject(new OcrError(ocrFailsWith));
    ocrCalls.started += 1;
    /* The import ends the engine by aborting it, started or not. */
    signal?.addEventListener('abort', () => {
      ocrCalls.closed += 1;
    });
    return Promise.resolve({
      recognize: (_canvas: unknown, page = 1) => {
        if (ocrHangs) return new Promise(() => undefined);
        ocrCalls.recognised += 1;
        return Promise.resolve({
          lines: ocrLines.map((line) => ({ ...line, page })),
          /* Boxes are what a grid needs; these tests are about lists. */
          placed: [],
          meanConfidence: 91,
          wordCount: 60,
          lowConfidenceWords: 2,
        });
      },
      close: () => {
        ocrCalls.closed += 1;
        return Promise.resolve();
      },
    });
  }),
}));

/*
 * The result-session catalogue, with one synthetic session. `importOriginal`
 * keeps everything else the import screen uses (scheme parsing) real.
 */
vi.mock('@gradtools/vtu-catalogue', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  findVtuResultSession: (id: string) =>
    id === 'test-session' || id === 'flagged-session'
      ? {
          card: { title: 'May–June 2026', yearLabel: '2026' },
          session: {
            id,
            resultType: 'Regular',
            label: id === 'flagged-session' ? 'Non-CBCS' : 'CBCS',
            url: 'https://results.invalid/',
            anomaly: id === 'flagged-session' ? 'label-url-mismatch' : null,
          },
        }
      : null,
}));

const { ImportPage } = await import('../src/features/import/ImportPage.js');
const { ResultsPage } = await import('../src/features/results/ResultsPage.js');

/** A synthetic card, as the extraction layer would hand it over. */
function cardLines(semester: number, rows: readonly string[]): ImportLine[] {
  return [
    'VISVESVARAYA TECHNOLOGICAL UNIVERSITY, BELAGAVI',
    'VTU PROVISIONAL RESULTS OF UG / PG EXAMINATION',
    'University Seat Number : 9ZZ99ZZ999',
    `Semester : ${String(semester)}`,
    'Subject Code  Subject Name  Internal Marks  External Marks  Total  Result',
    ...rows,
  ].map((text) => ({ text, page: 1 }));
}

const ROWS = [
  'BQAS401  ALGORITHMS            46  34  80  P  2026-07-23',
  'BQAS402  FINANCIAL MANAGEMENT  38  21  59  P  2026-07-23',
];

/** What is on screen. The status line repeats a failure for a screen reader. */
const SEEN = { ignore: '[role="status"]' };

function setCard(semester: number, rows: readonly string[] = ROWS) {
  extractions.clear();
  extractions.set('a', { lines: cardLines(semester, rows), hasTextLayer: true });
}

/** Drops a file on the import surface. jsdom needs the list built by hand. */
/**
 * Opens a course row onto its fields.
 *
 * The review reads before it edits — the approved design makes a course a line
 * until it is asked to be a form — so a test that reaches for a field opens the
 * row first, the way a person does. A row that needs an ANSWER is already open
 * and has no toggle, which is why this looks for a collapsed one.
 */
async function openRow(user: ReturnType<typeof userEvent.setup>, index = 0) {
  /* The document is still being read when this is called; wait for the row. */
  await waitFor(() => {
    expect(document.querySelectorAll('li button[aria-expanded="false"]').length).toBeGreaterThan(
      index,
    );
  });
  const toggle = document.querySelectorAll('li button[aria-expanded="false"]')[index];
  await user.click(toggle as HTMLElement);
}

async function choose(
  user: ReturnType<typeof userEvent.setup>,
  name = 'result.pdf',
  type = 'application/pdf',
) {
  // The panel stays open after a save, so a second import does not reopen it.
  const opener = screen.queryByRole('button', { name: /add academic document/i });
  if (opener !== null) await user.click(opener);
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  /* The pipeline reads a file's own first bytes, so a fixture carries real ones. */
  const SIGNATURES: Record<string, BlobPart> = {
    'image/jpeg': new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
    'image/png': new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  };
  const file = new File([SIGNATURES[type] ?? '%PDF-1.4'], name, { type });
  Object.defineProperty(file, 'arrayBuffer', { value: () => Promise.resolve(new ArrayBuffer(8)) });
  /*
   * The list is built by hand and `change` dispatched directly. `user.upload`
   * is deliberately NOT used: it reads `input.files.item()` from inside a jsdom
   * event listener, where a throw becomes an unhandled error no `catch` here
   * can reach — eleven of them per run, drowning any real one.
   */
  const list = {
    0: file,
    length: 1,
    item: (index: number) => (index === 0 ? file : null),
    [Symbol.iterator]: function* () {
      yield file;
    },
  };
  Object.defineProperty(input, 'files', { value: list, configurable: true });
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

beforeEach(() => {
  failWith = null;
  failPlain = null;
  ocrHangs = false;
  ocrLines = [];
  ocrFailsWith = null;
  ocrCalls.started = 0;
  ocrCalls.recognised = 0;
  ocrCalls.closed = 0;
  setCard(4);
});
afterEach(cleanup);

/* ---------------------------------------------------------------------- */

describe('importing one result PDF', () => {
  it('says which rows belong to another semester, and leaves them out', async () => {
    const user = userEvent.setup();
    setCard(4, [...ROWS, 'Semester : 2', 'BQAS201  MATHEMATICS  30  25  55  F  2026-07-23']);
    renderWith(<ImportPage />, { repositories: createMemoryRepositories().bundle });
    await choose(user);
    expect(await screen.findByText(/prints more than one semester/i)).toBeTruthy();
    expect(screen.getByText(/BQAS201/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /confirm and save 2 courses/i })).toBeTruthy();
  });

  it('shows what it read, and saves nothing until it is confirmed', async () => {
    /*
     * THE ASSERTION THIS WHOLE SCREEN EXISTS FOR. An extraction that saves on
     * its own is one a student never checks, and the tenth card — the one that
     * was misread — becomes an SGPA they cannot explain.
     */
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user);

    expect(await screen.findByRole('region', { name: /Semester 4 review/ })).toBeTruthy();
    expect(peek.results()).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: /confirm and save/i }));

    expect(peek.results()).toHaveLength(1);
    expect(peek.results()[0]?.semester).toBe(4);
    expect(peek.results()[0]?.subjects).toHaveLength(2);
  });

  it('keeps the printed marks as source values, and invents no grade', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user);
    await user.click(await screen.findByRole('button', { name: /confirm and save/i }));

    const subject = peek.results()[0]?.subjects[0];
    expect(subject).toMatchObject({ internal: 46, external: 34, total: 80, resultStatus: 'P' });
    // A provisional card prints none of these, so the record carries none.
    expect(subject?.gradeLetter).toBeNull();
    expect(subject?.credits).toBeNull();
  });

  it('shows the line it read beside the fields it produced', async () => {
    // When a reading is wrong this is the only thing that explains why.
    const user = userEvent.setup();
    renderWith(<ImportPage />, { repositories: createMemoryRepositories().bundle });

    await choose(user);
    await openRow(user);
    expect(await screen.findByText(/BQAS401\s+ALGORITHMS/)).toBeTruthy();
  });

  it('lets a misread field be corrected before saving', async () => {
    /*
     * ONE WRONG CELL MUST NOT MEAN ANOTHER UPLOAD (§16). The card here prints a
     * total that does not add up; the student fixes the cell and saves.
     */
    setCard(4, ['BQAS401  ALGORITHMS  46  34  90  P  2026-07-23']);
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user);
    // A row whose marks disagree opens by itself, and says what to check.
    expect(
      await screen.findByText(
        'The marks do not add up: 46 + 34 = 80, but 90 was read. Check them against the card.',
      ),
    ).toBeTruthy();

    const total = screen.getByLabelText(/total 1/i);
    await user.clear(total);
    await user.type(total, '80');
    // Worked out from the fields as they are now, not from the first reading.
    expect(screen.queryByText(/do not add up/i)).toBeNull();
    await user.click(screen.getByRole('button', { name: /confirm and save/i }));

    expect(peek.results()[0]?.subjects[0]?.total).toBe(80);
  });

  it('offers the reading a lost digit explains, and applies it only when chosen', async () => {
    // "46" read as "4": nothing is changed until the student picks it.
    setCard(4, ['BQAS401  ALGORITHMS  4  34  80  P  2026-07-23']);
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user);
    expect(await screen.findByText(/internal was read as/i)).toBeTruthy();
    expect((screen.getByLabelText(/internal 1/i) as HTMLInputElement).value).toBe('4');

    await user.click(screen.getByRole('button', { name: 'Use 46' }));
    expect((screen.getByLabelText(/internal 1/i) as HTMLInputElement).value).toBe('46');
    expect(screen.queryByText(/do not add up/i)).toBeNull();
    await user.click(screen.getByRole('button', { name: /confirm and save/i }));
    expect(peek.results()[0]?.subjects[0]?.internal).toBe(46);
  });

  it('lets a row be removed rather than forcing all of it', async () => {
    // PARTIAL SUCCESS within one card (§33): two rows read, one kept.
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user);
    await openRow(user, 1);
    await user.click(await screen.findByRole('button', { name: /remove this course, row 2/i }));
    await user.click(screen.getByRole('button', { name: /confirm and save/i }));

    expect(peek.results()[0]?.subjects).toHaveLength(1);
  });
});

describe('a semester the document did not print', () => {
  it('asks rather than guessing, and will not save until answered', async () => {
    const lines = cardLines(4, ROWS).filter((line) => !/^Semester/.test(line.text));
    extractions.clear();
    extractions.set('a', { lines, hasTextLayer: true });

    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user, 'semester4.pdf');

    // The FILENAME says semester 4. That is not evidence (§8).
    expect(await screen.findByText(/semester not detected/i)).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: /confirm and save/i }) as HTMLButtonElement).disabled,
    ).toBe(true);

    await pick(/^semester$/i, 'Semester 4');
    await user.click(screen.getByRole('button', { name: /confirm and save/i }));

    expect(peek.results()[0]?.semester).toBe(4);
  });

  it('refuses a semester-9 card by name, and offers no 1–8 semester to file it under', async () => {
    // OQ-057: the model is eight semesters; re-filing semester 9 would be wrong data.
    setCard(9);
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user);

    expect(
      await screen.findByText(
        'This document is for semester 9. GradTools covers semesters 1–8 (B.E./B.Tech, 2022 scheme), so it cannot be imported.',
      ),
    ).toBeTruthy();
    expect(screen.getByText(/semester 9 \(not supported\)/i)).toBeTruthy();
    expect(screen.queryByText(/semester not detected|semester was not printed/i)).toBeNull();
    expect(screen.queryByLabelText(/^semester$/i)).toBeNull();
    expect(
      (screen.getByRole('button', { name: /confirm and save/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(peek.results()).toHaveLength(0);
  });
});

describe('a scan, a photo, and a file that cannot be read', () => {
  it('sends a PDF with no text layer to the recogniser, and says so', async () => {
    /*
     * A PDF whose pages are pictures. Extraction finds nothing, so the pages
     * are rendered and recognised — and the review says the figures came from a
     * picture, because presenting them like extracted text would imply the two
     * are equally reliable.
     */
    extractions.clear();
    extractions.set('a', { lines: [], hasTextLayer: false });
    ocrLines = cardLines(4, ROWS);

    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user, 'scan.pdf');

    expect(await screen.findByText(/check every mark against the card/i)).toBeTruthy();
    expect(await screen.findByText(/rows read from a picture/i)).toBeTruthy();
    expect(ocrCalls.recognised).toBe(1);
    // Still nothing saved. Recognition changes where the figures came from, not
    // whether a person has to confirm them.
    expect(peek.results()).toHaveLength(0);
  });

  it('reads a photograph of a card', async () => {
    ocrLines = cardLines(4, ROWS);

    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user, 'card.jpg', 'image/jpeg');

    expect(await screen.findByText(/check every mark against the card/i)).toBeTruthy();
    await user.click(await screen.findByRole('button', { name: /confirm and save/i }));

    const saved = peek.results();
    expect(saved).toHaveLength(1);
    expect(saved[0]?.subjects.map((subject) => subject.subjectCode)).toEqual([
      'BQAS401',
      'BQAS402',
    ]);
  });

  it('starts one engine for a batch and closes it when the panel does', async () => {
    /*
     * ONE WORKER. A worker per file would put several copies of a 3.7MB engine
     * and a 2.8MB model in memory at once, which on a phone kills the tab.
     */
    ocrLines = cardLines(4, ROWS);

    const user = userEvent.setup();
    renderWith(<ImportPage />, { repositories: createMemoryRepositories().bundle });

    await choose(user, 'one.jpg', 'image/jpeg');
    await choose(user, 'two.jpg', 'image/jpeg');
    await screen.findAllByText(/rows read from a picture/i);

    expect(ocrCalls.started).toBe(1);
    expect(ocrCalls.recognised).toBe(2);

    await user.click(screen.getByRole('button', { name: /^done$|^cancel$/i }));
    expect(ocrCalls.closed).toBeGreaterThan(0);
  });

  it('says the recogniser could not start, and offers manual entry', async () => {
    // A device that cannot fetch the engine. An honest limit beats a spinner.
    ocrFailsWith = 'The text recogniser could not start. You can still enter this result by hand.';

    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user, 'card.png', 'image/png');

    expect(await screen.findByText(/could not start/i, SEEN)).toBeTruthy();
    expect(peek.results()).toHaveLength(0);
  });

  it('refuses a file of a kind it does not read, and names it', async () => {
    const user = userEvent.setup();
    renderWith(<ImportPage />, { repositories: createMemoryRepositories().bundle });

    // A DOCX would now be read directly, so the refusal case is a genuinely
    // unsupported kind — a video.
    await choose(user, 'clip.mp4', 'video/mp4');

    /*
     * The refusal moved EARLIER and got more specific.
     *
     * `FileDropzone` checks the kind before the pipeline sees it — the validation
     * step the workflow always claimed to have — and names the offending file.
     */
    const message = await screen.findByText(/clip\.mp4/i);
    expect(message.textContent).toMatch(/images \(JPG, PNG, WebP\), PDF, Word \(DOCX\) and Excel/i);
    expect(screen.getByText('Invalid format.')).toBeTruthy();
  });

  it('reports a corrupt file with a message, not a stack', async () => {
    failWith = 'This file could not be opened as a PDF.';
    const user = userEvent.setup();
    renderWith(<ImportPage />, { repositories: createMemoryRepositories().bundle });

    await choose(user, 'broken.pdf');
    expect(await screen.findByText(/could not be opened as a PDF/i, SEEN)).toBeTruthy();
  });
});

describe('an import that cannot finish', () => {
  it('can be cancelled in place, and the file tried again', async () => {
    ocrHangs = true;
    ocrLines = cardLines(4, ROWS);
    const user = userEvent.setup();
    renderWith(<ImportPage />, { repositories: createMemoryRepositories().bundle });

    await choose(user, 'card.jpg', 'image/jpeg');
    expect(await screen.findByText(/finding the text on this page/i)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /^cancel$/i }));
    expect(await screen.findByText(/cancelled before this file was read/i, SEEN)).toBeTruthy();
    // The engine went with the work, and the screen is no longer busy.
    expect(ocrCalls.closed).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /^done$/i })).toBeTruthy();

    ocrHangs = false;
    await user.click(screen.getByRole('button', { name: /try card\.jpg again/i }));
    expect(await screen.findByText(/rows read from a picture/i)).toBeTruthy();
    expect(screen.queryByText(/cancelled before/i)).toBeNull();
  });

  it('closes the engine as soon as the batch is read, not when the page closes', async () => {
    ocrLines = cardLines(4, ROWS);
    const user = userEvent.setup();
    renderWith(<ImportPage />, { repositories: createMemoryRepositories().bundle });

    await choose(user, 'card.jpg', 'image/jpeg');
    await screen.findByText(/rows read from a picture/i);
    await waitFor(() => {
      expect(ocrCalls.closed).toBe(1);
    });
  });

  it('ends in a failure, not a spinner, when the bytes cannot be read', async () => {
    const user = userEvent.setup();
    renderWith(<ImportPage />, { repositories: createMemoryRepositories().bundle });
    const opener = screen.queryByRole('button', { name: /add academic document/i });
    if (opener !== null) await user.click(opener);

    const file = new File(['%PDF-1.4'], 'gone.pdf', { type: 'application/pdf' });
    // An Android content URI that stopped being readable after it was chosen.
    Object.defineProperty(file, 'arrayBuffer', {
      value: () => Promise.reject(new DOMException('gone', 'NotReadableError')),
    });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, 'files', {
      value: {
        0: file,
        length: 1,
        item: () => file,
        [Symbol.iterator]: [file][Symbol.iterator].bind([file]),
      },
      configurable: true,
    });
    input.dispatchEvent(new Event('change', { bubbles: true }));

    expect(await screen.findByText(/this file could not be read/i, SEEN)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^done$/i })).toBeTruthy();
  });

  it("never shows a parser error's own text, which could carry the document", async () => {
    failPlain = 'Unexpected token near "Test Student 1XX22CS001"';
    const user = userEvent.setup();
    renderWith(<ImportPage />, { repositories: createMemoryRepositories().bundle });

    await choose(user, 'odd.pdf');
    expect(await screen.findByText(/this file could not be read/i, SEEN)).toBeTruthy();
    expect(document.body.textContent).not.toContain('1XX22CS001');
  });

  it('sends nothing about the document over the network', async () => {
    const sent = vi.spyOn(globalThis, 'fetch');
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user);
    await user.click(await screen.findByRole('button', { name: /confirm and save/i }));
    await waitFor(() => {
      expect(peek.results()).toHaveLength(1);
    });

    // Reads of public reference data only: no body, no write method.
    for (const [, init] of sent.mock.calls) {
      expect(init?.body ?? null).toBeNull();
      expect(['GET', undefined]).toContain(init?.method);
    }
    sent.mockRestore();
  });
});

describe('a student on a scheme GradTools has no rules for', () => {
  it('files the result under their own scheme, pins no rules, and invents no grade', async () => {
    setCard(5, ['18CS51  MANAGEMENT AND ENTREPRENEURSHIP  38  52  90  P']);
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories({
      profile: {
        id: asStudentProfileId('p-2018'),
        authUserId: null,
        displayName: 'Test Student',
        usn: null,
        collegeName: null,
        programme: null,
        schemeId: 'vtu-2018',
        branch: null,
        currentSemester: 5,
        createdAt: '',
        updatedAt: '',
      },
    });
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user);
    // Its own scheme's code: read, and not flagged as another scheme's.
    expect(await screen.findByText('18CS51')).toBeTruthy();
    expect(screen.queryByText(/different VTU scheme/i)).toBeNull();
    await user.click(await screen.findByRole('button', { name: /confirm and save/i }));

    const saved = peek.results()[0];
    expect(saved?.schemeId).toBe('vtu-2018');
    expect(saved?.ruleSetId).toBeNull();
    expect(saved?.subjects[0]).toMatchObject({
      subjectCode: '18CS51',
      internal: 38,
      external: 52,
      total: 90,
      resultStatus: 'P',
      gradeLetter: null,
    });
  });
});

describe('the one question a result card cannot answer', () => {
  it('asks about a final exam only for the row that needs it', async () => {
    /*
     * "ASK ONLY WHEN NECESSARY", tested as a negative as much as a positive.
     *
     * A zero external reads identically as "this course has no final exam" and
     * "sat it and scored nothing" (DEC-037), and those have opposite outcomes —
     * so that row genuinely needs a person. A row with marks in the exam does
     * not: the marks prove the exam happened. Asking about both would make the
     * question noise, and noise is what gets clicked through.
     */
    const user = userEvent.setup();
    setCard(4, [
      'BQAS401  ALGORITHMS            46  34  80  P  2026-07-23',
      'BQAS459  MANDATORY COURSE      72   0  72  P  2026-07-23',
    ]);
    renderWith(<ImportPage />, { repositories: createMemoryRepositories().bundle });
    await choose(user);

    expect(await screen.findByRole('region', { name: /Semester 4 review/ })).toBeTruthy();
    const asked = screen.getAllByLabelText(/^final exam/i);
    expect(asked).toHaveLength(1);
  });

  it('carries the answer into the saved record', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    setCard(4, ['BQAS459  MANDATORY COURSE  72  0  72  P  2026-07-23']);
    renderWith(<ImportPage />, { repositories: bundle });
    await choose(user);

    await screen.findByRole('region', { name: /Semester 4 review/ });
    await pick(/^final exam/i, 'No final exam');
    await user.click(screen.getByRole('button', { name: /confirm and save/i }));

    // Answered, so the row is no longer unknown and the semester can be graded.
    expect(peek.results()[0]?.subjects[0]?.hasSee).toBe(false);
  });

  it('leaves the row unknown when the student does not know either', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    setCard(4, ['BQAS459  MANDATORY COURSE  72  0  72  P  2026-07-23']);
    renderWith(<ImportPage />, { repositories: bundle });
    await choose(user);

    await screen.findByRole('region', { name: /Semester 4 review/ });
    await user.click(screen.getByRole('button', { name: /confirm and save/i }));

    // "Not sure" is a real answer and must stay null rather than defaulting to
    // true, which would report a backlog the university never gave.
    expect(peek.results()[0]?.subjects[0]?.hasSee).toBeNull();
  });
});

describe('a semester that already has a result', () => {
  it('is blocked rather than silently replaced', async () => {
    /*
     * ONE SAVED RESULT PER SEMESTER is the existing invariant, and an import
     * must not be the way around it (§18).
     */
    const user = userEvent.setup();
    const { bundle } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user);
    await user.click(await screen.findByRole('button', { name: /confirm and save/i }));

    // The same card again.
    await choose(user);
    expect(await screen.findByText(/already has a saved result/i)).toBeTruthy();
  });
});

/* ---------------------------------------------------------------------- */
/* A supplementary (re-sit) card for a semester that already has a result   */
/* ---------------------------------------------------------------------- */

/*
 * How a re-sit combines with the original is NOT established in this
 * repository (docs/research C10), so nothing here merges or replaces: the saved
 * result is kept exactly as it was, and the second card is refused.
 */
const FULL4: SemesterResult = {
  id: 'full-4',
  profileId: asStudentProfileId('local'),
  semester: 4,
  schemeId: 'vtu-2022',
  ruleSetId: null,
  sgpaAsserted: null,
  subjects: [
    {
      id: 'a',
      subjectCode: 'BQAS401',
      subjectTitle: 'ALGORITHMS',
      internal: 46,
      external: 34,
      total: 80,
      resultStatus: 'P',
    },
    {
      id: 'b',
      subjectCode: 'BQAS402',
      subjectTitle: 'FINANCIAL MANAGEMENT',
      internal: 40,
      external: 12,
      total: 52,
      resultStatus: 'F',
    },
    {
      id: 'c',
      subjectCode: 'BQAS403',
      subjectTitle: 'NETWORKS',
      internal: 40,
      external: 35,
      total: 75,
      resultStatus: 'P',
    },
  ].map((row) => normalizeResultSubject({ ...row, announcedOn: '2026-07-23' })),
  createdAt: '2026-07-24T00:00:00.000Z',
  updatedAt: '2026-07-24T00:00:00.000Z',
};
const RESIT_ROW = ['BQAS402  FINANCIAL MANAGEMENT  40  24  64  P  2027-02-11'];

describe('a one-subject supplementary card', () => {
  it('is refused for a semester with a saved result, which is kept exactly as it was', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories({ results: [FULL4] });
    setCard(4, RESIT_ROW);
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user);

    expect(
      await screen.findByText(/semester 4 already has a saved result, and it is kept as it is/i),
    ).toBeTruthy();
    expect(screen.queryByText(/would replace it/i)).toBeNull();
    expect(
      (screen.getByRole('button', { name: /confirm and save/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(peek.results()).toEqual([FULL4]);
  });

  it('is refused when the card printed no semester and the student picks that one', async () => {
    /*
     * THE HOLE. A chosen semester was never checked against saved results, so
     * this card was saved as a SECOND semester-4 result.
     */
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories({ results: [FULL4] });
    extractions.clear();
    extractions.set('a', {
      lines: cardLines(4, RESIT_ROW).filter((line) => !/^Semester/.test(line.text)),
      hasTextLayer: true,
    });
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user);
    expect(await screen.findByText(/semester not detected/i)).toBeTruthy();
    await pick(/^semester$/i, 'Semester 4');

    expect(
      await screen.findByText(/semester 4 already has a saved result, and it is kept as it is/i),
    ).toBeTruthy();
    const confirm = screen.getByRole('button', { name: /confirm and save/i }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await user.click(confirm);

    expect(peek.results().filter((result) => result.semester === 4)).toHaveLength(1);
    expect(peek.results()).toEqual([FULL4]);
  });

  it('printed for another semester is filed there, never into semester 4 by its code', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories({ results: [FULL4] });
    setCard(5, RESIT_ROW);
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user);
    await user.click(await screen.findByRole('button', { name: /confirm and save/i }));

    expect(peek.results()[0]).toEqual(FULL4);
    expect(peek.results().map((result) => result.semester)).toEqual([4, 5]);
  });
});

describe('the filename', () => {
  it('is shown as text and used for nothing else', async () => {
    // Not identity, not a path, not semester evidence (§22).
    const user = userEvent.setup();
    renderWith(<ImportPage />, { repositories: createMemoryRepositories().bundle });

    await choose(user, '<script>alert(1)</script>.pdf');
    const list = await screen.findByText(/<script>alert\(1\)<\/script>\.pdf/);
    expect(list.textContent).toContain('<script>');
    // Rendered as text: no element was created from it.
    expect(document.querySelector('script')).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* What happens after Confirm                                                 */
/* -------------------------------------------------------------------------- */

/**
 * The reported symptom was "Done freezes". It did not freeze — it finished
 * invisibly. The review stayed fully rendered with the button swapped for a
 * 24px "Saved" pill at the foot of a long form, so the screen after a
 * successful import looked exactly like the screen before it.
 *
 * Worse, `setDone(true)` ran SYNCHRONOUSLY, before the write, and the panel
 * above called `void saveResult(result)` — so the pill appeared whether or not
 * anything reached storage, and a rejected write was swallowed entirely.
 */
describe('confirming an import', () => {
  it('says so, unmistakably, and leaves the review', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user);
    await screen.findByRole('region', { name: /Semester 4 review/ });
    await user.click(screen.getByRole('button', { name: /confirm and save/i }));

    expect(await screen.findAllByText(/Data confirmed and recorded/i)).not.toHaveLength(0);
    expect(peek.results()).toHaveLength(1);

    // And the review is gone, rather than sitting there looking unfinished.
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /confirm and save/i })).toBeNull(),
    );
  });

  it('offers the way on to the saved record', async () => {
    const user = userEvent.setup();
    renderWith(<ImportPage />, { repositories: createMemoryRepositories().bundle });

    await choose(user);
    await screen.findByRole('region', { name: /Semester 4 review/ });
    await user.click(screen.getByRole('button', { name: /confirm and save/i }));

    expect(await screen.findByRole('link', { name: /view results/i })).toBeTruthy();
  });

  it('keeps the review, and everything typed into it, when the write fails', async () => {
    /*
     * THE ONE THING A STUDENT CANNOT GET BACK is the work of reviewing. A
     * failed write used to show "Saved" anyway, because the rejection went into
     * a `void` — the record looked stored, was only in memory, and vanished on
     * the next reload.
     */
    const user = userEvent.setup();
    const { bundle } = createMemoryRepositories();
    const failing = {
      ...bundle,
      results: {
        ...bundle.results,
        upsert: () => Promise.reject(new Error('the disk is full')),
      },
    };
    renderWith(<ImportPage />, { repositories: failing });

    await choose(user);
    await screen.findByRole('region', { name: /Semester 4 review/ });
    await user.click(screen.getByRole('button', { name: /confirm and save/i }));

    expect(await screen.findByText(/could not be recorded/i)).toBeTruthy();
    expect(screen.getByText(/the disk is full/i)).toBeTruthy();
    // The button is back, so it can be retried, and the rows are still there —
    // with everything typed into them, which is what a row opened onto its
    // fields proves.
    expect(screen.getByRole('button', { name: /confirm and save/i })).toBeTruthy();
    await openRow(user);
    expect(screen.getByLabelText(/^Subject code 1$/i)).toBeTruthy();
  });

  it('records one semester however many times Confirm is pressed', async () => {
    /*
     * Disabling the button is not enough on its own: the disable only lands on
     * the render AFTER the first click, so a double click, a held Enter or an
     * impatient retry can all get two writes in first.
     */
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user);
    await screen.findByRole('region', { name: /Semester 4 review/ });

    const confirmButton = screen.getByRole('button', { name: /confirm and save/i });
    await user.tripleClick(confirmButton);
    await screen.findAllByText(/Data confirmed and recorded/i);

    expect(peek.results()).toHaveLength(1);
    expect(peek.results().filter((entry) => entry.semester === 4)).toHaveLength(1);
  });
});

/* -------------------------------------------------------------------------- */
/* The scheme of teaching, which carries the credits                          */
/* -------------------------------------------------------------------------- */

/**
 * THE DOCUMENT THAT UNBLOCKS EVERY OTHER FIGURE.
 *
 * A result card prints no credits and SGPA is credit-weighted, so on a device
 * that has never reached the reference API a card can never be graded. That
 * was the reported bug in one line: four imported semesters, no SGPA, no
 * CGPA, and an analytics page that said "no figures yet".
 *
 * The fixture reproduces the LAYOUT of a scheme — the credits set on their own
 * baseline in the rightmost column — with invented codes. The real document is
 * not in the repository (Phase 7C §7).
 */
describe('importing a scheme of teaching', () => {
  const place = (text: string, x: number, y: number): PlacedText => ({
    text,
    x,
    y,
    width: text.length * 5,
    height: 11,
    page: 1,
  });

  const SCHEME_LINES: ImportLine[] = [
    { text: 'VISVESVARAYA TECHNOLOGICAL UNIVERSITY, BELAGAVI', page: 1 },
    { text: 'Scheme of Teaching and Examinations 2022', page: 1 },
    { text: 'Outcome Based Education (OBE) and Choice Based Credit System (CBCS)', page: 1 },
    { text: 'Sl. No Course Code Course Title Teaching Hours /Week Credits', page: 1 },
    { text: 'IV SEMESTER', page: 1 },
  ];

  const schemeRow = (y: number, code: string, title: string, credits: number): PlacedText[] => [
    place(code, 140, y),
    place(title, 195, y),
    place('TD:CB', 423, y + 7),
    place('100', 750, y + 6),
    place(String(credits), 789, y + 6),
    place('3', 493, y),
    place('0', 526, y),
    place('0', 559, y),
    place('03', 632, y),
    place('50', 670, y),
    place('50', 711, y),
  ];

  beforeEach(() => {
    extractions.clear();
    extractions.set('a', {
      lines: SCHEME_LINES,
      hasTextLayer: true,
      placed: [
        place('B.E. in Invented Studies', 313, 491),
        place('Scheme of Teaching and Examinations 2022', 319, 477),
        place('IV SEMESTER', 56, 435),
        ...schemeRow(322, 'BQQ401', 'Invented Course One', 4),
        ...schemeRow(298, 'BQQ402', 'Invented Course Two', 3),
      ],
    });
  });

  it('routes to the scheme review rather than to the result parser', async () => {
    const user = userEvent.setup();
    renderWith(<ImportPage />, { repositories: createMemoryRepositories().bundle });

    await choose(user, 'scheme.pdf');

    expect(await screen.findByRole('region', { name: 'Scheme review' })).toBeTruthy();
    expect(screen.getByText('Invented Course One')).toBeTruthy();
    expect(screen.getByText(/4 credits/)).toBeTruthy();
    // Nothing is saved before the confirm, here as everywhere.
    expect(screen.getByRole('button', { name: /confirm and save these credits/i })).toBeTruthy();
  });

  it('records the credits as the catalogue’s, and says so unmistakably', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user, 'scheme.pdf');
    await screen.findByRole('region', { name: 'Scheme review' });
    await user.click(screen.getByRole('button', { name: /confirm and save these credits/i }));

    expect(await screen.findAllByText(/Data confirmed and recorded/i)).not.toHaveLength(0);
    await waitFor(() => expect(peek.schemeCourses()).toHaveLength(2));
    expect(peek.schemeCourses().map((course) => [course.code, course.credits])).toEqual([
      ['BQQ401', 4],
      ['BQQ402', 3],
    ]);
  });

  it('does not save the same scheme twice when Confirm is pressed twice', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user, 'scheme.pdf');
    await screen.findByRole('region', { name: 'Scheme review' });
    await user.dblClick(screen.getByRole('button', { name: /confirm and save these credits/i }));
    await screen.findAllByText(/Data confirmed and recorded/i);

    await waitFor(() => expect(peek.schemeCourses()).toHaveLength(2));
  });
});

/* -------------------------------------------------------------------------- */
/* The screens follow the save, with no reload                                */
/* -------------------------------------------------------------------------- */

/**
 * PHASE 7C §19. A student who imports a result and then has to reload the
 * browser to see it has, from where they are sitting, imported nothing.
 *
 * The derived academic state is memoised on the three collections, and
 * `useCollection` updates those optimistically before awaiting storage — so
 * the figures recompute on the same render pass as the save. This asserts that
 * end to end, through the screen, with nothing remounted in between.
 */
/*
 * Import and results are separate routes now: Done on the import page goes to
 * Results. Rendering both under a router keeps the question the same — is the
 * record the student lands on already up to date, with nothing remounted by a
 * reload in between.
 */
function renderImportThenResults() {
  return renderWith(
    <Routes>
      <Route path="/import" element={<ImportPage />} />
      <Route path="/results" element={<ResultsPage />} />
    </Routes>,
    { repositories: createMemoryRepositories().bundle, route: '/import' },
  );
}

async function importAndFinish(user: ReturnType<typeof userEvent.setup>) {
  await choose(user);
  await screen.findByRole('region', { name: /Semester 4 review/ });
  await user.click(screen.getByRole('button', { name: /confirm and save/i }));
  expect(await screen.findAllByText(/Data confirmed and recorded/i)).not.toHaveLength(0);
  await user.click(screen.getByRole('button', { name: /^Done$/ }));
  await screen.findByRole('heading', { name: 'Results', level: 1 });
}

describe('after a save, the figures follow', () => {
  it('recomputes the overview without a reload', async () => {
    const user = userEvent.setup();
    setCard(4);
    renderImportThenResults();
    expect(screen.queryByRole('group', { name: 'CGPA' })).toBeNull();

    await importAndFinish(user);

    /*
     * The fixture's rows carry no credits, so the CGPA says "Unavailable"
     * with its reason — the correct answer, not an empty screen (§4, §5) —
     * while the pass count the card does support is there.
     */
    expect((await screen.findByRole('group', { name: 'Courses passed' })).textContent).toMatch(/2/);
    expect(screen.getByRole('group', { name: 'CGPA' }).textContent).toMatch(/Unavailable/);
  });

  it('leaves the other figures standing when the CGPA cannot be computed', async () => {
    const user = userEvent.setup();
    setCard(4);
    renderImportThenResults();

    await importAndFinish(user);

    expect((await screen.findByRole('group', { name: 'Courses passed' })).textContent).toMatch(/2/);
    // The semester list survives too, because it never needed a CGPA.
    expect(screen.getByRole('radio', { name: /semesters · 1/i })).toBeTruthy();
  });
});

/* ---------------------------------------------------------------------- */
/* A result page saved from the browser, and the "Get VTU Result" link      */
/* ---------------------------------------------------------------------- */

/*
 * The provisional-result page as printed to PDF (Print → Save as PDF, the route
 * the "Get VTU result" guide gives), synthetically filled: no real student.
 */
function vtuPage(semester: number | null, rows: readonly (readonly string[])[]): string[] {
  return [
    'VTU PROVISIONAL RESULTS OF UG / PG EXAMINATION',
    'University Seat Number : 1XX22CS001',
    'Student Name : SYNTHETIC STUDENT',
    ...(semester === null ? [] : [`Semester : ${String(semester)}`]),
    'Subject Code Subject Name Internal Marks External Marks Total Result Announced / Updated on',
    ...rows.map((cells) => cells.join(' ')),
  ];
}

const PAGE_ROWS = [
  ['BQAS401', 'ALGORITHMS', '46', '34', '80', 'P', '2026-07-23'],
  ['BQAS402', 'FINANCIAL MANAGEMENT', '38', '21', '59', 'P', '2026-07-23'],
];

/** Chooses the printed result page, read through the PDF text layer. */
async function chooseResultPage(user: ReturnType<typeof userEvent.setup>, lines: string[]) {
  extractions.clear();
  extractions.set('page', { hasTextLayer: true, lines: lines.map((text) => ({ text, page: 1 })) });
  await choose(user, 'VTU Result.pdf');
}

const confirmButton = () =>
  screen.getByRole('button', { name: /confirm and save/i }) as HTMLButtonElement;

describe('a saved web page', () => {
  it('is refused as an invalid format, and nothing is saved', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user, 'VTU Result.html', 'text/html');

    expect(await screen.findByText('Invalid format.')).toBeTruthy();
    expect(screen.getByText(/VTU Result\.html/)).toBeTruthy();
    expect(peek.results()).toHaveLength(0);
  });
});

describe('a printed result page', () => {
  it('is read, reviewed and saved with its provenance', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await chooseResultPage(user, vtuPage(4, PAGE_ROWS));

    expect(await screen.findByRole('region', { name: /Semester 4 review/ })).toBeTruthy();
    expect(screen.getByText(/Seat number: 1XX22CS001/)).toBeTruthy();
    expect(peek.results()).toHaveLength(0);

    await user.click(confirmButton());

    const saved = peek.results()[0];
    expect(saved?.semester).toBe(4);
    expect(saved?.subjects.map((subject) => [subject.subjectCode, subject.total])).toEqual([
      ['BQAS401', 80],
      ['BQAS402', 59],
    ]);
    expect(saved?.source).toMatchObject({ kind: 'vtu-result-page', sessionId: null });
    expect(saved?.source?.parserVersion).toMatch(/\S/);
  });

  it('with the headings of a result page but no course rows, can never be imported', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await chooseResultPage(user, vtuPage(4, []));

    expect(await screen.findByText(/VTU Result\.pdf/)).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByText(/Checking the file type/i)).toBeNull();
    });
    const button = screen.queryByRole('button', { name: /confirm and save/i });
    expect(button === null || (button as HTMLButtonElement).disabled).toBe(true);
    expect(peek.results()).toHaveLength(0);
  });

  it('saved twice, is refused the second time', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await chooseResultPage(user, vtuPage(4, PAGE_ROWS));
    await user.click(await screen.findByRole('button', { name: /confirm and save/i }));
    await chooseResultPage(user, vtuPage(4, PAGE_ROWS));

    expect(await screen.findByText(/already has a saved result/i)).toBeTruthy();
    expect(peek.results()).toHaveLength(1);
  });
});

describe('a result page printed to PDF', () => {
  it('reads the printed layout through the text-layer path', async () => {
    extractions.clear();
    extractions.set('a', {
      hasTextLayer: true,
      lines: [
        '9/25/26, 10:14 AM VTU Results',
        'VTU PROVISIONAL RESULTS OF UG / PG EXAMINATION',
        'University Seat Number : 1XX22CS001',
        'Student Name : SYNTHETIC STUDENT',
        'Semester : 4',
        'Subject Code Subject Name Internal Marks External Marks Total Result Announced / Updated on',
        'BQAS401 ALGORITHMS 46 34 80 P 2026-07-23',
        'BQAS402 FINANCIAL MANAGEMENT 38 21 59 P 2026-07-23',
        'P -> PASS, F -> FAIL, A -> ABSENT, W -> WITHHELD',
        'https://results.invalid/resultpage.php 1/1',
      ].map((text) => ({ text, page: 1 })),
    });
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle });

    await choose(user, 'VTU Results.pdf');
    expect(await screen.findByText(/Seat number: 1XX22CS001/)).toBeTruthy();
    await user.click(await screen.findByRole('button', { name: /confirm and save/i }));

    expect(peek.results()[0]?.semester).toBe(4);
    expect(peek.results()[0]?.subjects).toHaveLength(2);
  });
});

describe('opened from "Get VTU Result"', () => {
  it('pre-fills the semester only when the card printed none', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle, route: '/import?semester=5' });

    await chooseResultPage(user, vtuPage(null, PAGE_ROWS));

    await waitFor(() => {
      expect(confirmButton().disabled).toBe(false);
    });
    await user.click(confirmButton());
    expect(peek.results()[0]?.semester).toBe(5);
  });

  it('keeps a printed semester, and warns that it is not the one expected', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle, route: '/import?semester=5' });

    await chooseResultPage(user, vtuPage(4, PAGE_ROWS));

    expect(
      await screen.findByText(/prints semester 4, but you opened it for semester 5/i),
    ).toBeTruthy();
    await user.click(confirmButton());
    expect(peek.results()[0]?.semester).toBe(4);
  });

  it('still refuses a pre-filled semester that already has a result', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories({ results: [FULL4] });
    renderWith(<ImportPage />, { repositories: bundle, route: '/import?semester=4' });

    await chooseResultPage(user, vtuPage(null, PAGE_ROWS));

    expect(await screen.findByText(/semester 4 already has a saved result/i)).toBeTruthy();
    expect(confirmButton().disabled).toBe(true);
    expect(peek.results()).toEqual([FULL4]);
  });

  it('ignores a semester outside 1–8 and a session nobody knows', async () => {
    const user = userEvent.setup();
    renderWith(<ImportPage />, {
      repositories: createMemoryRepositories().bundle,
      route: '/import?semester=9&session=made-up',
    });

    await chooseResultPage(user, vtuPage(null, PAGE_ROWS));

    expect(await screen.findByText(/semester not detected/i)).toBeTruthy();
    expect(confirmButton().disabled).toBe(true);
    expect(screen.queryByText(/^From:/)).toBeNull();
  });

  it('names the session and records it on the saved result', async () => {
    const user = userEvent.setup();
    const { bundle, peek } = createMemoryRepositories();
    renderWith(<ImportPage />, { repositories: bundle, route: '/import?session=test-session' });

    await chooseResultPage(user, vtuPage(4, PAGE_ROWS));

    expect(await screen.findByText('From: May–June 2026 — Regular (CBCS)')).toBeTruthy();
    await user.click(confirmButton());
    expect(peek.results()[0]?.source).toMatchObject({
      kind: 'vtu-result-page',
      sessionId: 'test-session',
    });
  });
  it('carries the caution for a session whose label disagrees with its link', async () => {
    const user = userEvent.setup();
    renderWith(<ImportPage />, {
      repositories: createMemoryRepositories().bundle,
      route: '/import?session=flagged-session',
    });
    await chooseResultPage(user, vtuPage(4, PAGE_ROWS));
    expect(
      await screen.findByText(
        'From: May–June 2026 — Regular (Non-CBCS) — Check: listed as Non-CBCS, address suggests CBCS',
      ),
    ).toBeTruthy();
  });
});

describe('the seat number on the card', () => {
  const withUsn = (usn: string | null): StudentProfile =>
    ({
      id: asStudentProfileId('local'),
      authUserId: null,
      displayName: null,
      usn,
      collegeName: null,
      schemeId: 'vtu-2022',
      programme: null,
      branch: null,
      currentSemester: 4,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    }) as StudentProfile;

  it('warns when it is not the profile USN, but never blocks or edits the profile', async () => {
    const user = userEvent.setup();
    const profile = withUsn('1XX22CS099');
    const { bundle, peek } = createMemoryRepositories({ profile });
    renderWith(<ImportPage />, { repositories: bundle });

    await chooseResultPage(user, vtuPage(4, PAGE_ROWS));

    expect(
      await screen.findByText(/This card is for 1XX22CS001, your profile says 1XX22CS099/),
    ).toBeTruthy();
    await user.click(confirmButton());
    expect(peek.results()).toHaveLength(1);
    expect(await bundle.profile.get()).toEqual(profile);
  });

  it('says nothing when they match, however they are cased or spaced', async () => {
    const user = userEvent.setup();
    const { bundle } = createMemoryRepositories({ profile: withUsn(' 1xx22cs001 ') });
    renderWith(<ImportPage />, { repositories: bundle });

    await chooseResultPage(user, vtuPage(4, PAGE_ROWS));

    expect(await screen.findByText(/Seat number: 1XX22CS001/)).toBeTruthy();
    expect(screen.queryByText(/This card is for/)).toBeNull();
  });
});
