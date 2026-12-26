import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { contentSecurityPolicy, insertPolicyMeta } from './scripts/csp-policy.mjs';

// One source of truth for the web app version: this package's version. Baked in
// at build time so diagnostic events can say which build a bug came from,
// without the number being retyped anywhere (OBSERVABILITY-AND-SUPPORT-V1 §18).
const { version } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as {
  version: string;
};

/*
 * Source maps: on for development and the web build (Vercel refuses public
 * `.map` requests), OFF for the Android app (`vite build --mode android`, used
 * by `build:android` / `android:sync`): an APK is a downloadable archive, and
 * maps there would ship the original source. The release Gradle build refuses
 * web assets that still contain a map or a `sourceMappingURL`.
 */
/**
 * Content-Security-Policy as a <meta> tag on built pages (web and Android; the
 * dev server is left alone). The policy is scripts/csp-policy.mjs; this hashes
 * the inline scripts of the final page and places the tag before any script.
 */
function contentSecurityPolicyTag(env: Record<string, string>): Plugin {
  return {
    name: 'gradtools-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
        /* Same rule as src/lib/accounts.ts: no accounts, no server or sign-in hosts. */
        const accounts = env.VITE_ACCOUNTS === 'on';
        const policy = contentSecurityPolicy({
          apiUrl: accounts ? env.VITE_API_URL : undefined,
          supabaseUrl: accounts ? env.VITE_SUPABASE_URL : undefined,
          clerkPublishableKey: accounts ? env.VITE_CLERK_PUBLISHABLE_KEY : undefined,
          inlineScriptHashes: inline.map(([, body]) =>
            createHash('sha256')
              .update(body ?? '')
              .digest('base64'),
          ),
        });
        return insertPolicyMeta(html, policy);
      },
    },
  };
}

/**
 * Unfinished legal documents never reach production. A push to the production
 * branch deploys by itself, so this is the stop, not a note in a checklist.
 */
function refuseDraftLegalText(env: Record<string, string>): Plugin {
  const source = (name: string) =>
    readFileSync(new URL(`../../packages/shared-types/src/${name}.ts`, import.meta.url), 'utf8');
  return {
    name: 'gradtools-legal',
    apply: 'build',
    buildStart() {
      if (process.env.VERCEL_ENV !== 'production') return;
      const files = env.VITE_ACCOUNTS === 'on' ? ['terms', 'privacy'] : ['legal-v1'];
      const draft = files.some((name) =>
        /effectiveDate: null|: to be |'\[/.test(source(name).replace(/readonly .*;/g, '')),
      );
      if (draft || /to be supplied/.test(source('terms')))
        this.error('The Terms or Privacy Policy is still a draft (docs/legal). Not deployed.');
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [
    refuseDraftLegalText(loadEnv(mode, process.cwd(), 'VITE_')),
    react(),
    tailwindcss(),
    contentSecurityPolicyTag(loadEnv(mode, process.cwd(), 'VITE_')),
  ],
  server: { port: 5173 },
  /* Its WebAssembly file is found relative to its own module, so it stays unbundled in dev. */
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  worker: { format: 'es' },
  build: { outDir: 'dist', sourcemap: mode !== 'android' },
  define: { __APP_VERSION__: JSON.stringify(version) },
}));
