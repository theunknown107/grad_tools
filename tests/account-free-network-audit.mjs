/**
 * What the account-free V1 sends while a student uses it (docs/legal/V1_NETWORK_AUDIT.md).
 *
 * The V1 Privacy Policy says academic records are not sent by the app. This is
 * the evidence. It types a profile, imports a PDF, a photo and a Word file,
 * saves a result, a timetable and a backup, and opens every main page, with made-up records that carry markers. Every request is recorded twice:
 * by the browser (any host, any page) and by the local server (headers and body
 * as they arrive). It fails if anything but a plain download of the app's own
 * files is seen, or if a marker appears in an address, a header or a body.
 *
 * What it cannot see: the browser's own traffic (updates, sync, spelling), the
 * keyboard, the operating system, and what the real host adds or logs.
 *
 *   build as for account-free-qa, then: CHANNEL=chrome node tests/account-free-network-audit.mjs
 *   PART=records or PART=photo runs half of it (reading the photo is the slow half)
 */
/* global navigator -- used in the page, not in Node. */
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { DRAW_CARD, graded, resultPdf, timetablePdf } from './lib/documents.mjs';
import { openBrowser } from './lib/engine.mjs';
import { reviewField } from './lib/review.mjs';
import { staticFile } from './lib/static-file.mjs';

const DIST = resolve(process.env.QA_DIST ?? 'apps/web/dist');
const PORT = Number(process.env.PORT ?? 4351);
const BASE = `http://127.0.0.1:${String(PORT)}`;
const OUT = resolve('.qa/network-audit');
const PART = process.env.PART ?? 'all';
const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
};
const NAME = 'Zqxname Synthetic';
const USN = 'ZQXUSN0001';
/* The course codes and marks below appear nowhere in the app's own files. */
const MARKERS = /zqx|9ZZ99ZZ999/i;

const problems = [];
let checks = 0;
const expect = (ok, message) => {
  checks += 1;
  if (!ok) problems.push(message);
};

/* What arrived: the host sees exactly this, plus the IP address. */
const arrived = [];
const server = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  arrived.push({
    method: req.method,
    url: req.url,
    headers: req.headers,
    body: Buffer.concat(chunks).toString('latin1'),
  });
  const file = staticFile(DIST, (req.url ?? '/').split('?')[0]);
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
  res.end(await readFile(file));
});
await new Promise((ok) => server.listen(PORT, '127.0.0.1', ok));
await mkdir(OUT, { recursive: true });

const browser = await openBrowser({
  chromeBecause:
    'the audit chooses files and saves a download, which Obscura cannot do (docs/specs/56)',
});
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  acceptDownloads: true,
});
/* A Monday, because the timetable's classes are on weekdays. */
await context.clock.setFixedTime(new Date('2026-09-07T10:30:00'));
const sent = [];
const sockets = [];
context.on('request', (request) =>
  sent.push({
    method: request.method(),
    url: request.url(),
    type: request.resourceType(),
    body: request.postData(),
  }),
);
context.on('page', (page) => page.on('websocket', (socket) => sockets.push(socket.url())));
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
/* A refused request never leaves, but it means the app tried. */
page.on('console', (message) => {
  if (/Content Security Policy|Refused to/i.test(message.text())) errors.push(message.text());
});

const visit = async (path) => {
  await page.goto(BASE + path);
  await page.locator('h1').first().waitFor({ state: 'attached', timeout: 60_000 });
  await page.waitForTimeout(300);
};
const feed = async (file) => {
  await visit('/import');
  await page.locator('input[type="file"]').first().setInputFiles([file]);
  await page
    .locator('p[role="status"]', { hasText: /^\d+ read\./ })
    .first()
    .waitFor({ state: 'attached', timeout: 600_000 });
};
const stored = () =>
  page.evaluate(
    () =>
      new Promise((ok) => {
        const open = globalThis.indexedDB.open('keyval-store');
        open.onsuccess = () => {
          const store = open.result.transaction('keyval').objectStore('keyval');
          const keys = store.getAllKeys();
          keys.onsuccess = () => {
            const values = store.getAll();
            values.onsuccess = () =>
              ok(Object.fromEntries(keys.result.map((key, i) => [key, values.result[i]])));
          };
        };
      }),
  );

