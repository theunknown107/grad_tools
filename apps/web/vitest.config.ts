/**
 * Web test project.
 *
 * Lives here rather than in the root config because @vitejs/plugin-react and
 * jsdom are dependencies of this package. pnpm's strict node_modules would not
 * resolve them from the repository root.
 */
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    name: 'web',
    include: ['test/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    globals: false,
    // NODE'S OWN `localStorage` OFF. From Node 25 the runtime has a global
    // `localStorage`, and from 26 reading it without `--localstorage-file`
    // throws; it shadows jsdom's, so `window.localStorage` was undefined in
    // every jsdom test on Node 26. The flag leaves jsdom's in place; Node 22
    // accepts it as a no-op. Set here because Vitest 4 does not pass the root
    // config's execArgv down to a project.
    // test/setup.ts fails the run if jsdom's storage is shadowed.
    execArgv: ['--no-experimental-webstorage'],
    /*
     * userEvent drives real DOM events one at a time; a form with several
     * selects legitimately exceeds the 5s default in jsdom.
     *
     * Raised from 20s because the longest of these tests takes about two
     * seconds alone and over twenty under a full parallel run — an order of
     * magnitude that is contention for cores, not a test doing more work. At
     * 20s it failed intermittently on a loaded machine, and an intermittent
     * failure is worse than a slow test: it trains everyone to re-run rather
     * than read. Nothing about what the tests assert changes.
     */
    testTimeout: 60_000,
    // Raises Testing Library's own findBy* wait, which is separate from
    // testTimeout and defaults to 1s — too tight under full-suite load.
    setupFiles: ['./test/setup.ts'],
  },
});
