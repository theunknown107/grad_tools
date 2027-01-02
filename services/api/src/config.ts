/**
 * Environment configuration.
 *
 * Authority: docs/specs/25_DEPLOYMENT_AND_ENVIRONMENTS.md §25.4
 *
 * Validated with Zod at boot. The process REFUSES TO START on a missing or
 * malformed variable rather than failing later at first use, so a
 * misconfiguration is a loud startup failure instead of a 500 at 2am
 * (docs/specs/24 §24.5).
 *
 * Secrets come from the environment only. Nothing here is ever sent to the
 * browser: the API owns database access and the client never holds a
 * connection string (M5a §13).
 */

import { z } from 'zod';

const configSchema = z.object({
  /**
   * The edge header that names the client, for a deployment where `trust proxy`
   * cannot (see http/rate-limit.ts). Unset means `req.ip`. Only set it after the
   * operator `client-address` route shows the header arriving, and only behind an
   * edge that refuses client-supplied copies.
   */
  CLIENT_IP_HEADER: z.literal('cf-connecting-ip').optional(),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_ENV: z.enum(['local', 'test', 'experimental', 'staging', 'alpha']).default('local'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),

  /**
   * The interface the API binds to. Loopback by default, for local work; a
   * container sets `0.0.0.0` (the Dockerfile does).
   *
   * Binding publicly is safe because NO route is unauthenticated: the reads are
   * public by design, every `/api/v1/me` route verifies a Supabase session, and
   * the two operator writes require `OPERATOR_TOKEN` (and do not exist at all
   * without it). The bind address used to be the only thing standing between
   * those writes and the network; it is no longer the control (docs/specs/13 §T-19).
   */
  HOST: z.string().min(1).default('127.0.0.1'),

  /**
   * The operator credential for announcement entry and publication. **SECRET.**
   *
   * Unset — the default, and right for any deployment that has no operator —
   * the operator routes are not mounted: they answer 404 like any other path.
   * Set, they require `Authorization: Bearer <token>`. At least 32 characters,
   * so it cannot be a word someone guesses; generate it, never choose it.
   * Never a `VITE_` variable: it must not reach a browser bundle.
   */
  OPERATOR_TOKEN: z
    .string()
    .min(32, 'OPERATOR_TOKEN must be at least 32 characters; generate it randomly')
    .optional(),

  /**
   * The Gemini API key for AI document reading. **SECRET.** Server-only: read
   * from the environment and never a `VITE_` variable, so no browser bundle or
   * APK can hold it. Unset, the AI reading route does not exist (404) and the
   * app reads documents on the device only.
   */
  GEMINI_API_KEY: z.string().min(1).optional(),

  /**
   * The model that reads documents. Changing it is a deliberate configuration
   * change; the service never falls back to another model on its own.
   */
  GEMINI_DOCUMENT_MODEL: z.string().min(1).max(60).default('gemini-3.8-flash'),

  /**
   * How much the model reasons before answering. Routine extraction needs
   * little: `low` keeps latency and cost predictable.
   */
  GEMINI_THINKING_LEVEL: z.enum(['minimal', 'low', 'medium', 'high']).default('low'),

  /**
   * The OpenRouter API key for FREE-model document reading (docs/specs/13 §13.30).
   * **SECRET**, server-only, like GEMINI_API_KEY. When set, OpenRouter is the
   * document reader (it takes precedence over Gemini); every read is refused
   * unless the model is verified $0 for every item at that moment.
   */
  OPENROUTER_API_KEY: z.string().min(1).optional(),

  /** OpenRouter model ids. Never `openrouter/*` routers; see `assessModel`. */
  DOCUMENT_AI_PRIMARY_MODEL: z.string().min(1).max(100).default('qwen/qwen3.8-27b:free'),
  /** Tried only when the primary is ineligible or unavailable — never on a 429. */
  DOCUMENT_AI_SECONDARY_MODEL: z.string().min(1).max(100).optional(),

  /**
   * Route only to zero-data-retention endpoints that deny data collection.
   * `false` is for local development with SYNTHETIC documents only, and is
   * refused in deployed environments (`assertSafeExposure`).
   */
  DOCUMENT_AI_REQUIRE_ZDR: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),

  /** Secret. Never logged, never returned by any endpoint. */
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  /** Comma-separated CORS allowlist. No wildcard is accepted (docs/specs/13 §13.5). */
  WEB_ORIGIN: z.string().default('http://localhost:5173'),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'silent']).default('info'),

  /* -- The student cloud (M9) ---------------------------------------------- */

  /**
   * The Supabase project URL, e.g. https://<ref>.supabase.co.
   *
   * PUBLIC, not a secret: it is in every browser request already. Its presence
   * is what turns authentication on — absent, the API serves the public
   * surface only and every student route reports the feature as unavailable
   * (docs/specs/25 §25.15).
   */
  SUPABASE_URL: z.string().url().optional(),

  /**
   * The student-cloud connection string. **SECRET.**
   *
   * It must log in as a role that cannot bypass RLS: the Supabase `authenticator`
   * role, or — on a hosted project, where `authenticator` is reserved and the
   * owner cannot set its password — a dedicated login role (e.g.
   * `gradtools_runtime`: LOGIN, NOINHERIT, NOBYPASSRLS) granted membership in
   * `authenticated`. `postgres` and `service_role` both carry `bypassrls` and
   * would turn every RLS policy in the schema into decoration — the API asserts
   * the role cannot bypass RLS at startup and refuses to boot otherwise
   * (docs/specs/13 §13.17, docs/specs/48).
   */
  SUPABASE_DB_URL: z.string().min(1).optional(),

  /**
   * LEGACY (Supabase Auth only): a privileged connection used to remove the
   * `auth.users` login when an account is deleted. **SECRET.** Account DATA is
   * deleted without elevated rights since Supabase 0012; under Clerk this is
   * not used at all.
   */
  SUPABASE_ADMIN_DB_URL: z.string().min(1).optional(),

  /* -- Clerk: the authentication authority (CLERK-AUTH-MIGRATION-V1) ------- */

  /**
   * Clerk's secret key. **SECRET, SERVER ONLY** — never a `VITE_` variable,
   * never in the web or Android bundle. Its presence (with the publishable key)
   * makes Clerk the ONLY authority this API trusts: Supabase-issued sessions
   * are then not accepted at all, so there is no half-migrated state in which
   * either provider's token works.
   */
  CLERK_SECRET_KEY: z
    .string()
    .regex(/^sk_(test|live)_/, 'CLERK_SECRET_KEY must be a Clerk secret key (sk_...)')
    .optional(),

  /** Clerk's publishable key (`pk_...`). PUBLIC — the same value the web app uses. */
  CLERK_PUBLISHABLE_KEY: z
    .string()
    .regex(/^pk_(test|live)_/, 'CLERK_PUBLISHABLE_KEY must be a Clerk publishable key (pk_...)')
    .optional(),

  /**
   * Comma-separated web origins whose Clerk session tokens are accepted (the
   * token's `azp`), e.g. `https://grad-tools.vercel.app,http://localhost:5173`.
   * PUBLIC. Recommended in production.
   */
  CLERK_AUTHORIZED_PARTIES: z.string().optional(),

  /**
   * Master switch for all external source polling. Defaults off in every
   * environment (docs/specs/25 §25.4). No ingestion exists in M5a; the variable is
   * validated here so the default cannot drift.
   */

  INGESTION_ENABLED: z
    .string()
    .default('false')
    .transform((value) => value === 'true'),
});

