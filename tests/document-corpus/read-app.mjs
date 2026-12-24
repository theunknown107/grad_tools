/**
 * Reads the corpus with the reader the app ships, in a real browser.
 *
 *   CHANNEL=chrome node tests/document-corpus/read-app.mjs [out.json]
 *
 * SHARD=1/4 PORT=4331 ... reads a quarter of it; run the quarters together and
 * run-app.mjs merges them. ONLY=scan filters by name. LABEL names the run.
 *
 * It runs the app's own modules through Vite, so what is measured is the code
 * that ships. Any request that leaves the machine fails the run.
 */
import { performance } from 'node:perf_hooks';
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { prediction } from './prediction.mjs';

const CORPUS = resolve(process.env.CORPUS ?? '.qa/document-corpus');
const OUT = resolve(process.argv[2] ?? join(CORPUS, 'app.json'));
const PORT = Number(process.env.PORT ?? 4331);
const ORIGIN = `http://127.0.0.1:${String(PORT)}`;
const WEB = resolve('apps/web');
const TYPES = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg' };

/* In the page: exactly what DocumentImport does with a file it is handed. */
const READ = async ({ base64, name, mime }) => {
  const [files, kinds, results, cards, ocr] = await Promise.all([
    import('/src/lib/result-file.ts'),
    import('/src/domain/document-type.ts'),
    import('/src/domain/result-import.ts'),
    import('/src/domain/grade-card-import.ts'),
    import('/src/lib/ocr.ts'),
  ]);
  const bytes = new Uint8Array(await (await fetch(`data:;base64,${base64}`)).arrayBuffer());
  const file = new File([bytes], name, { type: mime });
  window.__ocr ??= await ocr.startOcr();
  const recognize = (...args) => window.__ocr.recognize(...args);
  const started = performance.now();
  try {
    const reading =
      mime === 'application/pdf'
        ? await files.readPdfFile(await file.arrayBuffer(), recognize)
        : await files.readImageFile(file, recognize);
    const type = kinds.classifyDocument(reading.lines).type;
    return {
      type,
      grades: type === 'grade_card' ? cards.parseGradeCard(reading.lines, reading.placed) : null,
      card: results.parseResultCard(reading.lines, { placed: reading.placed }),
      lines: reading.lines.map((l) => l.text),
      reading: { lines: reading.lines, placed: reading.placed },
      ms: performance.now() - started,
    };
  } catch (cause) {
    if (window.__ocr.closed) window.__ocr = undefined;
    return {
      type: 'refused',
      error: String(cause.message ?? cause),
      ms: performance.now() - started,
    };
  }
};

const truth = JSON.parse(await readFile(join(CORPUS, 'ground-truth.json'), 'utf8'));
const [shard, of] = (process.env.SHARD ?? '1/1').split('/').map(Number);
const names = Object.keys(truth)
  .filter((name) => !process.env.ONLY || name.includes(process.env.ONLY))
  .filter((_, index) => index % of === shard - 1);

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
const app = await browser.newPage();
const strayed = [];
app.on('request', (r) => {
  if (!/^(data|blob):/.test(r.url()) && !r.url().startsWith(ORIGIN)) strayed.push(r.url());
});
await app.route(`${ORIGIN}/__corpus`, (r) =>
  r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
);
await app.goto(`${ORIGIN}/__corpus`);
/* Vite reloads the page when it first meets a dependency; meet them all here. */
const warm = () =>
  app.evaluate(async () => {
    const started = performance.now();
    await Promise.all(
      ['lib/result-file', 'domain/document-type', 'domain/grade-card-import', 'lib/ocr'].map(
        (m) => import(`/src/${m}.ts`),
      ),
    );
    window.__ocr ??= await (await import('/src/lib/ocr.ts')).startOcr();
    return performance.now() - started;
  });
await warm().catch(() => undefined);
await app.goto(`${ORIGIN}/__corpus`);
const coldStart = await warm();

const documents = {};
const readings = {};
for (const name of names) {
  const extension = truth[name].file.split('.').pop();
  const got = await app.evaluate(READ, {
    base64: (await readFile(join(CORPUS, truth[name].file))).toString('base64'),
    name: truth[name].file,
    mime: TYPES[extension],
  });
  documents[name] = prediction(got);
  readings[name] = { ...got.reading, ms: got.ms, error: got.error };
}
await browser.close();
await server.close();
await mkdir(dirname(OUT), { recursive: true });
await writeFile(
  OUT,
  JSON.stringify({
    reader: process.env.LABEL ?? 'app',
    coldStartMs: Math.round(coldStart),
    documents,
    readings,
  }),
);
console.log(`${String(names.length)} read -> ${OUT}`);
if (strayed.length > 0) {
  console.error(`REQUESTS LEFT THIS MACHINE: ${strayed.join(', ')}`);
  process.exit(1);
}
process.exit(0);
