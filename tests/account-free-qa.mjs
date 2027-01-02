/**
 * The account-free V1, as production would serve it (docs/specs/32).
 *
 * Production still holds sign-in keys from earlier versions, so the build under
 * test has them too, and an API address that it must ignore. This walks a new device from the Terms
 * to the app, opens every screen on a phone and a desktop, and fails on any
 * sign-in wording, any API request or other host, a console error, a screen that
 * never stops loading, or sideways scrolling.
 *
 *   VITE_ACCOUNTS= VITE_API_URL=https://api.synthetic.example VITE_CLERK_PUBLISHABLE_KEY=pk_test_c3ludGhldGljLmNsZXJrLmFjY291bnRzLmRldiQ \
 *   VITE_SUPABASE_URL=https://synthetic.supabase.co VITE_SUPABASE_ANON_KEY=synthetic pnpm --filter @gradtools/web build
 *   node tests/account-free-qa.mjs      ONLY=phone or ONLY=desktop runs one of the two
 *
 * The draft Terms are read, never accepted. Files, downloads and what each
 * request carries: account-free-network-audit, import-workflow-qa, local-backup-qa.
 */
/* global URL */
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { openBrowser } from './lib/engine.mjs';
import { staticFile } from './lib/static-file.mjs';

const DIST = resolve(process.env.QA_DIST ?? 'apps/web/dist');
const PORT = Number(process.env.PORT ?? 4341);
const BASE = `http://127.0.0.1:${String(PORT)}`;
const OUT = resolve('.qa/account-free');
const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
};
const ROUTES = [
  '/',
  '/announcements',
  '/notifications',
  '/semesters',
  '/academics',
  '/attendance',
  '/results',
  '/results/get',
  '/results/1',
  '/results/statement',
  '/import',
  '/timetable',
  '/exams',
  '/profile',
  '/themes',
  '/terms',
  '/privacy',
  '/setup',
  '/account',
  '/account?section=data',
  '/account?section=notifications',
  '/account?section=support',
  '/account?section=about',
  '/welcome',
  '/no-such-page',
];
const GONE = ['/sign-in', '/sign-up', '/reset-password', '/first-sync', '/sso-callback'];
const ACCOUNT_WORDS =
  /sign(ed)?[ -]?(in|out|up)\b|create (an )?account|your account|if you sync|AI reading|Read with AI/gi;

const problems = [];
let checks = 0;
const expect = (ok, message) => {
  checks += 1;
  if (!ok) problems.push(message);
};

const apiPaths = new Set();
const server = createServer(async (req, res) => {
  const url = (req.url ?? '/').split('?')[0];
  if (/^\/(api|health)(\/|$)/.test(url)) {
    apiPaths.add(`${req.method} ${url}`);
    return res
      .writeHead(503, { 'content-type': 'application/json' })
      .end('{"error":"unavailable"}');
  }
  const file = staticFile(DIST, url);
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
  res.end(await readFile(file));
});
await new Promise((ok) => server.listen(PORT, '127.0.0.1', ok));
await mkdir(OUT, { recursive: true });
const browser = await openBrowser();

const text = (page) => page.evaluate(() => document.body.innerText);
const settle = async (page) => {
  const heading = page.locator('h1').first();
  await heading.waitFor({ state: 'attached', timeout: 20_000 }).catch(() => {
    expect(false, `${new URL(page.url()).pathname}: no main heading`);
  });
  /* Nothing here waits for a server, so anything still loading after 20 seconds is stuck. */
  await page.waitForTimeout(500);
  for (let i = 0; i < 40; i += 1) {
    const busy = await page.evaluate(
      () =>
        /\bLoading\b/.test(document.body.innerText) ||
        document.querySelector('[aria-busy="true"]') !== null,
    );
    if (!busy) return;
    await page.waitForTimeout(500);
  }
};

/** Writes one value where the app keeps it (idb-keyval's database). */
const put = (page, key, value) =>
  page.evaluate(
    ([key, value]) =>
      new Promise((ok, fail) => {
        const open = indexedDB.open('keyval-store');
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('keyval', 'readwrite');
          tx.objectStore('keyval').put(value, `gradtools:v1:${key}`);
          tx.oncomplete = () => ok(open.result.close());
          tx.onerror = () => fail(tx.error);
        };
      }),
    [key, value],
  );

