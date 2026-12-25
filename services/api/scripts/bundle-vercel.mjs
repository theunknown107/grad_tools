/**
 * Bundles the API into one file for the Vercel Function (`api/index.mjs`).
 *
 * The workspace packages ship TypeScript source, which a deployed function
 * cannot import, so they are compiled in here along with everything else.
 */
import { build } from 'esbuild';

await build({
  entryPoints: ['src/vercel.ts'],
  outfile: 'dist/vercel.mjs',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  // CommonJS dependencies (Express) call `require` for Node's own modules.
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
});