export type Config = Omit<z.infer<typeof configSchema>, 'WEB_ORIGIN'> & {
  readonly allowedOrigins: readonly string[];
};

/**
 * Reads and validates configuration.
 *
 * Throws with every problem listed at once rather than one at a time, because
 * fixing a misconfiguration one restart per variable is miserable.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = configSchema.safeParse(env);

  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }

  const { WEB_ORIGIN, ...rest } = parsed.data;

  /*
   * A production build runs as a deployed environment. Every deployed API is
   * built from the Dockerfile, which sets NODE_ENV=production; an APP_ENV that
   * is unset (so `local`), or `local`/`experimental` copied from an example
   * file, would otherwise skip the exposure guard (WEB_ORIGIN, ZDR, Clerk
   * authorized parties) without a word. Local work and tests keep their
   * default; running the image locally means NODE_ENV=development.
   */
  if (rest.NODE_ENV === 'production' && !DEPLOYED_ENVIRONMENTS.has(rest.APP_ENV)) {
    throw new Error(
      `Invalid environment configuration:\n  NODE_ENV=production requires APP_ENV=alpha (the release) ` +
        `or staging (pre-release); got ${rest.APP_ENV}${env.APP_ENV === undefined ? ' (unset)' : ''}. ` +
        `See docs/specs/25 §25.10.`,
    );
  }

  // Half a Clerk configuration must not silently fall back to another authority.
  if ((rest.CLERK_SECRET_KEY === undefined) !== (rest.CLERK_PUBLISHABLE_KEY === undefined)) {
    throw new Error(
      'Invalid environment configuration:\n  CLERK_SECRET_KEY and CLERK_PUBLISHABLE_KEY must be set together.',
    );
  }

  return {
    ...rest,
    allowedOrigins: WEB_ORIGIN.split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin !== ''),
  };
}

