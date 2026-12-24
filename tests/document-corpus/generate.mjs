/**
 * Draws the corpus with Chromium and writes it with its ground truth.
 *
 *   CHANNEL=chrome node tests/document-corpus/generate.mjs [out-dir]
 *
 * Default out-dir: .qa/document-corpus (gitignored). Images are byte-identical
 * between runs on one machine and browser; PDFs differ only in their dates.
 */
import { chromium } from '@playwright/test';
import { Buffer } from 'node:buffer';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { scannedPdf } from '../lib/documents.mjs';
import { CORPUS, truthOf } from './corpus.mjs';

const OUT = resolve(process.argv[2] ?? '.qa/document-corpus');

/* In the page: damage a clean render the way a scanner or a phone would. */
const DAMAGE = async ({ url, turn = 0, blur = 0, noise = 0, resize = 1, mime = 'image/png' }) => {
  const image = document.createElement('img');
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  const sideways = Math.abs(turn) === 90;
  const [w, h] = [Math.round(image.width * resize), Math.round(image.height * resize)];
  canvas.width = sideways ? h : w;
  canvas.height = sideways ? w : h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (blur) ctx.filter = `blur(${String(blur)}px)`;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turn * Math.PI) / 180);
  ctx.drawImage(image, -w / 2, -h / 2, w, h);
  if (noise) {
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let seed = 7; // fixed, so a run can be compared with the last one
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const shift = (seed / 2147483647 - 0.5) * 2 * noise;
      for (let c = 0; c < 3; c += 1) pixels.data[i + c] += shift;
    }
    ctx.putImageData(pixels, 0, 0);
  }
  return { url: canvas.toDataURL(mime, 0.85), width: canvas.width, height: canvas.height };
};

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.CHANNEL });
const bench = await browser.newPage();
const truth = {};
for (const [name, doc] of Object.entries(CORPUS)) {
  const { as, html, width = 1000, scale = 1, turn, blur, noise, resize } = doc;
  const view = await browser.newPage({
    viewport: { width, height: 700 },
    deviceScaleFactor: scale,
  });
  await view.setContent(html);
  let bytes;
  let extension = 'pdf';
  if (as === 'pdf') bytes = await view.pdf({ format: 'A4', printBackground: true });
  else {
    const png = await view.screenshot({ fullPage: true });
    const mime = as === 'scan' ? 'image/jpeg' : (doc.mime ?? 'image/png');
    const drawn = await bench.evaluate(DAMAGE, {
      ...{ turn, blur, noise, resize, mime },
      url: `data:image/png;base64,${png.toString('base64')}`,
    });
    bytes = Buffer.from(drawn.url.split(',')[1], 'base64');
    if (as === 'scan') bytes = scannedPdf(bytes, drawn.width, drawn.height);
    else extension = mime === 'image/jpeg' ? 'jpg' : 'png';
  }
  await view.close();
  await writeFile(join(OUT, `${name}.${extension}`), bytes);
  truth[name] = { file: `${name}.${extension}`, ...truthOf(doc) };
}
await browser.close();
await writeFile(join(OUT, 'ground-truth.json'), `${JSON.stringify(truth, null, 1)}\n`);
console.log(`${String(Object.keys(truth).length)} documents in ${OUT}`);
