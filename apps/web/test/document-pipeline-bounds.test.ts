/**
 * The import pipeline always ends, and ends clean.
 *
 * On a real phone the screen stayed at "Reading your document…" forever: the
 * OCR engine lives in a Web Worker, and a worker the WebView kills sends no
 * error, so the promise waiting on it never settled. These tests pin the
 * bounds that make every stage terminate, the teardown that follows, and the
 * content check that decides which decoder a file gets.
 *
 * SYNTHETIC CONTENT ONLY.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OcrReply, OcrRequest } from '../src/lib/ocr-worker.js';
import { ENGINE_START_MS, RECOGNITION_MS, withDeadline } from '../src/lib/deadline.js';

/* -- A stand-in worker that can be made to hang ---------------------------- */

const engine = {
  startHangs: false,
  /** A network file is missing: the worker answers that it failed. */
  modelMissing: false,
  /** The device killed the worker while it was reading. */
  crashes: false,
  recognizeHangs: false,
  asked: [] as OcrRequest[],
  spawned: 0,
  terminated: 0,
};

/* jsdom has no Worker; this one answers as `ocr-worker.ts` does. */
class FakeWorker {
  onmessage: ((event: { data: OcrReply }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    engine.spawned += 1;
  }
  postMessage(request: OcrRequest): void {
    engine.asked.push(request);
    const starting = 'start' in request;
    if (starting ? engine.startHangs : engine.recognizeHangs) return;
    queueMicrotask(() => {
      if (!starting && engine.crashes) this.onerror?.();
      else if (!starting)
        this.onmessage?.({ data: { reading: { words: [], width: 10, height: 10 } } });
      else this.onmessage?.({ data: engine.modelMissing ? { failed: true } : { ready: true } });
    });
  }
  terminate(): void {
    engine.terminated += 1;
  }
}
Object.defineProperty(globalThis, 'Worker', {
  value: FakeWorker,
  writable: true,
  configurable: true,
});

const { startOcr, OcrError } = await import('../src/lib/ocr.js');
const { sniffKind } = await import('../src/lib/result-file.js');

const canvas = {
  width: 10,
  height: 10,
  getContext: () => ({
    getImageData: () => ({ data: new Uint8ClampedArray(400), width: 10, height: 10 }),
  }),
} as unknown as HTMLCanvasElement;

beforeEach(() => {
  Object.assign(engine, {
    startHangs: false,
    modelMissing: false,
    crashes: false,
    recognizeHangs: false,
    asked: [],
    spawned: 0,
    terminated: 0,
  });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('withDeadline', () => {
  it('passes a result through and leaves no timer behind', async () => {
    vi.useFakeTimers();
    await expect(withDeadline(Promise.resolve(7), 1000, () => new Error('late'))).resolves.toBe(7);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('turns a promise that never settles into an error', async () => {
    vi.useFakeTimers();
    const pending = withDeadline(new Promise(() => undefined), 1000, () => new Error('late'));
    const outcome = expect(pending).rejects.toThrow('late');
    await vi.advanceTimersByTimeAsync(1000);
    await outcome;
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('the OCR engine', () => {
  it('fails at once when a network cannot load, and ends the worker', async () => {
    // The physical-device failure: no timer is advanced, so only the error path can end this.
    engine.modelMissing = true;
    await expect(startOcr()).rejects.toThrow(/could not start/);
    expect(engine).toMatchObject({ spawned: 1, terminated: 1 });
  });

  it('gives up on an engine that never starts, and ends the worker', async () => {
    vi.useFakeTimers();
    engine.startHangs = true;
    const outcome = expect(startOcr()).rejects.toThrow(/did not start on this device/);
    await vi.advanceTimersByTimeAsync(ENGINE_START_MS);
    await outcome;
    expect(engine.terminated).toBe(1);
  });

  it('ends the worker when the import is cancelled while the engine is still starting', async () => {
    engine.startHangs = true;
    const stop = new AbortController();
    const outcome = expect(startOcr(stop.signal)).rejects.toThrow(/cancelled/);
    stop.abort();
    await outcome;
    expect(engine).toMatchObject({ spawned: 1, terminated: 1 });
  });

  it('starts exactly one worker, from our own origin, and ends it when closed', async () => {
    const session = await startOcr();
    expect(engine).toMatchObject({ spawned: 1, terminated: 0, asked: [{ start: '/ocr' }] });
    await session.close();
    expect(engine.terminated).toBe(1);
  });

  it('gives up on a page that never comes back, and tears the worker down', async () => {
    vi.useFakeTimers();
    engine.recognizeHangs = true;
    const session = await startOcr();
    const outcome = expect(session.recognize(canvas)).rejects.toThrow(/took too long/);
    await vi.advanceTimersByTimeAsync(RECOGNITION_MS);
    await outcome;
    await vi.runAllTimersAsync();

    expect(session.closed).toBe(true);
    expect(engine.terminated).toBeGreaterThan(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('says so when the worker dies while reading, and does not use it again', async () => {
    engine.crashes = true;
    const session = await startOcr();
    await expect(session.recognize(canvas)).rejects.toThrow(/could not be read on this device/);
    expect(session.closed).toBe(true);
  });

  it('releases a page still waiting when the import is cancelled', async () => {
    engine.recognizeHangs = true;
    const session = await startOcr();
    const reading = session.recognize(canvas);
    await vi.waitFor(() => expect(engine.asked).toHaveLength(2));
    await session.close();

    await expect(reading).rejects.toBeInstanceOf(OcrError);
    await expect(reading).rejects.toThrow(/cancelled/);
    expect(engine.terminated).toBe(1);
    await expect(session.recognize(canvas)).rejects.toThrow(/cancelled/);
  });
});

describe('what a file is, from its own bytes', () => {
  const file = (bytes: BlobPart, name: string, type = ''): File =>
    new File([bytes], name, { type });
  const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  it('reads an Android photo with no name extension and no type as a photo', async () => {
    await expect(sniffKind(file(JPEG, '1dfa240a-2c09-4526-92d5-a7cb9bd4dd00'))).resolves.toBe(
      'image',
    );
  });

  it('believes the bytes over the name and the declared type', async () => {
    await expect(sniffKind(file('%PDF-1.7\n', 'card.jpg', 'image/jpeg'))).resolves.toBe('pdf');
    await expect(sniffKind(file(PNG, 'page.html', 'text/html'))).resolves.toBe('image');
  });

  it('finds a PDF header that is not at the very start', async () => {
    await expect(sniffKind(file(`${' '.repeat(200)}%PDF-1.4`, 'x.pdf'))).resolves.toBe('pdf');
  });

  it('refuses a file that only claims to be a PDF', async () => {
    await expect(
      sniffKind(file('Name: Test Student', 'result.pdf', 'application/pdf')),
    ).resolves.toBe('unsupported');
  });

  it('refuses a saved web page and a text file: only images, PDF, DOCX and XLSX are read', async () => {
    await expect(sniffKind(file('<html></html>', 'r.html', 'text/html'))).resolves.toBe(
      'unsupported',
    );
    await expect(sniffKind(file('<html></html>', 'r.txt', 'text/plain'))).resolves.toBe(
      'unsupported',
    );
  });
});
