/**
 * Finding and reading printed text in a picture: PaddleOCR's PP-OCRv4 networks,
 * run by ONNX Runtime on the student's own device.
 *
 * Authority: docs/architecture/DOCUMENT_PROCESSING_ENGINE_DECISION.md
 *
 * Two networks. The DETECTOR marks every pixel that belongs to a line of text;
 * the RECOGNISER reads one line at a time. Everything between them, which is
 * this file, is arithmetic on pixels: it runs in a worker (ocr-worker.ts) and
 * touches no DOM, so a test can run it in Node with the real networks.
 *
 * It reports what it saw and how sure it was. It corrects nothing.
 */

import type { OcrWord } from '../domain/ocr-layout.js';

/** RGBA pixels, as a canvas gives them. */
export interface Picture {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

interface Tensor {
  readonly data: Float32Array;
  readonly dims: readonly number[];
}

/** One network: numbers in, numbers out. ONNX Runtime in the app. */
export type Network = (input: Tensor) => Promise<Tensor>;

export interface Networks {
  readonly detect: Network;
  readonly recognise: Network;
  /** What each recogniser class stands for: '' for blank and for unused ones. */
  readonly characters: readonly string[];
}

export interface EngineReading {
  readonly words: readonly OcrWord[];
  /** The size of the page the word boxes are in, after any turning. */
  readonly width: number;
  readonly height: number;
}

/** The recogniser's fixed line height, and the width it was trained to expect. */
const LINE_HEIGHT = 48;
const LINE_WIDTH = 320;
/**
 * The longest edge the detector sees. Larger finds no more lines on a page of
 * A4 and costs its square; a smaller one starts to miss single digits.
 */
const DETECT_EDGE = 1280;
/** Lines read together. */
const BATCH = 6;
/** A pixel is text above this; a region is kept if its pixels average over KEEP. */
const TEXT = 0.3;
const KEEP = 0.5;
/**
 * The networks were trained mostly on Chinese, which has no spaces, and leave
 * most of them out of English. Between two letters they still give a real space
 * some weight, and this much is enough to call it one.
 */
const SPACE = 0.08;
/**
 * A blank strip at least this wide, in a line 48 high, parts two words.
 * Measured on printed titles: letters stand 0 to 8 apart, words 9 to 18.
 */
const WORD_GAP = 9;

/**
 * The recogniser's classes, from its published list: class 0 is "no character",
 * the list follows, and the last class is the space.
 *
 * ONLY WHAT A VTU DOCUMENT PRINTS IS KEPT. The list holds 6,623 characters,
 * nearly all Chinese; a smudged `1` must be read as the most likely LATIN
 * character, never as a stroke of a Chinese one.
 */
export function charactersFrom(list: string): string[] {
  const printed = list
    .replace(/\r/g, '')
    .split('\n')
    .slice(0, 6623)
    .map((character) => (/^[!-~]$/.test(character) ? character : ''));
  return ['', ...printed, ' '];
}

/* ------------------------------------------------------------------ pixels */

const luma = (data: Uint8ClampedArray, at: number): number =>
  ((data[at] as number) * 299 + (data[at + 1] as number) * 587 + (data[at + 2] as number) * 114) /
  1000;

/** The picture with light text on dark made dark on light, as it is on paper. */
export function onLight(picture: Picture): Picture {
  const levels = new Uint32Array(256);
  for (let i = 0; i < picture.data.length; i += 4) {
    const level = Math.round(luma(picture.data, i));
    levels[level] = (levels[level] as number) + 1;
  }
  let middle = 0;
  for (let seen = 0; middle < 255; middle += 1) {
    seen += levels[middle] as number;
    if (seen > picture.data.length / 8) break;
  }
  if (middle >= 110) return picture;
  const data = picture.data.map((value, at) => (at % 4 === 3 ? 255 : 255 - value));
  return { ...picture, data };
}

/** The picture turned clockwise by whole quarters. */
export function quarterTurned(picture: Picture, quarters: 1 | 2 | 3): Picture {
  const { width, height } = picture;
  const [w, h] = quarters === 2 ? [width, height] : [height, width];
  const from = new Uint32Array(picture.data.buffer, picture.data.byteOffset, width * height);
  const to = new Uint32Array(w * h);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [tx, ty] =
        quarters === 1
          ? [height - 1 - y, x]
          : quarters === 2
            ? [width - 1 - x, height - 1 - y]
            : [y, width - 1 - x];
      to[ty * w + tx] = from[y * width + x] as number;
    }
  }
  return { data: new Uint8ClampedArray(to.buffer), width: w, height: h };
}

