/**
 * Starts the browser every harness drives. Obscura is the default.
 *
 *   QA_ENGINE=chrome   use Chrome for this run (CHANNEL=chrome: the installed one)
 *   OBSCURA_BIN=<path> use this obscura executable
 *
 * A script that needs something Obscura cannot do says so where it opens the
 * browser: `openBrowser({ chromeBecause: '…' })`. The reason is printed on every
 * run. Nothing else reaches Chrome: a missing or broken Obscura is an error, not
 * a reason to use Chrome quietly. Setup and known gaps: docs/specs/56_BROWSER_ENGINE.md.
 */
/* global Element, HTMLSelectElement, HTMLTextAreaElement -- used in the page, not in Node. */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const OBSCURA_VERSION = '0.2.9';

function obscuraPath() {
  if (process.env.OBSCURA_BIN) return process.env.OBSCURA_BIN;
  const installed = join(
    process.env.LOCALAPPDATA ?? '',
    'obscura',
    `v${OBSCURA_VERSION}`,
    'obscura.exe',
  );
  return existsSync(installed) ? installed : 'obscura';
}

/*
 * `value` belongs to HTMLSelectElement and HTMLTextAreaElement; Obscura keeps it
 * on Element. Radix looks it up on the right prototype and crashed every page
 * that has a dropdown. This puts the same property where the standard has it.
 */
function valueWhereTheStandardHasIt() {
  const found = Object.getOwnPropertyDescriptor(Element.prototype, 'value');
  if (found === undefined) return;
  for (const { prototype } of [HTMLSelectElement, HTMLTextAreaElement]) {
    if (!Object.hasOwn(prototype, 'value')) Object.defineProperty(prototype, 'value', found);
  }
}

/* Playwright's own clock script overflows Obscura's stack. Date only; timers run. */
function fixDate(at) {
  const Real = Date;
  globalThis.Date = class extends Real {
    constructor(...args) {
      super(...(args.length === 0 ? [at] : args));
    }
    static now() {
      return at;
    }
  };
}

async function openObscura() {
  const scratch = await mkdtemp(join(tmpdir(), 'gt-obscura-'));
  const ready = join(scratch, 'address');
  const bin = obscuraPath();
  /* The app under test is on 127.0.0.1, which Obscura refuses by default. */
  const child = spawn(
    bin,
    ['serve', '--port', '0', '--ready-file', ready, '--allow-private-network'],
    {
      stdio: ['ignore', 'ignore', process.env.QA_ENGINE_LOG ? 'inherit' : 'ignore'],
      windowsHide: true,
    },
  );
  let failure;
  child.on('error', (error) => (failure = error));
  child.on('exit', (code) => (failure ??= new Error(`exited with code ${String(code)}`)));
  const stop = () => {
    child.kill();
    try {
      rmSync(scratch, { recursive: true, force: true });
    } catch {
      /* Windows can hold the folder for a moment; it is in the temp directory. */
    }
  };
  process.on('exit', stop);

  let address = '';
  for (let i = 0; i < 100 && address === '' && failure === undefined; i++) {
    await new Promise((ok) => setTimeout(ok, 100));
    address = (await readFile(ready, 'utf8').catch(() => '')).trim();
  }
  if (address === '') {
    stop();
    throw new Error(
      `Obscura did not start (${bin}): ${failure?.message ?? 'no address after 10 s'}. ` +
        'See docs/specs/56_BROWSER_ENGINE.md.',
    );
  }
  const browser = await chromium
    .connectOverCDP(`ws://127.0.0.1:${String(JSON.parse(address).port)}`)
    .catch((error) => {
      stop();
      throw error;
    });
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await newContext(options);
    await context.addInitScript(valueWhereTheStandardHasIt);
    context.clock.setFixedTime = (time) => context.addInitScript(fixDate, new Date(time).getTime());
    return context;
  };
  browser.newPage = async (options) => (await browser.newContext(options)).newPage();
  const close = browser.close.bind(browser);
  browser.close = async () => {
    await Promise.race([close().catch(() => {}), new Promise((ok) => setTimeout(ok, 3_000))]);
    stop();
    process.off('exit', stop);
  };
  return browser;
}

/** `chromeBecause` is the reason this script cannot use Obscura yet. */
export async function openBrowser({ chromeBecause, ...options } = {}) {
  const engine = process.env.QA_ENGINE ?? (chromeBecause === undefined ? 'obscura' : 'chrome');
  if (engine !== 'obscura' && engine !== 'chrome')
    throw new Error(`QA_ENGINE must be obscura or chrome, not ${engine}`);
  if (engine === 'obscura') {
    console.log(
      `browser: Obscura ${OBSCURA_VERSION} (a colour or contrast pass here is not evidence: docs/specs/56)`,
    );
    return openObscura();
  }
  const why = process.env.QA_ENGINE === 'chrome' ? 'asked for with QA_ENGINE' : chromeBecause;
  console.log(`browser: Chrome, not Obscura: ${why}`);
  return chromium.launch({ channel: process.env.CHANNEL, ...options });
}
