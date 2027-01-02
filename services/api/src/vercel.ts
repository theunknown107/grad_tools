/**
 * The API as one Vercel Function.
 *
 * Authority: docs/architecture/TARGET_ARCHITECTURE.md
 *
 * The same Express app as `main.ts`, with what a function cannot do left out:
 * no listening socket, no `LISTEN` session, no daily timer. `api/index.mjs`
 * exports this handler, bundled by `scripts/bundle-vercel.mjs`.
 */

import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { waitUntil } from '@vercel/functions';
import type { Express } from 'express';
import { assertSafeExposure, loadConfig } from './config.js';
import { createClient } from './db/client.js';
import { assertStartupSafety, createApp } from './http/app.js';
import { buildErrorBody } from './http/errors.js';
import { createLogger } from './observability/logger.js';
import { purgeExpiredSupport } from './support/store.js';

/** Supabase project references. Public: they are in every browser request. */
const PROJECT = {
  production: 'pvlplnasgufkedpozfhp',
  preview: 'rfemmvantfiumeexzags',
} as const;

/** Connections one function instance may hold, per database. */
const POOL_MAX = 3;

/**
 * The environment `loadConfig` reads, built from Vercel's — or a refusal.
 *
 * `DATABASE_URL` IS REPLACED, NEVER READ. A database integration can set that
 * name in every Vercel environment (Neon's does), and an API that used it would
 * connect to the wrong database without a word.
 *
 * EACH ENVIRONMENT MAY REACH ITS OWN SUPABASE PROJECT AND NO OTHER, so a value
 * pasted into the wrong Vercel scope stops the API instead of mixing real
 * student data with test data. Messages name the variable, never its value.
 */
export function vercelEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const target = env.VERCEL_ENV === 'production' ? 'production' : 'preview';
  const project = PROJECT[target];
  const problems: string[] = [];

  const checkDatabase = (name: string, value: string): void => {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      problems.push(`${name} is not a connection string.`);
      return;
    }
    if (
      !url.hostname.endsWith('.pooler.supabase.com') ||
      !decodeURIComponent(url.username).endsWith(`.${project}`)
    ) {
      problems.push(`${name} is not the ${target} Supabase project.`);
    }
    // Session mode (5432) gives each client a backend of its own, and a burst of
    // function instances would use up a free project's allowance.
    if (url.port !== '6543') problems.push(`${name} must use the transaction pooler, port 6543.`);
  };

  const reference = env.GRADTOOLS_REFERENCE_DB_URL;
  if (reference === undefined || reference === '') {
    problems.push('GRADTOOLS_REFERENCE_DB_URL is not set.');
  } else {
    checkDatabase('GRADTOOLS_REFERENCE_DB_URL', reference);
  }
  if (env.SUPABASE_DB_URL) checkDatabase('SUPABASE_DB_URL', env.SUPABASE_DB_URL);
  if (env.SUPABASE_ADMIN_DB_URL) {
    checkDatabase('SUPABASE_ADMIN_DB_URL', env.SUPABASE_ADMIN_DB_URL);
  }
  if (
    env.SUPABASE_URL &&
    env.SUPABASE_URL.replace(/\/$/, '') !== `https://${project}.supabase.co`
  ) {
    problems.push(`SUPABASE_URL is not the ${target} Supabase project.`);
  }
  if (
    target === 'preview' &&
    [env.CLERK_SECRET_KEY, env.CLERK_PUBLISHABLE_KEY, env.VITE_CLERK_PUBLISHABLE_KEY].some(
      (key) => key !== undefined && /^[sp]k_live_/.test(key),
    )
  ) {
    problems.push('Preview must use a Clerk development instance, not live keys.');
  }
  if (problems.length > 0) throw new Error(`Refusing to start:\n  ${problems.join('\n  ')}`);

  /*
   * The Android app's origin and this deployment's own addresses, which for a
   * Preview are not known in advance. Production also answers on its public address.
   */
  const own = [
    'https://localhost',
    ...[
      env.VERCEL_URL,
      env.VERCEL_BRANCH_URL,
      target === 'production' ? env.VERCEL_PROJECT_PRODUCTION_URL : undefined,
    ]
      .filter((host): host is string => host !== undefined && host !== '')
      .map((host) => `https://${host}`),
  ];
  const withOwn = (list: string | undefined): string =>
    [...new Set([...(list ?? '').split(',').map((entry) => entry.trim()), ...own])]
      .filter((entry) => entry !== '')
      .join(',');

  /* The API and the website must use one Clerk instance, so the website's public key is the default. */
  const publishable =
    env.CLERK_PUBLISHABLE_KEY ??
    (env.CLERK_SECRET_KEY ? env.VITE_CLERK_PUBLISHABLE_KEY : undefined);

  return {
    ...env,
    NODE_ENV: 'production',
    APP_ENV: target === 'production' ? 'alpha' : 'staging',
    DATABASE_URL: reference,
    WEB_ORIGIN: withOwn(env.WEB_ORIGIN),
    CLERK_AUTHORIZED_PARTIES: withOwn(env.CLERK_AUTHORIZED_PARTIES),
    ...(publishable === undefined ? {} : { CLERK_PUBLISHABLE_KEY: publishable }),
  };
}

async function boot(): Promise<Express> {
  const env = vercelEnvironment(process.env);
  const config = loadConfig(env);
  assertSafeExposure(config, env);

  const logger = createLogger(config.LOG_LEVEL, false);
  const sql = createClient(config.DATABASE_URL, POOL_MAX);
  const app = createApp(config, sql, logger, undefined, {
    realtime: false,
    cloudPoolMax: POOL_MAX,
    background: waitUntil,
  });
  await assertStartupSafety(app);

  /* `main.ts` runs this daily; an instance never lives that long, so each new one does it once. */
  waitUntil(
    purgeExpiredSupport(sql).catch((error: unknown) => {
      logger.warn({ err: error }, 'support retention purge failed');
    }),
  );
  return app;
}

let booting: Promise<Express> | undefined;

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let app: Express;
  try {
    app = await (booting ??= boot());
  } catch (error) {
    /* The next request tries again: the database may only have been waking up. */
    booting = undefined;
    const reference = `err_${randomUUID()}`;
    // eslint-disable-next-line no-console
    console.error(reference, error instanceof Error ? error.message : 'boot failed');
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(
      JSON.stringify(
        buildErrorBody(
          'DEPENDENCY_UNAVAILABLE',
          'The GradTools server is not available.',
          reference,
        ),
      ),
    );
    return;
  }
  app(req, res);
}