/**
 * Writes one resampled strip of the picture into `out` as the networks want it:
 * blue, green and red planes, -1 to 1. `at` maps an output pixel to the picture.
 */
function resample(
  picture: Picture,
  out: Float32Array,
  offset: number,
  plane: { readonly width: number; readonly height: number; readonly stride: number },
  at: (x: number, y: number) => readonly [number, number],
): void {
  const { data, width, height } = picture;
  const size = plane.stride * plane.height;
  for (let y = 0; y < plane.height; y += 1) {
    for (let x = 0; x < plane.width; x += 1) {
      const [px, py] = at(x + 0.5, y + 0.5);
      const sx = Math.min(width - 1, Math.max(0, px - 0.5));
      const sy = Math.min(height - 1, Math.max(0, py - 0.5));
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const right = x0 + 1 < width ? 4 : 0;
      const down = y0 + 1 < height ? width * 4 : 0;
      const fx = sx - x0;
      const fy = sy - y0;
      const first = (y0 * width + x0) * 4;
      for (let c = 0; c < 3; c += 1) {
        const p = first + 2 - c;
        const top = (data[p] as number) * (1 - fx) + (data[p + right] as number) * fx;
        const bottom =
          (data[p + down] as number) * (1 - fx) + (data[p + down + right] as number) * fx;
        out[offset + c * size + y * plane.stride + x] = (top * (1 - fy) + bottom * fy) / 127.5 - 1;
      }
    }
  }
}

/* --------------------------------------------------------------- detection */

/** One line of text in the picture: a box that may lean. */
export interface Region {
  readonly cx: number;
  readonly cy: number;
  readonly width: number;
  readonly height: number;
  /** Rise over run of the line it is printed on. */
  readonly slope: number;
}

/** The detector's map of text pixels, as boxes in the map's own pixels. */
export function regionsOf(map: Float32Array, width: number, height: number): Region[] {
  const seen = new Uint8Array(width * height);
  const regions: Region[] = [];
  const stack: number[] = [];
  for (let start = 0; start < map.length; start += 1) {
    if (seen[start] === 1 || (map[start] as number) <= TEXT) continue;
    const pixels: number[] = [];
    seen[start] = 1;
    stack.push(start);
    while (stack.length > 0) {
      const at = stack.pop() as number;
      pixels.push(at);
      const x = at % width;
      for (let dy = -width; dy <= width; dy += width) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const next = at + dy + dx;
          if (next < 0 || next >= map.length || x + dx < 0 || x + dx >= width) continue;
          if (seen[next] === 1 || (map[next] as number) <= TEXT) continue;
          seen[next] = 1;
          stack.push(next);
        }
      }
    }
    if (pixels.length < 10) continue;

    let [weight, mx, my] = [0, 0, 0];
    for (const at of pixels) {
      weight += map[at] as number;
      mx += at % width;
      my += Math.floor(at / width);
    }
    if (weight / pixels.length < KEEP) continue;
    mx /= pixels.length;
    my /= pixels.length;
    let [xx, xy] = [0, 0];
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const at of pixels) {
      const dx = (at % width) - mx;
      const dy = Math.floor(at / width) - my;
      xx += dx * dx;
      xy += dx * dy;
      left = Math.min(left, dx);
      right = Math.max(right, dx);
      top = Math.min(top, dy);
      bottom = Math.max(bottom, dy);
    }
    /* Only a box long enough to have a direction is given one. */
    const lean = right - left > 3 * (bottom - top) && xx > 0 ? xy / xx : 0;
    if (lean !== 0) {
      [top, bottom] = [Infinity, -Infinity];
      for (const at of pixels) {
        const off = Math.floor(at / width) - my - lean * ((at % width) - mx);
        top = Math.min(top, off);
        bottom = Math.max(bottom, off);
      }
    }
    const w = right - left + 1;
    const h = bottom - top + 1;
    if (Math.min(w, h) < 3) continue;
    /* The detector is trained to mark the CORE of a line; this gives back its edge. */
    const edge = (w * h * 1.6) / (2 * (w + h));
    const middle = (left + right) / 2;
    regions.push({
      cx: mx + middle + 0.5,
      cy: my + (top + bottom) / 2 + lean * middle + 0.5,
      width: w + 2 * edge,
      height: h + 2 * edge,
      slope: lean,
    });
  }
  return regions;
}

