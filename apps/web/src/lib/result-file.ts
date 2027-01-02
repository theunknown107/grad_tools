/**
 * One dropped file, as lines a result parser can read.
 *
 * Authority: docs/specs/12 §12.x · M10A.6B §11, §15, §16, §17, §37
 *
 * ---------------------------------------------------------------------------
 * TEXT IS PREFERRED OVER RECOGNITION, ALWAYS
 * ---------------------------------------------------------------------------
 *
 * A PDF with a text layer already contains the exact characters the university
 * printed. Rendering it to a picture and recognising that picture would swap
 * certainty for a guess, so OCR is reached ONLY when extraction comes back with
 * no text at all — a scan, or a photo saved as a PDF (§15).
 *
 * ---------------------------------------------------------------------------
 * WHERE A READING CAME FROM TRAVELS WITH IT
 * ---------------------------------------------------------------------------
 *
 * The review screen has to be able to say "these figures were recognised from a
 * picture" rather than presenting them the way it presents extracted text. The
 * two are not equally reliable and the screen must not imply that they are, so
 * `source` and the confidence summary are part of the result rather than
 * something the caller infers (§13, §42).
 *
 * Confidence is a REASON TO LOOK, never a claim of accuracy. A confidently
 * misread digit is exactly as wrong as an unconfident one.
 */

import { isWorthReviewing, type OcrPageResult } from '../domain/ocr-layout.js';
import type { ImportLine } from '../domain/result-import.js';
import { decodeImage, OcrError } from './ocr.js';
import { extractPdfLines, renderPdfPage, PdfReadError, type PlacedText } from './pdf-text.js';
import { PDF_READ_MS, withDeadline } from './deadline.js';

/** pdf.js runs in a worker; one that dies silently must not hang the import. */
const pdfTimedOut = (): Error =>
  new PdfReadError(
    'Reading this PDF took too long on this device. Try again, or try another copy of the document.',
  );

/** How the lines were obtained. Shown to the student, not just logged. */
export type ReadSource = 'text' | 'ocr';

/**
 * Where a reading came from, kept for the record — never presented as a claim of
 * academic correctness. A parser extracting text cleanly says nothing about
 * whether the marks it read are the marks the university awarded.
 */
export interface ReadProvenance {
  /** The extraction engine, e.g. `officeparser`, `pdfjs`, `builtin`. */
  readonly engine: string;
  readonly engineVersion: string;
  /** The source format as a short label, e.g. `docx`, `pdf`, `csv`. */
  readonly format: string;
  /** How the text was obtained, e.g. `text-extraction`, `ocr`, `text`. */
  readonly mode: string;
}

export interface FileReading {
  readonly lines: readonly ImportLine[];
  /**
   * The same text, still positioned.
   *
   * Lines answer "what does this row say"; a timetable needs "which column is
   * this in" as well, and joining words into lines has already discarded that
   * (M10A.8 §8).
   */
  readonly placed: readonly PlacedText[];
  readonly source: ReadSource;
  readonly pageCount: number;
  /** OCR only, and null when nothing was recognised. Never shown as accuracy. */
  readonly meanConfidence: number | null;
  readonly lowConfidenceWords: number;
  /** Where this reading came from. Optional; the PDF/image/HTML paths omit it. */
  readonly provenance?: ReadProvenance;
}

/**
 * Recognises one canvas. Supplied by the caller, which owns the worker.
 *
 * Injected rather than imported so the engine is started ONCE for a batch and
 * torn down when the batch ends — and so this module can be tested without one.
 */
export type Recognize = (canvas: HTMLCanvasElement, page: number) => Promise<OcrPageResult>;

/**
 * A scan is at most this many pages before OCR is refused.
 *
 * Recognition costs seconds per page on a phone. A twenty-page scan is not a
 * result card, and grinding through it would look like a hang (§16, §44).
 */
export const MAX_OCR_PAGES = 4;

/*
 * THE UPLOAD ALLOW-LIST: images (JPEG, PNG, WebP), PDF, Word (DOCX) and Excel
 * (XLSX). Everything else is refused as an invalid format, including HTML,
 * text exports, PowerPoint, OpenDocument, RTF and legacy binary XLS (which the
 * bundled office reader cannot open).
 */
export type FileKind = 'pdf' | 'image' | 'office' | 'unsupported';

/** The one message every refusal shows. */
export const INVALID_FORMAT_MESSAGE =
  'Invalid format. GradTools accepts images (JPG, PNG, WebP), PDF, Word (DOCX) and Excel (XLSX) files.';

