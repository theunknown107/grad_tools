/**
 * Documents photographed, against what their own PDFs say.
 *
 *   CHANNEL=chrome node tests/document-corpus/photos.mjs
 *   REAL='a.pdf;b.pdf' ... reads your own instead; prints counts, never values
 *
 * A PDF's text layer says exactly what is printed, so the same page drawn,
 * blurred, tilted and shrunk must be read the same way. Two made-up timetables
 * by default (results have their own corpus); any timetable or result card of
 * your own with REAL, which stays on this machine.
 *
 * `right` is timetable hours, or result rows with every mark and the result
 * exact. `other` is what was read and is not in the PDF; for a result, how many
 * of those carried no warning follows it.
 */
import { performance } from 'node:perf_hooks';
import { chromium } from '@playwright/test';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { timetablePdf } from '../lib/documents.mjs';

const PORT = Number(process.env.PORT ?? 4345);
const ORIGIN = `http://127.0.0.1:${String(PORT)}`;
const WEB = resolve('apps/web');

/* Every subject, name and room is made up. */
const SUBJECTS = [
  ['DAA', 'BQS401', 'Design and Analysis of Algorithms', 'Dr. A. Sample'],
  ['MC', 'BQS402', 'Microcontrollers', 'Prof. B. Sample'],
  ['DBMS', 'BQS403', 'Database Management Systems', 'Prof. C. Sample'],
  ['DMS', 'BQS405A', 'Discrete Mathematical Structures', 'Dr. D. Sample'],
  ['BIO', 'BQOK407', 'Biology for Engineers', 'Prof. E. Sample'],
];
const HOURS = ['9:00-9:55', '9:55-10:50', '11:05-12:00', '12:00-12:55', '1:45-2:40', '2:40-3:35'];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const html = `<style>body{font:15px Arial;margin:24px}table{border-collapse:collapse;width:100%;margin:12px 0}
td,th{border:1px solid #333;padding:7px 5px;text-align:center}h3{text-align:center;margin:4px}</style>
<h3>Sample Institute of Technology</h3><h3>CLASS TIME TABLE - ODD SEMESTER 2026-27</h3>
<p>Semester : 4 &nbsp; Section : A &nbsp; w.e.f. 01/09/2026</p>
<table><tr><th>Day / Time</th>${HOURS.map((h) => `<th>${h}</th>`).join('')}</tr>
${DAYS.map((d, i) => `<tr><td>${d}</td>${HOURS.map((_, h) => `<td>${i === 5 && h > 3 ? '' : SUBJECTS[(i * 2 + h) % 5][0]}</td>`).join('')}</tr>`).join('')}</table>
<table><tr><th>Subject Code</th><th>Abbreviation</th><th>Subject Title</th><th>Faculty</th></tr>
${SUBJECTS.map(([a, c, t, f]) => `<tr><td>${c}</td><td>${a}</td><td>${t}</td><td>${f}</td></tr>`).join('')}</table>`;

const VARIANTS = {
  clean: {},
  photo: { turn: 1.2, blur: 0.8, noise: 14, mime: 'image/jpeg' },
  small: { resize: 0.6 },
  sideways: { turn: 90, mime: 'image/jpeg' },
};

