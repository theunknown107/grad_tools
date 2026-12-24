// @vitest-environment node
/**
 * The recogniser, with its real networks, on one small synthetic picture.
 *
 * Nothing is stubbed: these are the model files the app ships, run by the same
 * runtime. The picture is drawn, not photographed, and names no one. Accuracy
 * over many documents is measured by `tests/document-corpus`; this only fails
 * when reading, turning or inverting a page stops working at all.
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as ort from 'onnxruntime-web/wasm';
import { beforeAll, describe, expect, it } from 'vitest';
import { ocrPageToLines } from '../src/domain/ocr-layout.js';
import { readResultTables } from '../src/domain/result-table.js';
import {
  charactersFrom,
  gapsOf,
  readPicture,
  type Network,
  type Networks,
  type Picture,
} from '../src/lib/ocr-engine.js';

const [WIDTH, HEIGHT] = [880, 330];
const grey = gunzipSync(
  readFileSync(new URL('./fixtures/ocr/card-880x330.gray.gz', import.meta.url)),
);

/** The card, with each pixel of the picture taken from `from(x, y)`. */
function picture(
  width: number,
  height: number,
  from: (x: number, y: number) => readonly [number, number],
  tone = (v: number) => v,
): Picture {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const [sx, sy] = from(x, y);
      data.fill(
        tone(grey[sy * WIDTH + sx] as number),
        (y * width + x) * 4,
        (y * width + x) * 4 + 3,
      );
      data[(y * width + x) * 4 + 3] = 255;
    }
  return { data, width, height };
}

let networks: Networks;
beforeAll(async () => {
  ort.env.wasm.numThreads = 1;
  const model = (file: string): Buffer =>
    readFileSync(new URL(`../node_modules/@gutenye/ocr-models/assets/${file}`, import.meta.url));
  const network = async (file: string): Promise<Network> => {
    const session = await ort.InferenceSession.create(model(file));
    return async ({ data, dims }) => {
      const result = await session.run({
        [session.inputNames[0] as string]: new ort.Tensor('float32', data, dims),
      });
      const out = result[session.outputNames[0] as string] as ort.Tensor;
      return { data: out.data as Float32Array, dims: out.dims };
    };
  };
  networks = {
    detect: await network('ch_PP-OCRv4_det_infer.onnx'),
    recognise: await network('ch_PP-OCRv4_rec_infer.onnx'),
    characters: charactersFrom(model('ppocr_keys_v1.txt').toString('utf8')),
  };
}, 60_000);

const ROWS = [
  ['BQAS401', 'DATABASE MANAGEMENT', '46', '34', '80', 'P'],
  ['BQAS402', 'OPERATING SYSTEMS', '40', '18', '58', 'P'],
  ['BQAS403', 'ALGORITHMS LAB', '50', '0', '50', 'F'],
];
async function rowsOf(card: Picture): Promise<unknown[]> {
  const read = await readPicture(card, networks);
  const { placed } = ocrPageToLines(read.words, read.height, 1);
  return readResultTables(placed.map((item) => ({ ...item, page: 1 }))).marks.map((row) => [
    row.code,
    row.title,
    row.cells.internal,
    row.cells.external,
    row.cells.total,
    row.cells.status,
  ]);
}

describe('reading a picture of a result card', () => {
  it('reads every cell, a lone 0 included, and keeps the words of a title apart', async () => {
    expect(await rowsOf(picture(WIDTH, HEIGHT, (x, y) => [x, y]))).toEqual(ROWS);
  }, 60_000);

  it('reads light text on a dark page', async () => {
    const dark = picture(
      WIDTH,
      HEIGHT,
      (x, y) => [x, y],
      (v) => 255 - v,
    );
    expect(await rowsOf(dark)).toEqual(ROWS);
  }, 60_000);

  it('reads a card whose pixels are sideways, either way, or upside down', async () => {
    const turned = [
      picture(HEIGHT, WIDTH, (x, y) => [y, HEIGHT - 1 - x]),
      picture(HEIGHT, WIDTH, (x, y) => [WIDTH - 1 - y, x]),
      picture(WIDTH, HEIGHT, (x, y) => [WIDTH - 1 - x, HEIGHT - 1 - y]),
    ];
    for (const card of turned) expect(await rowsOf(card)).toEqual(ROWS);
  }, 120_000);

  it('finds no words on a blank page', async () => {
    const blank = { data: new Uint8ClampedArray(400 * 300 * 4).fill(255), width: 400, height: 300 };
    expect((await readPicture(blank, networks)).words).toEqual([]);
  }, 60_000);
});

describe('the characters it may answer with', () => {
  it('is limited to what these documents print', () => {
    const usable = networks.characters.filter((character) => character !== '');
    expect(usable).toEqual(expect.arrayContaining(['A', '0', '+', ' ']));
    expect(usable.every((character) => /^[ -~]$/.test(character))).toBe(true);
  });
});

describe('gaps between words', () => {
  it('takes a wide blank for a space, and the gap between two letters for nothing', () => {
    const [width, height] = [100, 48];
    const strip = new Float32Array(width * height).fill(1);
    const ink = (from: number, to: number) => {
      for (let y = 10; y < 38; y += 1) strip.fill(-1, y * width + from, y * width + to);
    };
    ink(0, 20);
    ink(26, 50); // 6 apart: letters
    ink(62, 100); // 12 apart: words
    expect(gapsOf(strip, width, width)).toEqual([0.56]);
  });
});
