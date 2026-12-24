/**
 * The browser every harness drives, past the first-run screens.
 *
 * A device that has not accepted the Terms is sent to /terms from every route,
 * so a harness on a clean profile swept that one page and called the app clean.
 * This records the two first-run answers (`apps/web/src/lib/first-run.ts`)
 * before any page script runs, exactly as a returning student's device has them.
 *
 * The app follows its own theme setting, not the system's, so a context opened
 * with a `colorScheme` gets that setting too; without it "dark" runs were light.
 *
 * CHANNEL=chrome uses the installed Chrome instead of Playwright's own browser.
 */
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';

export async function launch() {
  const terms = await readFile('packages/shared-types/src/terms.ts', 'utf8');
  const version = /CURRENT_TERMS: Terms = \{[^}]*?version: '([^']+)'/.exec(terms)?.[1];
  if (version === undefined) throw new Error('tests/lib/browser: no Terms version found');
  const browser = await chromium.launch({ channel: process.env.CHANNEL });
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await newContext(options);
    await context.addInitScript((accepted) => {
      localStorage.setItem('gradtools:v1:terms-accepted', accepted);
      localStorage.setItem('gradtools:v1:first-run-done', '1');
    }, version);
    if (options?.colorScheme !== undefined) {
      await context.addInitScript((appearance) => {
        localStorage.setItem(
          'gradtools:v1:theme',
          JSON.stringify({
            appearance,
            accent: 'mono',
            reducedMotion: false,
            density: 'comfortable',
          }),
        );
      }, options.colorScheme);
    }
    return context;
  };
  return browser;
}