async function device(name, width, height) {
  const context = await browser.newContext({ viewport: { width, height } });
  /* A Monday, because the class below is on one. */
  await context.clock.setFixedTime(new Date('2026-12-21T10:30:00'));
  const page = await context.newPage();
  const foreign = new Set();
  const errors = [];
  page.on('request', (request) => {
    const url = request.url();
    if (/^https?:|^wss?:/.test(url) && !url.startsWith(BASE)) foreign.add(new URL(url).origin);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));

  /* A new device: the Terms, then the app, with no sign-in screen between. */
  await page.goto(`${BASE}/attendance`);
  await page.waitForURL(/\/terms/, { timeout: 15_000 });
  await settle(page);
  expect(/Draft — not in force/.test(await text(page)), `${name}: Terms are not marked as a draft`);
  expect((await page.getByRole('checkbox').count()) === 0, `${name}: a draft asks for acceptance`);
  await page.getByRole('button', { name: /continue to gradtools/i }).click();
  await page.waitForURL((url) => url.pathname === '/', { timeout: 15_000 }).catch(() => {});
  expect(
    (await page.evaluate(() => localStorage.getItem('gradtools:v1:terms-accepted'))) === null,
    `${name}: an acceptance of a draft was stored`,
  );
  expect(new URL(page.url()).pathname === '/', `${name}: after the Terms, landed on ${page.url()}`);

  for (const route of ROUTES) {
    errors.length = 0;
    await page.goto(BASE + route);
    await settle(page);
    const body = await text(page);
    const at = `${name} ${route}`;
    const words = [...new Set(body.match(ACCOUNT_WORDS) ?? [])];
    expect(words.length === 0, `${at}: says ${words.join(', ')}`);
    expect(!/\bLoading\b/.test(body), `${at}: still loading`);
    expect((await page.locator('[aria-busy="true"]').count()) === 0, `${at}: still busy`);
    expect(errors.length === 0, `${at}: ${errors.join(' | ').slice(0, 300)}`);
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(over <= 1, `${at}: ${String(over)}px wider than the screen`);
    if (process.env.SHOTS)
      await page.screenshot({
        path: `${OUT}/${name}${route.replace(/\W+/g, '-')}.png`,
        fullPage: true,
      });
  }
  for (const route of GONE) {
    await page.goto(BASE + route);
    await settle(page);
    const { pathname } = new URL(page.url());
    /* No key means no callback route, so that one is an ordinary unknown page. */
    expect(
      route === '/sso-callback' ? !/sign/i.test(await text(page)) : pathname === '/',
      `${name} ${route}: still opens (${pathname})`,
    );
  }

  /* A timetable, a class marked on screen, and a reload: it is still marked. */
  await put(page, 'anon:timetable', [
    {
      id: 'slot-1',
      profileId: 'local',
      classId: 'class-1',
      day: 'Mon',
      startTime: '09:00',
      endTime: '10:00',
      subjectCode: 'BQAS401',
      activity: null,
      room: null,
      faculty: null,
      kind: 'course',
    },
  ]);
  await page.goto(`${BASE}/attendance`);
  await settle(page);
  const attended = page.getByRole('radio', { name: /attended$/i }).first();
  /* No semester yet: refused, with a way to set one. */
  /* Obscura places the message off the screen, so the press is sent straight to it.
     It shows for six seconds; on a slow machine, press again as a student would. */
  const setSemester = page.getByRole('button', { name: 'Set semester' });
  for (let tries = 0; ; tries += 1) {
    await attended.click({ timeout: 10_000 });
    try {
      await setSemester.dispatchEvent('click', {}, { timeout: 6_000 });
      break;
    } catch (error) {
      if (tries === 2) throw error;
    }
  }
  await page.waitForURL(/\/account\?section=academic/, { timeout: 5_000 });
  await put(page, 'anon:semesters', [
    { id: 'sem-4', profileId: 'local', number: 4, status: 'in_progress' },
  ]);
  await page.goto(`${BASE}/attendance`);
  await settle(page);
  await attended.click({ timeout: 10_000 });
  await page.waitForTimeout(500);
  await page.reload();
  await settle(page);
  expect(
    (await attended.getAttribute('aria-checked', { timeout: 10_000 })) === 'true',
    `${name}: a marked class is not marked after a reload`,
  );

  /* Records an earlier, signed-in version left behind are mentioned, not hidden. */
  await put(page, 'u:00000000-0000-4000-8000-000000000001:results', [{ id: 'r1' }]);
  await page.goto(BASE);
  await settle(page);
  expect(
    /Records from an earlier account/.test(await text(page)),
    `${name}: old account records not mentioned`,
  );

  expect(foreign.size === 0, `${name}: contacted ${[...foreign].join(', ')}`);
  await context.close();
}

try {
  if (process.env.ONLY !== 'desktop') await device('phone', 390, 844);
  if (process.env.ONLY !== 'phone') await device('desktop', 1280, 900);
} catch (error) {
  problems.push(`stopped early: ${String(error?.message ?? error)}`);
} finally {
  await browser.close();
  server.close();
}
const html = await readFile(`${DIST}/index.html`, 'utf8');
expect(!/supabase|clerk|synthetic/i.test(html), 'the page policy allows a server or sign-in host');
expect(apiPaths.size === 0, `called an API: ${[...apiPaths].sort().join(', ')}`);
console.log(`${String(checks - problems.length)} of ${String(checks)} checks pass`);
for (const problem of problems) console.log(`FAIL ${problem}`);
process.exitCode = problems.length === 0 ? 0 : 1;