/**
 * Boxes that overlap along one line are pieces of one word: `BQA`, `S`, `402`.
 * Read apart they are three wrong words, and a course code read so loses its row.
 */
export function joined(regions: readonly Region[]): Region[] {
  const whole: Region[] = [];
  for (const next of [...regions].sort((a, b) => a.cx - a.width / 2 - (b.cx - b.width / 2))) {
    const at = whole.findIndex((r) => {
      const small = Math.min(r.height, next.height);
      const overlap = r.cx + r.width / 2 - (next.cx - next.width / 2);
      return (
        small > 0.4 * Math.max(r.height, next.height) &&
        overlap > 0 &&
        Math.abs(r.cy + r.slope * (next.cx - r.cx) - next.cy) < 0.3 * small
      );
    });
    const piece = whole[at];
    if (piece === undefined) {
      whole.push(next);
      continue;
    }
    const left = Math.min(piece.cx - piece.width / 2, next.cx - next.width / 2);
    const right = Math.max(piece.cx + piece.width / 2, next.cx + next.width / 2);
    const main = piece.width > next.width ? piece : next;
    const cx = (left + right) / 2;
    whole[at] = {
      cx,
      cy: main.cy + main.slope * (cx - main.cx),
      width: right - left,
      height: Math.max(piece.height, next.height),
      slope: main.slope,
    };
  }
  return whole;
}

async function detect(picture: Picture, networks: Networks, longest: number): Promise<Region[]> {
  const scale = longest / Math.max(picture.width, picture.height);
  const width = Math.max(32, Math.round((picture.width * scale) / 32) * 32);
  const height = Math.max(32, Math.round((picture.height * scale) / 32) * 32);
  const kx = picture.width / width;
  const ky = picture.height / height;
  const input = new Float32Array(3 * width * height);
  resample(picture, input, 0, { width, height, stride: width }, (x, y) => [x * kx, y * ky]);
  const { data } = await networks.detect({ data: input, dims: [1, 3, height, width] });
  return joined(regionsOf(data, width, height)).map((region) => ({
    cx: region.cx * kx,
    cy: region.cy * ky,
    width: region.width * kx,
    height: region.height * ky,
    slope: (region.slope * ky) / kx,
  }));
}

/* ------------------------------------------------------------- recognition */

interface Letter {
  readonly text: string;
  /** Where along the line it was seen, 0 to 1. */
  readonly at: number;
  readonly confidence: number;
}

/**
 * The recogniser's answer for one line, as characters and where they stand.
 *
 * It answers for each narrow slice of the line: a character, or "nothing here".
 * Repeats of one character are that character still going by; a repeat after a
 * "nothing" is a second one.
 */
