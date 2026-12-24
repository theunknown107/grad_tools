/**
 * Reading a result card that is a picture, on the student's own device.
 *
 * Authority: docs/12 §12.x · docs/13 §T-03 · M10A.6B §5–§14, §42
 *
 * ---------------------------------------------------------------------------
 * NOTHING LEAVES THE DEVICE, AND NOTHING COMES FROM A CDN
 * ---------------------------------------------------------------------------
 *
 * tesseract.js defaults `workerPath`, `corePath` and `langPath` to jsDelivr.
 * All three are overridden here, because the page making those requests has a
 * student's result card open in it: a third party would learn when a student
 * reads their marks, and the feature would stop working offline. The assets are
 * copied onto our own origin by `scripts/vendor-ocr-assets.mjs`.
 *
 * There is no OCR service, no upload, and no telemetry. The image is decoded,
 * recognised and discarded in this tab.
 *
 * ---------------------------------------------------------------------------
 * ONE WORKER, TERMINATED
 * ---------------------------------------------------------------------------
 *
 * A worker per file would put five copies of a 3.7MB engine and a 2.8MB model
 * into memory on a phone. So recognition is SEQUENTIAL through a single worker,
 * created on first use and terminated when the caller is done — including when
 * the caller is done because the student cancelled (§8, §9, §10).
 *
 * ---------------------------------------------------------------------------
 * WHAT THIS DELIBERATELY DOES NOT DO
 * ---------------------------------------------------------------------------
 *
 * It does not correct, score or interpret. It returns words, boxes and
 * confidences; `ocr-layout.ts` turns those into rows and `result-import.ts`
 * decides what they say. Confidence travels with the words as a reason to look,
 * never as a claim about accuracy (§13).
 */

import { ocrPageToLines, type OcrPageResult, type OcrWord } from '../domain/ocr-layout.js';
import { ENGINE_START_MS, RECOGNITION_MS, withDeadline } from './deadline.js';
import { IMAGE_HEADER_BYTES, decodable, imageDimensions } from './image-header.js';

/** Where `vendor-ocr-assets.mjs` puts the engine, on our own origin. */
const ASSET_BASE = '/ocr';

/** A phone photo is routinely 12-50MP; the file itself is the cheaper guard. */
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

/**
 * The longest edge OCR actually sees.
 *
 * A 12MP photo is ~4000px wide. Recognising it costs several times what 2000px
 * costs and finds no more text: Tesseract wants roughly 30px of glyph height,
 * which a result card reaches long before 4000px. Downscaling below this,
 * though, starts dissolving the small print — which is the marks (§14).
 */
export const MAX_EDGE = 2000;

/**
 * The longest edge a small image is enlarged to on the gated upscale RETRY
 * (result-file.ts), so sub-30px glyphs reach a size Tesseract separates into
 * words. Only images below this are candidates for the retry.
 */
export const UPSCALE_TO = 3000;

/**
 * The most a small image is enlarged, whatever `UPSCALE_TO` asks. A 2.6x blow-up
 * of an already-adequate card destroyed its reading and produced a wrong mark;
 * capping the factor bounds the distortion. The retry's `betterReading` gate is
 * the real safety net, but a tight cap keeps the retry's reading usable.
 */
export const UPSCALE_MAX = 1.5;

/**
 * The smallest longest-edge worth attempting.
 *
 * Under this the digits in a marks column are a few pixels tall and OCR returns
 * confident nonsense. Refusing is better than producing a row a student has to
 * disprove.
 */
export const MIN_EDGE = 600;

export class OcrError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OcrError';
  }
}

/* -------------------------------------------------------------------------- */
/* Decoding                                                                   */
/* -------------------------------------------------------------------------- */

export interface DecodedImage {
  readonly canvas: HTMLCanvasElement;
  readonly width: number;
  readonly height: number;
  /** The source's own size, before any scaling. Reported, not acted on. */
  readonly sourceWidth: number;
  readonly sourceHeight: number;
}

/**
 * A file as a canvas OCR can read, right way up and a sensible size.
 *
 * `createImageBitmap` is used with `imageOrientation: 'from-image'` so a photo
 * carrying EXIF orientation arrives upright (§13). Without it a portrait phone
 * photo reaches OCR on its side, and a rotated table produces no rows at all
 * while looking, in the preview, perfectly correct.
 */