const done = [];
const step = async (name, run) => {
  const from = sent.length;
  const started = Date.now();
  await run();
  done.push({ step: name, requests: sent.length - from, ms: Date.now() - started });
};

const rows = graded('BZQX40', 2, { internal: 41, external: 37 });
async function records() {
  await step('profile with name and USN', async () => {
    await visit('/setup');
    await page.getByLabel(/^your name/i).fill(NAME);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();
    await page.getByLabel(/^USN/).fill(USN);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForTimeout(400);
  });
  await step('import and save a PDF result', async () => {
    await feed({
      name: `${USN}.pdf`,
      mimeType: 'application/pdf',
      buffer: resultPdf(4, rows),
    });
    for (let index = 1; index <= rows.length; index += 1) {
      await (await reviewField(page, 'Credits', index)).fill('4');
      await (await reviewField(page, 'Grade', index)).click();
      await page.getByRole('option', { name: 'A', exact: true }).click();
    }
    await page
      .getByRole('button', { name: /confirm and save \d+ courses?/i })
      .first()
      .click();
    await page.waitForTimeout(600);
  });
  await step('read a Word file', async () =>
    feed({
      name: 'card.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: await readFile('apps/web/test/fixtures/office/result-card.docx'),
    }),
  );
  await step('import and save a timetable', async () => {
    await feed({ name: 'week.pdf', mimeType: 'application/pdf', buffer: timetablePdf() });
    await page
      .getByLabel(/your batch/i)
      .first()
      .click();
    await page.getByRole('option', { name: 'E1', exact: true }).click();
    await page
      .getByRole('button', { name: /confirm and save timetable/i })
      .first()
      .click();
    await page.waitForTimeout(600);
  });
  for (const path of [
    '/',
    '/results',
    '/results/4',
    '/results/statement?semester=4',
    '/results/get',
    '/semesters',
    '/academics',
    '/attendance',
    '/timetable',
    '/exams',
    '/announcements',
    '/notifications',
    '/profile',
    '/themes',
    '/terms',
    '/privacy',
    '/account?section=academic',
    '/account?section=notifications',
    '/account?section=about',
    '/account?section=support',
  ])
    await step(`open ${path}`, async () => {
      await visit(path);
      expect(
        !/(reach|connected to) (the|a|its) (GradTools )?server|Try again/i.test(
          await page.evaluate(() => document.body.innerText),
        ),
        `${path}: talks about a server this version does not have`,
      );
    });
  await step('save a backup file', async () => {
    await visit('/account?section=data');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: /save backup file/i }).click();
    const file = await (await download).path();
    expect((await readFile(file, 'utf8')).includes('BZQX40'), 'the backup lacks the saved result');
  });

  /* The run means nothing unless the marked records really were in the app. */
  const kept = JSON.stringify(await stored());
  for (const marker of [NAME, USN, 'BZQX400'])
    expect(kept.includes(marker), `${marker} was never saved, so its absence proves nothing`);
}

async function photo() {
  await step('read a photo', async () => {
    const url = await page.evaluate(DRAW_CARD, {
      rows: rows.map((row) => row.slice(0, 6)),
      semester: '5',
      blur: 0,
      skew: 0,
      scale: 1,
      mime: 'image/png',
    });
    await feed({
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: Buffer.from(url.split(',')[1], 'base64'),
    });
    const read = await page.locator('#gt-main').innerText();
    await writeFile(`${OUT}/photo.txt`, read);
    expect(
      /Semester 5 result/.test(read) && /[1-9]\d* (courses?|rows?) read/.test(read),
      `the photo was not read, so its absence from requests proves nothing: ${read.slice(0, 400)}`,
    );
  });
}