const READ = async ({ base64, variant }) => {
  const [files, kinds, timetable, results, pdf, ocr] = await Promise.all([
    import('/src/lib/result-file.ts'),
    import('/src/domain/document-type.ts'),
    import('/src/domain/timetable-import.ts'),
    import('/src/domain/result-import.ts'),
    import('/src/lib/pdf-text.ts'),
    import('/src/lib/ocr.ts'),
  ]);
  const data = (await (await fetch(`data:;base64,${base64}`)).arrayBuffer()).slice(0);
  /** Every hour or row as one comparable fact, and the facts that carry a warning. */
  const facts = (reading) => {
    const kind = kinds.classifyDocument(reading.lines).type;
    if (kind !== 'result')
      return {
        kind,
        warned: [],
        found: timetable
          .parseTimetable(reading.placed)
          .classes.map((c) => JSON.stringify([c.day, c.start, c.end, c.batch, c.subjectCode])),
      };
    const rows = results.parseResultCard(reading.lines, { placed: reading.placed }).rows;
    const fact = (r) =>
      JSON.stringify([r.subjectCode, r.internal, r.external, r.total, r.resultStatus]);
    return {
      kind,
      found: rows.map(fact),
      warned: rows.filter((r) => r.warnings.length > 0).map(fact),
    };
  };
  if (variant === null) return facts(await files.readPdfFile(data.slice(0), null));
  const page = await pdf.renderPdfPage(data.slice(0), 1);
  const { turn = 0, blur = 0, noise = 0, resize = 1, mime = 'image/png' } = variant;
  const canvas = document.createElement('canvas');
  const [w, h] = [Math.round(page.width * resize), Math.round(page.height * resize)];
  [canvas.width, canvas.height] = turn === 90 ? [h, w] : [w, h];
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (blur) ctx.filter = `blur(${String(blur)}px)`;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turn * Math.PI) / 180);
  ctx.drawImage(page, -w / 2, -h / 2, w, h);
  if (noise) {
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let seed = 7;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const shift = (seed / 2147483647 - 0.5) * 2 * noise;
      for (let c = 0; c < 3; c += 1) pixels.data[i + c] += shift;
    }
    ctx.putImageData(pixels, 0, 0);
  }
  const blob = await new Promise((done) => canvas.toBlob(done, mime, 0.85));
  window.__ocr ??= await ocr.startOcr();
  const started = performance.now();
  try {
    const reading = await files.readImageFile(new File([blob], 'photo', { type: mime }), (...a) =>
      window.__ocr.recognize(...a),
    );
    return { ...facts(reading), ms: performance.now() - started };
  } catch (cause) {
    return {
      kind: `refused: ${String(cause.message).slice(0, 60)}`,
      found: [],
      warned: [],
      ms: performance.now() - started,
    };
  }
};

const { createServer } = await import(
  pathToFileURL(createRequire(join(WEB, 'package.json')).resolve('vite')).href
);
const server = await createServer({
  root: WEB,
  configFile: join(WEB, 'vite.config.ts'),
  cacheDir: join(WEB, `node_modules/.vite-corpus-${String(PORT)}`),
  logLevel: 'error',
  server: { port: PORT, strictPort: true, host: '127.0.0.1', hmr: false },
});
await server.listen();
const browser = await chromium.launch({ channel: process.env.CHANNEL });
const own = (process.env.REAL ?? '').split(';').filter(Boolean);
const sources = {};
if (own.length > 0)
  for (const [i, path] of own.entries()) sources[`own ${String(i + 1)}`] = await readFile(path);
else {
  const draw = await browser.newPage();
  await draw.setContent(html);
  sources.grid = await draw.pdf({ format: 'A4', landscape: true });
  sources['wrapped grid'] = timetablePdf();
  await draw.close();
}

/* Two at a time: each page's recogniser holds about 0.5 GB. */
const queue = Object.entries(sources);
const work = async () => {
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const [name, bytes] = next;
    const page = await browser.newPage();
    await page.route(`${ORIGIN}/__corpus`, (r) =>
      r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
    );
    await page.goto(`${ORIGIN}/__corpus`);
    const base64 = Buffer.from(bytes).toString('base64');
    /* The first load makes Vite bundle its dependencies and reload the page. */
    await page.evaluate(READ, { base64, variant: null }).catch(() => undefined);
    await page.goto(`${ORIGIN}/__corpus`);
    const truth = await page.evaluate(READ, { base64, variant: null });
    for (const [variant, how] of Object.entries(VARIANTS)) {
      const got = await page.evaluate(READ, { base64, variant: how });
      const other = got.found.filter((fact) => !truth.found.includes(fact));
      const silent = other.filter((fact) => !got.warned.includes(fact)).length;
      console.log(
        `${name.padEnd(13)} ${variant.padEnd(9)} right ${String(got.found.length - other.length)}/${String(truth.found.length)}` +
          `  other ${String(other.length)}${truth.kind === 'result' ? ` (${String(silent)} unwarned)` : ''}` +
          `  ${got.kind}  ${(got.ms / 1000).toFixed(1)} s`,
      );
      if (process.env.SHOW && own.length === 0) console.log('   ', other.slice(0, 8).join(' '));
    }
    await page.close();
  }
};
await Promise.all([work(), work()]);
await browser.close();
await server.close();