/** Word and Excel, routed to officeParser, which then validates the container. */
const OFFICE_EXT = /\.(docx|xlsx)$/;
const OFFICE_MIME = new Set([
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

/** What kind of file this is, by type first and extension second. */
export function fileKind(file: File): FileKind {
  const type = file.type.toLowerCase();
  if (type === 'application/pdf') return 'pdf';
  if (type === 'image/jpeg' || type === 'image/png' || type === 'image/webp') return 'image';
  if (OFFICE_MIME.has(type)) return 'office';

  /*
   * Some Android file pickers hand over an empty type. The extension is a weak
   * signal, so it is used only to CHOOSE A DECODER — never as evidence about
   * the contents, which the decoder itself establishes. For Office/ODF that
   * decoder is officeParser, which reads the magic bytes and validates the
   * container, so a mislabelled extension is caught there and refused cleanly.
   */
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf')) return 'pdf';
  if (/\.(jpe?g|png|webp)$/.test(name)) return 'image';
  if (OFFICE_EXT.test(name)) return 'office';
  return 'unsupported';
}

/**
 * What a file IS, from its first bytes — not from its name or declared type.
 *
 * A name and a MIME type are claims the file makes about itself. Android's
 * pickers routinely hand over a photo named only by a UUID, with or without a
 * type, and a renamed file can claim anything. The signature decides which
 * decoder runs; the decoder itself still refuses content it cannot parse.
 * Every accepted format has a signature, so a file with none is refused.
 */
export async function sniffKind(file: File): Promise<ReturnType<typeof fileKind>> {
  // The PDF header may sit anywhere in the first kilobyte (ISO 32000 §7.5.2).
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const starts = (...bytes: number[]): boolean => bytes.every((byte, at) => head[at] === byte);
  const ascii = (from: number, text: string): boolean =>
    [...text].every((char, at) => head[from + at] === char.charCodeAt(0));

  if (new TextDecoder('latin1').decode(head).includes('%PDF-')) return 'pdf';
  if (starts(0xff, 0xd8, 0xff)) return 'image';
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image';
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'image';
  // A ZIP is accepted only as Word or Excel: PowerPoint and OpenDocument are ZIPs
  // too, so the declared type or name must say DOCX/XLSX, and officeParser then
  // validates the real type from the bytes.
  if (starts(0x50, 0x4b, 0x03, 0x04)) return fileKind(file) === 'office' ? 'office' : 'unsupported';
  // No accepted signature matched: refused, whatever the name or type claims.
  return 'unsupported';
}

/** The message shown when a page produced too little to be worth reviewing. */
const UNREADABLE =
  'The text on this could not be made out. A sharper, straighter photo in better light may work — or enter this result by hand.';

function summarise(pages: readonly OcrPageResult[], pageCount: number): FileReading {
  const words = pages.reduce((sum, page) => sum + page.wordCount, 0);
  const weighted = pages.reduce(
    (sum, page) => sum + (page.meanConfidence ?? 0) * page.wordCount,
    0,
  );

  return {
    lines: pages.flatMap((page) => page.lines),
    placed: pages.flatMap((page, index) =>
      page.placed.map((item) => ({ ...item, page: index + 1 })),
    ),
    source: 'ocr',
    pageCount,
    // Weighted by word count: a page with three words must not drag the mean
    // about as much as a full one.
    meanConfidence: words === 0 ? null : weighted / words,
    lowConfidenceWords: pages.reduce((sum, page) => sum + page.lowConfidenceWords, 0),
  };
}

/**
 * A photograph or screenshot of a document.
 *
 * Read once. The recogniser copes by itself with faint print, table borders,
 * dark screens and pages on their side; the passes that used to try each of
 * those in turn went with the recogniser that needed them. Refused rather than
 * half-read when the page yields too little: a handful of junk words presented
 * as a result manufactures rows the student has to disprove.
 */
export async function readImageFile(file: File, recognize: Recognize): Promise<FileReading> {
  const page = await recognize((await decodeImage(file)).canvas, 1);
  if (!isWorthReviewing(page)) throw new OcrError(UNREADABLE);
  return summarise([page], 1);
}

/**
 * A PDF: its own text where it has some, recognition of its pages where it does
 * not.
 *
 * `recognize` may be null, which is the honest answer for a scan when no engine
 * is available — the caller is told the file needs OCR rather than handed an
 * empty result that reads as a parse failure.
 */
export async function readPdfFile(
  data: ArrayBuffer,
  recognize: Recognize | null,
  /** Called as each scanned page starts being recognised — real progress, never estimated. */
  onPage?: (page: number, total: number) => void,
): Promise<FileReading> {
  /*
   * A COPY PER READ. pdf.js transfers the array it is given to its worker,
   * which DETACHES the buffer — so a document read once for its text and then
   * rendered for OCR would find an empty buffer the second time, and report a
   * scan as unreadable. One copy of a few hundred kilobytes is the cheap side
   * of that trade.
   */
  const extraction = await withDeadline(extractPdfLines(data.slice(0)), PDF_READ_MS, pdfTimedOut);
  if (extraction.hasTextLayer) {
    return {
      lines: extraction.lines,
      placed: extraction.placed,
      source: 'text',
      pageCount: extraction.pageCount,
      meanConfidence: null,
      lowConfidenceWords: 0,
    };
  }

  if (recognize === null) {
    throw new PdfReadError(
      'This PDF has no selectable text, so it is a scan or a photo, and text recognition is not available here. Enter this result by hand.',
    );
  }

  if (extraction.pageCount > MAX_OCR_PAGES) {
    throw new PdfReadError(
      `This scan is ${String(extraction.pageCount)} pages. GradTools reads up to ${String(MAX_OCR_PAGES)} scanned pages — split out the result card, or enter it by hand.`,
    );
  }

  /*
   * ONE PAGE AT A TIME, rendered and recognised before the next is rendered. A
   * canvas at this size is several megabytes, and holding four of them open on
   * a phone to save a little wall-clock time is the trade that gets the tab
   * killed instead (§16).
   */
  const pages: OcrPageResult[] = [];
  for (let number = 1; number <= extraction.pageCount; number += 1) {
    onPage?.(number, extraction.pageCount);
    const canvas = await withDeadline(
      renderPdfPage(data.slice(0), number),
      PDF_READ_MS,
      pdfTimedOut,
    );
    pages.push(await recognize(canvas, number));
    // Releasing the backing store now, rather than waiting for the collector to
    // notice, is what keeps peak memory at one page instead of all of them.
    canvas.width = 0;
    canvas.height = 0;
  }

  if (!pages.some(isWorthReviewing)) throw new OcrError(UNREADABLE);
  return summarise(pages, extraction.pageCount);
}

/* -------------------------------------------------------------------------- */
/* A saved web page                                                           */
/* -------------------------------------------------------------------------- */

/** A saved result page is tens of kilobytes; anything this size is not one. */
export const MAX_HTML_BYTES = 5 * 1024 * 1024;

export class HtmlReadError extends Error {}

/** Elements whose text is never page content. */
const SKIPPED = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'IFRAME', 'OBJECT']);