export function lettersOf(
  scores: Float32Array,
  slices: number,
  characters: readonly string[],
  usable: readonly number[],
): Letter[] {
  const letters: Letter[] = [];
  const classes = characters.length;
  const space = classes - 1;
  let previous = 0;
  let gap = 0;
  for (let slice = 0; slice < slices; slice += 1) {
    const row = slice * classes;
    let best = 0;
    for (const index of usable)
      if ((scores[row + index] as number) > (scores[row + best] as number)) best = index;
    if (best === 0) {
      gap = Math.max(gap, scores[row + space] as number);
    } else if (best !== previous) {
      const at = (slice + 0.5) / slices;
      if (gap > SPACE && best !== space && letters.length > 0 && letters.at(-1)?.text !== ' ')
        letters.push({ text: ' ', at, confidence: 1 });
      letters.push({
        text: characters[best] as string,
        at,
        confidence: scores[row + best] as number,
      });
      gap = 0;
    }
    previous = best;
  }
  return letters;
}

/**
 * The middles of the wide blank gaps in a line, 0 to 1 along its strip.
 *
 * In print the gap between words is several times the gap between letters, and
 * it is there in the pixels even where the recogniser said nothing about it.
 */
export function gapsOf(strip: Float32Array, width: number, stride: number): number[] {
  /* Tall enough to see the foot of an L and the bar of a T, clear of a table's borders. */
  const [top, bottom] = [LINE_HEIGHT / 6, (5 * LINE_HEIGHT) / 6];
  let [dark, light] = [1, -1];
  for (let y = top; y < bottom; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = strip[y * stride + x] as number;
      dark = Math.min(dark, value);
      light = Math.max(light, value);
    }
  }
  const ink = light - 0.35 * (light - dark);
  const gaps: number[] = [];
  let run = 0;
  for (let x = 0; x <= width; x += 1) {
    let blank = x < width;
    for (let y = top; blank && y < bottom; y += 1) blank = (strip[y * stride + x] as number) > ink;
    if (blank) run += 1;
    else {
      if (run >= WORD_GAP) gaps.push((x - run / 2) / width);
      run = 0;
    }
  }
  return gaps;
}

/** The letters with a space wherever a wide gap lies between two of them. */
function spaced(letters: readonly Letter[], gaps: readonly number[]): Letter[] {
  return letters.flatMap((letter, index) => {
    const before = letters[index - 1];
    const words =
      before !== undefined &&
      /[A-Za-z&,)-]/.test(before.text) &&
      /[A-Za-z&(-]/.test(letter.text) &&
      gaps.some((gap) => gap > before.at && gap < letter.at);
    return words ? [{ text: ' ', at: letter.at, confidence: 1 }, letter] : [letter];
  });
}

/** A read line as words, each with the box its letters stand in. */
function wordsOf(region: Region, letters: readonly Letter[]): OcrWord[] {
  const words: OcrWord[] = [];
  const seen = letters.filter((letter) => letter.text !== ' ').length;
  if (seen === 0) return words;
  const left = region.cx - region.width / 2;
  const half = region.width / letters.length / 2;
  let run: Letter[] = [];
  const flush = (): void => {
    const [first, last] = [run[0], run.at(-1)];
    if (first === undefined || last === undefined) return;
    const x0 = Math.max(left, left + first.at * region.width - half);
    const x1 = Math.min(left + region.width, left + last.at * region.width + half);
    const cy = region.cy + region.slope * ((x0 + x1) / 2 - region.cx);
    words.push({
      text: run.map((letter) => letter.text).join(''),
      bbox: { x0, y0: cy - region.height / 2, x1, y1: cy + region.height / 2 },
      confidence: (100 * run.reduce((sum, letter) => sum + letter.confidence, 0)) / run.length,
    });
    run = [];
  };
  for (const letter of letters) {
    if (letter.text === ' ') flush();
    else run.push(letter);
  }
  flush();
  return words;
}

/** Lines of text read so far, of how many were found. Counted, never estimated. */
export type OnLines = (done: number, total: number) => void;