export async function decodeImage(
  blob: Blob,
  options: { readonly upscaleTo?: number } = {},
): Promise<DecodedImage> {
  if (blob.size > MAX_IMAGE_BYTES) {
    throw new OcrError(
      `That image is larger than ${String(MAX_IMAGE_BYTES / 1024 / 1024)}MB. A photo of a result card is normally a few megabytes.`,
    );
  }

  /*
   * THE SIZE IS CHECKED BEFORE THE DECODE, from the header. Decoding allocates
   * width × height × 4 bytes whatever the file size, so a tiny file declaring
   * enormous dimensions would exhaust memory inside the decoder, before any
   * check on the decoded image could run (lib/image-header.ts).
   */
  const size = imageDimensions(
    new Uint8Array(await blob.slice(0, IMAGE_HEADER_BYTES).arrayBuffer()),
  );
  if (size === null) throw new OcrError('This image could not be opened.');
  if (!decodable(size)) {
    throw new OcrError(
      `This image is ${String(size.width)}×${String(size.height)} pixels — too large to read safely on this device. A photo at the camera's normal setting will work.`,
    );
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    throw new OcrError('This image could not be opened.');
  }

  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    if (longest < MIN_EDGE) {
      throw new OcrError(
        `This image is only ${String(bitmap.width)}x${String(bitmap.height)}. Text that small cannot be read reliably — try a larger photo, or enter the result by hand.`,
      );
    }

    /*
     * Downscaled always; upscaled ONLY when the caller opts in with `upscaleTo`.
     * A small, crisp screenshot whose glyphs are below Tesseract's wanted height
     * reads better enlarged — words like "PRINCIPLES OF" stop merging into one
     * token. But blindly upscaling every image is wrong: a 2.6x blow-up of an
     * already-adequate card destroyed its reading and produced a wrong mark. So
     * the caller upscales as a gated RETRY and keeps it only if it reads more
     * (result-file.ts readImageFile), never as the one decode of every image.
     */
    const scale =
      longest > MAX_EDGE
        ? MAX_EDGE / longest
        : options.upscaleTo !== undefined && longest < options.upscaleTo
          ? Math.min(options.upscaleTo / longest, UPSCALE_MAX)
          : 1;
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (context === null) throw new OcrError('This browser could not prepare the image.');

    /*
     * Drawn on WHITE first. A PNG with transparency composites onto black
     * otherwise, and black-on-black is not text to any recogniser.
     */
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);

    return {
      canvas,
      width,
      height,
      sourceWidth: bitmap.width,
      sourceHeight: bitmap.height,
    };
  } finally {
    bitmap.close();
  }
}

/**
 * Greys RGBA pixels IN PLACE and stretches contrast to the ink actually there.
 *
 * DELIBERATELY NOT A THRESHOLD. Binarising a phone photo at a fixed cut point
 * is what destroys the marks column: uneven lighting across a page puts one
 * half of the table below the cut, and those rows vanish entirely rather than
 * arriving misread. A linear stretch between the observed 2nd and 98th
 * percentiles darkens faint print without ever deciding a pixel is background.
 *
 * Tesseract does its own binarisation, and does it locally rather than
 * globally, so the useful thing to hand it is a clean grey — not a decision.
 *
 * Returns whether the stretch was applied. A flat image is left grey but
 * unstretched: there is nothing to stretch, and the divisor would be near zero.
 */
export function stretchGrey(pixels: Uint8ClampedArray | number[]): boolean {
  const histogram = new Uint32Array(256);

  for (let i = 0; i < pixels.length; i += 4) {
    // Rec. 601 luma: the green channel carries most of the perceived detail.
    const grey =
      ((pixels[i] as number) * 299 +
        (pixels[i + 1] as number) * 587 +
        (pixels[i + 2] as number) * 114) /
      1000;
    const level = Math.round(grey);
    histogram[level] = (histogram[level] as number) + 1;
    pixels[i] = level;
    pixels[i + 1] = level;
    pixels[i + 2] = level;
  }

  const cut = Math.floor((pixels.length / 4) * 0.02);

  /*
   * `<=` rather than `<`, so an EMPTY level is always stepped over. On a small
   * or uniform image `cut` rounds to zero, and a strict comparison would leave
   * the ends at 0 and 255 — reporting a full-range image where there is none,
   * and stretching a flat one into black-and-white speckle.
   */
  let low = 0;
  let seen = 0;
  while (low < 255 && seen + (histogram[low] as number) <= cut) {
    seen += histogram[low] as number;
    low += 1;
  }

  let high = 255;
  seen = 0;
  while (high > 0 && seen + (histogram[high] as number) <= cut) {
    seen += histogram[high] as number;
    high -= 1;
  }

  /*
   * Nothing to stretch. Leaving it grey beats dividing by ~0, which would blow
   * the page out to pure black and white — exactly the threshold this avoids.
   */
  if (high - low < 32) return false;

  const span = high - low;
  for (let i = 0; i < pixels.length; i += 4) {
    const stretched = Math.max(
      0,
      Math.min(255, Math.round((((pixels[i] as number) - low) * 255) / span)),
    );
    pixels[i] = stretched;
    pixels[i + 1] = stretched;
    pixels[i + 2] = stretched;
  }
  return true;
}