/** Elements that end a line of text. Everything else is inline. */
const BLOCKS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'BR',
  'CAPTION',
  'DD',
  'DIV',
  'DL',
  'DT',
  'FIELDSET',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'FORM',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'TABLE',
  'TBODY',
  'TD',
  'TFOOT',
  'TH',
  'THEAD',
  'UL',
]);

/**
 * A table row, in either of the shapes a result page uses: a real `<tr>`, or
 * the `divTableRow` / `role="row"` divs the VTU page lays its marks out with.
 *
 * A row that CONTAINS another row is a layout wrapper, not a data row, and is
 * walked like any other block — flattening it would fuse a whole page into one
 * line.
 */
function isRow(element: Element): boolean {
  const shaped =
    element.tagName === 'TR' ||
    element.getAttribute('role') === 'row' ||
    /tablerow/i.test(element.getAttribute('class') ?? '');
  return (
    shaped &&
    element.querySelector('tr, [role="row"], [class*="ableRow"], [class*="ablerow"]') === null
  );
}

const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();

/**
 * A saved result page (Save page as → HTML), as lines.
 *
 * PARSED, NEVER RENDERED. `DOMParser` builds an inert document: its scripts do
 * not run, its event handlers never fire, and its images, styles and frames are
 * never fetched — the page is read as text on this device and nothing it
 * references is contacted.
 *
 * Each table row becomes ONE line, its cells joined by spaces, which is exactly
 * the shape `parseResultCard` reads from a PDF's text layer: code, title,
 * marks, status, date. Other block text becomes a line of its own, so the
 * headings (`University Seat Number`, `Semester : 4`) arrive as they do there.
 */
export async function readHtmlFile(file: File): Promise<FileReading> {
  if (file.size > MAX_HTML_BYTES) {
    throw new HtmlReadError(
      'This web page is too large to be a saved result page. Save the result page itself (Save page as → HTML only), or print it to a PDF.',
    );
  }
  const document = new DOMParser().parseFromString(await file.text(), 'text/html');

  const lines: string[] = [];
  let pending = '';
  const flush = (): void => {
    const text = squash(pending);
    if (text !== '') lines.push(text);
    pending = '';
  };
  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      pending += node.textContent ?? '';
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    if (SKIPPED.has(element.tagName)) return;
    if (isRow(element)) {
      flush();
      const cells = [...element.children]
        .filter((cell) => !SKIPPED.has(cell.tagName))
        .map((cell) => squash(cell.textContent ?? ''))
        .filter((text) => text !== '');
      if (cells.length > 0) lines.push(cells.join(' '));
      return;
    }
    const block = BLOCKS.has(element.tagName);
    if (block) flush();
    element.childNodes.forEach(walk);
    if (block) flush();
  };
  if (document.body !== null) walk(document.body);
  flush();

  return {
    lines: lines.map((text) => ({ text, page: 1 })),
    placed: [],
    source: 'text',
    pageCount: 1,
    meanConfidence: null,
    lowConfidenceWords: 0,
  };
}