/** Environments that are reached over the network by people other than the developer. */
const DEPLOYED_ENVIRONMENTS = new Set<Config['APP_ENV']>(['staging', 'alpha']);

/**
 * Refuses to start a deployed environment whose browser policy is not explicit.
 *
 * Called at boot, before the server listens. In `staging` and `alpha` the CORS
 * allowlist must be SET — the `http://localhost:5173` default would silently
 * refuse the real web app — and every origin must be `https://`, because a
 * page served over plain HTTP could be altered on the way to the student. The
 * Android app's origin, `https://localhost`, qualifies.
 *
 * Binding publicly is no longer refused: nothing unauthenticated remains to
 * expose (see `HOST` and `OPERATOR_TOKEN`).
 */
export function assertSafeExposure(config: Config, env: NodeJS.ProcessEnv = process.env): void {
  if (!DEPLOYED_ENVIRONMENTS.has(config.APP_ENV)) return;

  const problems: string[] = [];
  /*
   * The release holds real student data: it must not run on a Clerk development
   * instance (the preview's pk_test_/sk_test_ keys). Staging may.
   */
  if (
    config.APP_ENV === 'alpha' &&
    (config.CLERK_SECRET_KEY?.startsWith('sk_test_') === true ||
      config.CLERK_PUBLISHABLE_KEY?.startsWith('pk_test_') === true)
  ) {
    problems.push(
      'alpha must use a Clerk production instance (sk_live_/pk_live_), not development keys.',
    );
  }
  if (env.WEB_ORIGIN === undefined || env.WEB_ORIGIN.trim() === '') {
    problems.push(`WEB_ORIGIN must be set explicitly in ${config.APP_ENV}.`);
  }
  const insecure = config.allowedOrigins.filter((origin) => !origin.startsWith('https://'));
  if (insecure.length > 0) {
    problems.push(
      `Every WEB_ORIGIN must use https:// in ${config.APP_ENV}: ${insecure.join(', ')}`,
    );
  }
  if (!config.DOCUMENT_AI_REQUIRE_ZDR) {
    problems.push(
      `DOCUMENT_AI_REQUIRE_ZDR=false is for synthetic local testing, not ${config.APP_ENV}.`,
    );
  }
  /*
   * With Clerk as the authority the token's `azp` (the origin it was minted for)
   * is pinned ONLY when authorizedParties is set (auth/clerk.ts). Left empty,
   * Clerk does not check it, so a session token minted for another origin on the
   * SAME Clerk instance could be replayed against this API. A deployed env must
   * therefore name its origin(s) — the same ones as WEB_ORIGIN.
   */
  if (config.CLERK_SECRET_KEY !== undefined) {
    const parties = (config.CLERK_AUTHORIZED_PARTIES ?? '')
      .split(',')
      .map((party) => party.trim())
      .filter((party) => party !== '');
    if (parties.length === 0) {
      problems.push(
        `CLERK_AUTHORIZED_PARTIES must list the app origin(s) in ${config.APP_ENV}: without it ` +
          `Clerk does not pin a token's azp, so one minted for another origin on the same Clerk ` +
          `instance could be replayed.`,
      );
    }
    /* Same rule as WEB_ORIGIN: a token minted for a plain-HTTP page is not one to trust. */
    const insecureParties = parties.filter((party) => !party.startsWith('https://'));
    if (insecureParties.length > 0) {
      problems.push(
        `Every CLERK_AUTHORIZED_PARTIES origin must use https:// in ${config.APP_ENV}: ` +
          insecureParties.join(', '),
      );
    }
  }
  if (problems.length > 0) {
    throw new Error(`Refusing to start:\n  ${problems.join('\n  ')}`);
  }
}
