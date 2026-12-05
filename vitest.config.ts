import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        // Pure domain packages: no DOM, no browser globals.
        test: {
          name: 'packages',
          include: ['packages/**/test/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        // Shared helpers of the Playwright QA harnesses in tests/.
        test: {
          name: 'qa-lib',
          include: ['tests/lib/**/*.test.mjs'],
          environment: 'node',
        },
      },
      // Web app: component tests need a DOM. Its config lives in the package
      // because the React plugin and jsdom are that package's dependencies.
      './apps/web/vitest.config.ts',
      // API: integration tests against a real PostgreSQL instance.
      './services/api/vitest.config.ts',
    ],
    // NODE'S OWN `localStorage` OFF. From Node 25 the runtime has a global
    // `localStorage`, and from 26 reading it without `--localstorage-file`
    // throws; it shadows jsdom's, so `window.localStorage` was undefined in
    // every jsdom test on Node 26. The flag leaves jsdom's in place; Node 22
    // accepts it as a no-op. Set as `execArgv` in apps/web/vitest.config.ts:
    // under Vitest 4 a root-level execArgv is not passed to that project, and
    // Vitest 3's `poolOptions` no longer exists.
    // apps/web/test/setup.ts fails the run if jsdom's storage is shadowed.
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['packages/*/src/**/*.ts'],
      // index.ts is re-exports only; types.ts is type declarations only.
      // Neither emits testable runtime code.
      exclude: ['**/index.ts', '**/types.ts'],
      // 22_TESTING_AND_QA.md §22.1 — packages/academic-rules carries the
      // highest test standard in the repository: 100% branch coverage.
      // Overall line coverage is deliberately NOT a target (§22.1).
      thresholds: {
        'packages/academic-rules/src/**': {
          branches: 100,
          functions: 100,
          lines: 100,
          statements: 100,
        },
      },
    },
  },
});