/** `stretchGrey`, applied to a canvas. */
export function normalizeContrast(canvas: HTMLCanvasElement): void {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) return;

  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  stretchGrey(image.data);
  context.putImageData(image, 0, 0);
}

/**
 * Paints out a table's ruling IN PLACE, leaving the print. Returns whether
 * there was any.
 *
 * MEASURED: on clean, sharp pictures of a ruled result table the engine read
 * the heading perfectly and every row as noise. It takes the borders for part
 * of the letters, and with them the size of the print. Without the borders the
 * same pictures read.
 *
 * A border is an unbroken dark run far longer than any stroke of a letter, so
 * only such runs go, with the softened pixel either side of them. Nothing is
 * decided about any other pixel. Expects pixels already greyed and stretched.
 */
export function eraseRules(
  pixels: Uint8ClampedArray | number[],
  width: number,
  height: number,
): boolean {
  const longest = Math.max(40, Math.round(Math.max(width, height) / 40));
  const dark = new Uint8Array(width * height);
  for (let i = 0; i < dark.length; i += 1) dark[i] = (pixels[i * 4] as number) < 200 ? 1 : 0;

  let found = false;
  const erase = (x: number, y: number): void => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const at = (y * width + x) * 4;
    pixels[at] = 255;
    pixels[at + 1] = 255;
    pixels[at + 2] = 255;
  };
  const scan = (lines: number, length: number, across: boolean): void => {
    for (let line = 0; line < lines; line += 1) {
      let run = 0;
      for (let step = 0; step <= length; step += 1) {
        const ink = step < length && dark[across ? line * width + step : step * width + line] === 1;
        if (ink) {
          run += 1;
          continue;
        }
        if (run >= longest) {
          found = true;
          for (let back = step - run; back < step; back += 1)
            for (let side = -1; side <= 1; side += 1)
              if (across) erase(back, line + side);
              else erase(line + side, back);
        }
        run = 0;
      }
    }
  };
  scan(height, width, true);
  scan(width, height, false);
  return found;
}

/**
 * A NEW canvas holding `source` turned clockwise by `quarterTurns` × 90° (M2.2).
 *
 * `source` is never touched: the turn is drawn into a fresh canvas, so the
 * caller's decoded image stays as it was. Width and height swap on an odd number
 * of turns, and everything the engine later reports — word boxes included — is
 * in the turned canvas's coordinates, which is the page the parser should see.
 * Returns null when the browser cannot provide a 2D context.
 */
export function turnCanvas(
  source: HTMLCanvasElement,
  quarterTurns: 1 | 2 | 3,
): HTMLCanvasElement | null {
  const turned = document.createElement('canvas');
  const sideways = quarterTurns % 2 === 1;
  turned.width = sideways ? source.height : source.width;
  turned.height = sideways ? source.width : source.height;
  const context = turned.getContext('2d');
  if (context === null) return null;
  context.translate(turned.width / 2, turned.height / 2);
  context.rotate((quarterTurns * Math.PI) / 2);
  context.drawImage(source, -source.width / 2, -source.height / 2);
  return turned;
}

/* -------------------------------------------------------------------------- */
/* The engine                                                                 */
/* -------------------------------------------------------------------------- */

interface TesseractWord {
  readonly text?: unknown;
  readonly confidence?: unknown;
  readonly bbox?: unknown;
}