try {
  await step('first visit', async () => {
    await visit('/');
    await page.getByRole('button', { name: /continue to gradtools/i }).click();
    await page.waitForURL((url) => url.pathname === '/');
  });
  if (PART !== 'photo') await records();
  if (PART !== 'records') await photo();

  const store = Object.keys(await stored()).sort();
  const local = await page.evaluate(() => Object.keys(localStorage).sort());
  const cookies = await context.cookies();
  const workers = await page.evaluate(async () =>
    'serviceWorker' in navigator ? (await navigator.serviceWorker.getRegistrations()).length : 0,
  );
  expect(cookies.length === 0, `cookies were set: ${cookies.map((c) => c.name).join(', ')}`);
  expect(workers === 0, 'a service worker is registered');

  const web = sent.filter((r) => /^(https?|wss?):/.test(r.url));
  const elsewhere = web.filter((r) => !r.url.startsWith(`${BASE}/`));
  expect(elsewhere.length === 0, `other hosts: ${elsewhere.map((r) => r.url).join(', ')}`);
  expect(sockets.length === 0, `live connections: ${sockets.join(', ')}`);
  const inside = [...new Set(sent.filter((r) => !web.includes(r)).map((r) => r.url.split(':')[0]))];
  expect(
    inside.every((scheme) => ['blob', 'data'].includes(scheme)),
    `unexpected request kinds: ${inside.join(', ')}`,
  );
  const odd = [...web, ...arrived].filter((r) => r.method !== 'GET' || (r.body ?? '') !== '');
  expect(odd.length === 0, `sent data: ${odd.map((r) => `${r.method} ${r.url}`).join(', ')}`);
  const api = arrived.filter((r) => /^\/(api|health)(\/|$|\?)/.test(r.url));
  expect(api.length === 0, `API calls: ${api.map((r) => r.url).join(', ')}`);
  const leaked = arrived.filter((r) =>
    MARKERS.test(decodeURIComponent(r.url) + JSON.stringify(r.headers) + r.body),
  );
  expect(leaked.length === 0, `records in requests: ${leaked.map((r) => r.url).join(', ')}`);
  expect(errors.length === 0, errors.join(' | ').slice(0, 500));
  expect(arrived.length > 30, `only ${String(arrived.length)} requests seen`);

  const headers = [...new Set(arrived.flatMap((r) => Object.keys(r.headers)))].sort();
  /* Page addresses that say something about the student. */
  const telling = [
    ...new Set(
      arrived.flatMap((r) => [r.url, r.headers.referer?.replace(BASE, '')]).filter((u) => u),
    ),
  ].filter((u) => /semester|results\/\d/.test(u) && !u.startsWith('/assets/'));
  await writeFile(
    `${OUT}/report-${PART}.json`,
    JSON.stringify({ done, headers, telling, store, local, arrived }, null, 2),
  );
  console.log(`requests: ${String(arrived.length)}, all to the app's own address`);
  console.log(`request headers: ${headers.join(', ')}`);
  console.log(`addresses that show a semester: ${telling.join(', ')}`);
  console.log(`IndexedDB: ${store.join(', ')}`);
  console.log(`localStorage: ${local.join(', ')}`);
} catch (error) {
  await page.screenshot({ path: `${OUT}/stopped.png`, fullPage: true }).catch(() => {});
  problems.push(
    `stopped after "${done.at(-1)?.step ?? 'nothing'}": ${String(error?.message ?? error)}`,
  );
} finally {
  await browser.close();
  server.close();
  server.closeAllConnections();
}
for (const { step: name, requests, ms } of done)
  console.log(`  ${String(requests)}\t${String(ms)} ms\t${name}`);
console.log(`${String(checks - problems.length)} of ${String(checks)} checks pass`);
for (const problem of problems) console.log(`FAIL ${problem}`);
process.exitCode = problems.length === 0 ? 0 : 1;