async function read(
  picture: Picture,
  regions: readonly Region[],
  networks: Networks,
  onLines?: OnLines,
): Promise<OcrWord[]> {
  const usable = networks.characters.flatMap((character, at) =>
    character === '' && at !== 0 ? [] : [at],
  );
  /* Lines of like length go together, so little of a batch is padding. */
  const order = [...regions].sort((a, b) => a.width / a.height - b.width / b.height);
  const words: OcrWord[] = [];
  for (let from = 0; from < order.length; from += BATCH) {
    onLines?.(from, order.length);
    const batch = order.slice(from, from + BATCH);
    const widths = batch.map((region) =>
      Math.max(8, Math.ceil((LINE_HEIGHT * region.width) / region.height)),
    );
    const stride = Math.ceil(Math.max(LINE_WIDTH, ...widths) / 8) * 8;
    const each = 3 * LINE_HEIGHT * stride;
    const input = new Float32Array(each * batch.length);
    batch.forEach((region, index) => {
      const width = widths[index] as number;
      const kx = region.width / width;
      const ky = region.height / LINE_HEIGHT;
      resample(picture, input, index * each, { width, height: LINE_HEIGHT, stride }, (x, y) => {
        const dx = x * kx - region.width / 2;
        return [region.cx + dx, region.cy + region.slope * dx + y * ky - region.height / 2];
      });
    });
    const { data, dims } = await networks.recognise({
      data: input,
      dims: [batch.length, 3, LINE_HEIGHT, stride],
    });
    const [, slices = 0, classes = 0] = dims;
    batch.forEach((region, index) => {
      const all = lettersOf(
        data.subarray(index * slices * classes, (index + 1) * slices * classes),
        slices,
        networks.characters,
        usable,
      );
      /* Positions are along the padded strip; the line is only its left part. */
      const reach = (widths[index] as number) / stride;
      const placed = all.map((letter) => ({ ...letter, at: Math.min(1, letter.at / reach) }));
      const strip = input.subarray(index * each, (index + 1) * each);
      words.push(
        ...wordsOf(region, spaced(placed, gapsOf(strip, widths[index] as number, stride))),
      );
    });
  }
  return words;
}

/* -------------------------------------------------------------- whole page */

const certainty = (words: readonly OcrWord[]): number =>
  words.length === 0 ? 0 : words.reduce((sum, w) => sum + w.confidence, 0) / words.length;

/** How surely the longest few lines read: enough to tell which way up a page is. */
async function legibility(picture: Picture, regions: readonly Region[], networks: Networks) {
  const longest = [...regions].sort((a, b) => b.width - a.width).slice(0, BATCH);
  return certainty(await read(picture, longest, networks));
}

/**
 * Every word on the page, the right way up.
 *
 * A page photographed sideways or upside down is turned first, in its pixels:
 * the detector marks its lines standing on end, and the recogniser says which
 * of the two ways round is legible.
 */
export async function readPicture(
  input: Picture,
  networks: Networks,
  onLines?: OnLines,
): Promise<EngineReading> {
  let picture = onLight(input);
  const longest = DETECT_EDGE;
  let regions = await detect(picture, networks, longest);
  const big = regions.filter(
    (r) => Math.max(r.width, r.height) > 2.5 * Math.min(r.width, r.height),
  );
  if (big.filter((r) => r.height > r.width).length > big.length / 2) {
    let best = -1;
    const original = picture;
    for (const quarters of [3, 1] as const) {
      const turned = quarterTurned(original, quarters);
      const found = await detect(turned, networks, longest);
      const legible = await legibility(turned, found, networks);
      if (legible > best) [best, picture, regions] = [legible, turned, found];
    }
  }
  let words = await read(picture, regions, networks, onLines);
  if (words.length > 0 && certainty(words) < 60) {
    const turned = quarterTurned(picture, 2);
    const again = await read(turned, await detect(turned, networks, longest), networks);
    if (certainty(again) > certainty(words) + 15) [picture, words] = [turned, again];
  }
  return { words, width: picture.width, height: picture.height };
}