function toWord(raw: TesseractWord): OcrWord | null {
  const text = typeof raw.text === 'string' ? raw.text : '';
  const box = raw.bbox as Record<string, unknown> | undefined;
  if (box === undefined) return null;

  const numbers = ['x0', 'y0', 'x1', 'y1'].map((key) => Number(box[key]));
  if (numbers.some((value) => !Number.isFinite(value))) return null;
  const [x0, y0, x1, y1] = numbers as [number, number, number, number];

  return {
    text,
    bbox: { x0, y0, x1, y1 },
    confidence: Number.isFinite(Number(raw.confidence)) ? Number(raw.confidence) : 0,
  };
}

export interface OcrSession {
  /**
   * Recognises one canvas. Sequential: calls queue behind one another.
   *
   * `sparse` switches the engine from its default page segmentation to
   * SPARSE_TEXT. Measured on a real college timetable: the default finds a
   * dense ruled table's rows to be nothing at all, and the subject dictionary
   * — the only place the grid's initials are defined — came back EMPTY. In
   * sparse mode it came back with seven of its eight rows.
   *
   * It is not the default because it is worse where the default is right: on
   * the same real result cards, sparse mode dropped a nine-row card to four and
   * produced one INCORRECT mark. So the caller asks for it, and only for the
   * document that needs it (M10A.8.1 §7, §11).
   */
  recognize(
    canvas: HTMLCanvasElement,
    page?: number,
    options?: { readonly sparse?: boolean },
  ): Promise<OcrPageResult>;
  /**
   * Always call this. A worker left running holds the engine in memory.
   * Anything still waiting on the worker is rejected, so no caller is left
   * awaiting a worker that no longer exists.
   */
  close(): Promise<void>;
  /** True once closed — by the caller, or because a pass ran out of time. */
  readonly closed: boolean;
}

/**
 * Starts the OCR engine, with every asset served from our own origin.
 *
 * The import is dynamic so a student who never imports a picture never
 * downloads the engine: it is a separate chunk, and the ~6.5MB of worker, core
 * and model is fetched on first use and then cached by the browser (§7).
 */
/**
 * Runs `create` and returns every Web Worker it constructed synchronously.
 * `Worker` is restored before this returns, whatever `create` does.
 */
export function captureWorkers<T>(create: () => T): { result: T; workers: Worker[] } {
  const workers: Worker[] = [];
  const Original = globalThis.Worker;
  if (typeof Original !== 'function') return { result: create(), workers };
  globalThis.Worker = class extends Original {
    constructor(...args: ConstructorParameters<typeof Worker>) {
      super(...args);
      workers.push(this);
    }
  };
  try {
    return { result: create(), workers };
  } finally {
    globalThis.Worker = Original;
  }
}

