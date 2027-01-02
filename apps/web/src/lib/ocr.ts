/**
 * Reading a document that is a picture, on the student's own device.
 *
 * Authority: docs/specs/12 §12.x · docs/specs/13 §T-03 · M10A.6B §5–§14, §42 ·
 * docs/architecture/DOCUMENT_PROCESSING_ENGINE_DECISION.md
 *
 * NOTHING LEAVES THE DEVICE, AND NOTHING COMES FROM A CDN. The page doing this
 * has a student's marks open in it. The two PP-OCRv4 networks and the runtime
 * are served from this origin (`scripts/vendor-ocr-assets.mjs`), the picture is
 * decoded, recognised and discarded in this tab, and there is no upload and no
 * telemetry.
 *
 * ONE WORKER, TERMINATED. The networks and their working memory are a few
 * hundred megabytes at most, so there is one worker, pictures go through it one
 * at a time, and it ends when the caller is done, including when the student
 * cancelled (§8, §9, §10).
 *
 * It does not correct or interpret. `ocr-engine.ts` returns words, boxes and
 * confidences, `ocr-layout.ts` makes rows of them, and the parsers decide what
 * they say.
 */

import { del } from 'idb-keyval';
import { ocrPageToLines, type OcrPageResult } from '../domain/ocr-layout.js';
import { ENGINE_START_MS, RECOGNITION_MS, withDeadline } from './deadline.js';
import { IMAGE_HEADER_BYTES, decodable, imageDimensions } from './image-header.js';
import type { OcrReply, OcrRequest } from './ocr-worker.js';

/** Where `vendor-ocr-assets.mjs` puts the engine, on our own origin. */
const ASSET_BASE = '/ocr';

/** A phone photo is routinely 12-50MP; the file itself is the cheaper guard. */
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

/**
 * The longest edge OCR actually sees.
 *
 * A 12MP photo is ~4000px wide. Every line is brought to 48px high before it is
 * read, which print on a result card reaches long before 4000px. Downscaling
 * below this, though, starts dissolving the small print — which is the marks
 * (§14).
 */
export const MAX_EDGE = 2000;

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
export async function decodeImage(blob: Blob): Promise<DecodedImage> {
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

    const scale = Math.min(1, MAX_EDGE / longest);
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

/* -------------------------------------------------------------------------- */
/* The engine                                                                 */
/* -------------------------------------------------------------------------- */

export interface OcrSession {
  /** Recognises one canvas. Sequential: calls queue behind one another. */
  recognize(
    canvas: HTMLCanvasElement,
    page?: number,
    onLines?: (done: number, total: number) => void,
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

const COULD_NOT_START =
  'The text recogniser could not start. You can still enter this result by hand.';

/**
 * Starts the recogniser. The worker, its networks and the runtime are separate
 * files fetched on first use, so a student who never imports a picture never
 * downloads them (§7). Aborting ends the worker whatever it is doing, including
 * while it is still starting, when there is no session to close yet.
 */
export async function startOcr(signal?: AbortSignal): Promise<OcrSession> {
  /* The recogniser before this one left its 5 MB language file in IndexedDB. */
  void (async () => del('./eng.traineddata'))().catch(() => undefined);
  const worker = new Worker(new URL('./ocr-worker.ts', import.meta.url), { type: 'module' });
  let closed = false;
  /* Every caller still waiting, so closing can release them. */
  const waiting = new Set<(error: Error) => void>();

  const close = (): Promise<void> => {
    closed = true;
    worker.terminate();
    for (const release of waiting) release(new OcrError('This import was cancelled.'));
    waiting.clear();
    return Promise.resolve();
  };

  signal?.addEventListener('abort', () => void close(), { once: true });

  /**
   * One question, one answer. `late` is the deadline's message: a worker the
   * device kills never answers and fires no error, and one that has not
   * answered in time is ended rather than trusted with the next page.
   */
  const ask = async (
    request: OcrRequest,
    transfer: Transferable[],
    ms: number,
    late: string,
    onLines?: (done: number, total: number) => void,
  ): Promise<OcrReply> => {
    let release: (error: Error) => void = () => undefined;
    const answer = new Promise<OcrReply>((resolve, reject) => {
      release = reject;
      worker.onmessage = (event: MessageEvent<OcrReply>) => {
        if ('lines' in event.data) onLines?.(event.data.lines.done, event.data.lines.total);
        else resolve(event.data);
      };
      worker.onerror = () => {
        resolve({ failed: true });
      };
      worker.postMessage(request, transfer);
    });
    waiting.add(release);
    try {
      return await withDeadline(answer, ms, () => {
        // After this error has settled the race, so it is the one reported.
        queueMicrotask(() => void close());
        return new OcrError(late);
      });
    } finally {
      waiting.delete(release);
    }
  };

  const started = await ask(
    { start: ASSET_BASE },
    [],
    ENGINE_START_MS,
    'The text recogniser did not start on this device. Try again, or enter this result by hand.',
  );
  if (closed) throw new OcrError('This import was cancelled.');
  if (!('ready' in started)) {
    await close();
    throw new OcrError(COULD_NOT_START);
  }

  /* Sequential by construction: each call awaits the previous one's turn. */
  let queue: Promise<unknown> = Promise.resolve();
  return {
    get closed() {
      return closed;
    },
    recognize(canvas, page = 1, onLines) {
      const turn = queue.then(async () => {
        if (closed) throw new OcrError('This import was cancelled.');
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (context === null) throw new OcrError('This browser could not prepare the image.');
        const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
        const reply = await ask(
          { picture: { data, width, height } },
          [data.buffer],
          RECOGNITION_MS,
          'Reading this page took too long on this device. Try again, or try a smaller or clearer copy of the document.',
          onLines,
        );
        if (!('reading' in reply)) {
          await close();
          throw new OcrError(
            'The text on this page could not be read on this device. Try again, or enter this result by hand.',
          );
        }
        return ocrPageToLines(reply.reading.words, reply.reading.height, page);
      });
      queue = turn.catch(() => undefined);
      return turn;
    },
    close,
  };
}