export async function startOcr(): Promise<OcrSession> {
  const { createWorker } = await import('tesseract.js');

  /*
   * FAIL FAST, BECAUSE tesseract.js WILL NOT. `createWorker` settles only
   * through its load → loadLanguage → initialize chain, which ends in
   * `.catch(() => {})`: a failure to load the model or initialise the engine is
   * swallowed and the promise never settles. The one place such a failure
   * surfaces is `errorHandler` — so during start-up it rejects the start.
   * (Its argument can carry engine output; it is never logged or shown.)
   */
  let failStart: (error: OcrError) => void = () => undefined;
  const startFailed = new Promise<never>((_, reject) => {
    failStart = reject;
  });
  startFailed.catch(() => undefined);

  /*
   * WE OWN THE WORKER FROM THE MOMENT IT EXISTS.
   *
   * A start that fails never hands back the object that could terminate it,
   * so a failed attempt used to leave an idle Web Worker — engine and model in
   * memory — alive until the page closed. `createWorker` constructs its Worker
   * synchronously, before its first `await` (tesseract.js 7,
   * src/createWorker.js → spawnWorker), so it is captured at construction:
   * `Worker` is swapped for a recording subclass for exactly the duration of
   * that synchronous call and restored in `finally`. JavaScript is single-
   * threaded, so nothing else can construct a Worker in that window.
   */
  const spawned = captureWorkers(() =>
    createWorker('eng', 1, {
      /*
       * All three, explicitly. Any one left unset silently reaches jsDelivr,
       * and the request would carry the fact that a student is reading a result
       * card to a third party (§5).
       */
      workerPath: `${ASSET_BASE}/worker.min.js`,
      corePath: ASSET_BASE,
      langPath: ASSET_BASE,
      // Uncompressed: an APK cannot hold a `.gz` asset under its own name
      // (scripts/vendor-ocr-assets.mjs explains the device failure).
      gzip: false,
      // Nothing is logged: the callback would otherwise carry document text.
      logger: () => undefined,
      errorHandler: () => {
        failStart(
          new OcrError(
            'The text recogniser could not start. You can still enter this result by hand.',
          ),
        );
      },
    }),
  );
  const starting = spawned.result;

  let worker: Awaited<typeof starting>;
  try {
    worker = await withDeadline(
      Promise.race([starting, startFailed]),
      ENGINE_START_MS,
      () =>
        new OcrError(
          'The text recogniser did not start on this device. Try again, or enter this result by hand.',
        ),
    );
  } catch (cause) {
    // Failed, or timed out: the worker is terminated now, not when the page closes.
    for (const raw of spawned.workers) raw.terminate();
    // And a start that finishes after we gave up must not leave its worker behind.
    void starting.then((late) => late.terminate()).catch(() => undefined);
    if (cause instanceof OcrError) throw cause;
    throw new OcrError(
      'The text recogniser could not start. You can still enter this result by hand.',
    );
  }

  let closed = false;
  /* Sequential by construction: each call awaits the previous one's turn. */
  let queue: Promise<unknown> = Promise.resolve();
  /* Every caller still waiting, so closing can release them. */
  const waiting = new Set<(error: Error) => void>();

  const session: OcrSession = {
    get closed() {
      return closed;
    },

    async recognize(canvas, page = 1, options = {}) {
      if (closed) throw new OcrError('This import was cancelled.');

      const turn = queue.then(async () => {
        if (closed) throw new OcrError('This import was cancelled.');
        /*
         * Set per call, and set BOTH ways round: the engine keeps whatever it
         * was last told, so a sparse pass would otherwise leak into the next
         * document in the same batch.
         *
         * THE DPI HINT IS ONLY FOR THE SPARSE PASS. It was added to silence
         * "Estimating resolution as 185", which sparse mode prints to the
         * console on every page — and it turned out to change what the engine
         * READS: on a real result card it gained a row and produced one
         * incorrect total. Silencing a log must not alter a student's marks, so
         * the hint goes only where the noise is, on the path result cards never
         * take.
         */
        await worker.setParameters(
          options.sparse === true
            ? ({ tessedit_pageseg_mode: '11', user_defined_dpi: '300' } as never)
            : /*
               * SIX, not three. tesseract.js never sets this, so what applies
               * otherwise is Tesseract's own default of SINGLE_BLOCK — and
               * setting AUTO instead, which looked like the harmless choice,
               * changed what the engine read on a real result card. Restoring
               * the mode after a sparse pass has to restore the mode that was
               * actually there.
               */
              ({ tessedit_pageseg_mode: '6' } as never),
        );
        const { data } = await worker.recognize(canvas, {}, { blocks: true });

        /*
         * Words come from the block tree. Tesseract also returns a flat `text`,
         * but that is reading order with no coordinates — and reading order is
         * exactly what cannot rebuild a table.
         */
        const words: OcrWord[] = [];
        for (const block of data.blocks ?? []) {
          for (const paragraph of block.paragraphs ?? []) {
            for (const line of paragraph.lines ?? []) {
              for (const word of line.words ?? []) {
                const mapped = toWord(word as TesseractWord);
                if (mapped !== null) words.push(mapped);
              }
            }
          }
        }

        return ocrPageToLines(words, canvas.height, page);
      });

      queue = turn.catch(() => undefined);

      let release: (error: Error) => void = () => undefined;
      const released = new Promise<never>((_, reject) => {
        release = reject;
      });
      waiting.add(release);
      try {
        return await withDeadline(Promise.race([turn, released]), RECOGNITION_MS, () => {
          /*
           * A pass that never returns means the worker is gone or wedged. It is
           * terminated rather than trusted with the next page.
           */
          // After this error has settled the race, so it is the one reported.
          queueMicrotask(() => void session.close());
          return new OcrError(
            'Reading this page took too long on this device. Try again, or try a smaller or clearer copy of the document.',
          );
        });
      } finally {
        waiting.delete(release);
      }
    },

    async close() {
      if (closed) return;
      closed = true;
      for (const release of waiting) release(new OcrError('This import was cancelled.'));
      waiting.clear();
      // Awaited so the worker is gone before the caller moves on; a terminate
      // that is merely started can outlive the screen that owned it.
      await worker.terminate().catch(() => undefined);
    },
  };
  return session;
}
