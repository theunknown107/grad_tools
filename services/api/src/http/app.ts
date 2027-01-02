/**
 * Express application assembly.
 *
 * Authority: docs/specs/10_API_SPECIFICATION.md §10.9, docs/specs/13_SECURITY_THREAT_MODEL.md §13.5
 *
 * Middleware order is deliberate: security headers first, then origin policy,
 * then body limits, then logging, then routes, then the terminal error
 * handler. A header applied after a route has already responded does nothing.
 */

import cors from 'cors';
import express, { type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { randomUUID } from 'node:crypto';
import type { Logger } from 'pino';
import type { Config } from '../config.js';
import { isDatabaseReachable, type Sql } from '../db/client.js';
import { createStudentRouter } from '../routes/me.js';
import {
  createAnonymousReportCeiling,
  createAnonymousReportLimiter,
  createApiLimiter,
  createWriteBudget,
} from './rate-limit.js';
import { buildOpenApiDocument, OPENAPI_ROUTE } from './openapi.js';
import { createDocumentRouter } from '../routes/documents.js';
import { type DocumentReader } from '../documents/gemini.js';
import { createOpenRouterReader } from '../documents/openrouter.js';
import { createProviderRouter, type Provider } from '../documents/router.js';
import {
  assertCloudRoleIsSafe,
  createAccountDeleter,
  createCloudClient,
  createSupabaseIdentityDeleter,
  withUser,
} from '../db/cloud.js';
import { readAcceptance } from '../account/terms-store.js';
import { startListening } from '../monitor/realtime.js';
import { authConfigFor, createVerifier, type SessionSource } from '../auth/session.js';
import {
  clerkAuthenticator,
  createClerkIdentityDeleter,
  createClerkMiddleware,
} from '../auth/clerk.js';
import { createAnnouncementRouter } from '../routes/announcements.js';
import { createReferenceRouter } from '../routes/reference.js';
import {
  createSupportRouter,
  createOperatorSupportRouter,
  createPublicSupportRouter,
} from '../routes/support.js';
import { newIncidentId } from '../support/id.js';
import { forgetSupportSubject, recordEventSafe } from '../support/store.js';
import { CURRENT_TERMS, SUPPORT_ROUTES } from '@gradtools/shared-types';
import { createErrorHandler, notFoundHandler, type IncidentRecorder } from './errors.js';

/**
 * The URL as it may be written to a log.
 *
 * A LIBRARY SEARCH IS THE ONE QUERY PARAMETER THAT REFLECTS A PERSON rather
 * than a filter (M8 §27). Students type all sorts of things into a search box,
 * and none of it needs to survive in an operational log to diagnose a request.
 * The parameter's presence is kept, its value is not.
 */
function redactQuery(url: string | undefined): string | undefined {
  if (url === undefined || !url.includes('search=')) return url;
  return url.replace(/([?&]search=)[^&]*/g, '$1[redacted]');
}

/**
 * The approved document-AI provider registry for this deployment, composed into
 * one router (docs/specs/13 §13.31). OpenRouter is preferred (it proves $0 per read);
 * Gemini is included ONLY when the operator has approved it as zero-cost for
 * this deployment, because it cannot prove $0 mechanically. Returns `null` when
 * no approved provider is configured — the AI route then does not mount and the
 * app reads documents on the device only.
 */
function buildDocumentReader(config: Config, logger: Logger): DocumentReader | null {
  const providers: Provider[] = [];
  if (config.OPENROUTER_API_KEY !== undefined) {
    providers.push({
      id: 'openrouter',
      model: config.DOCUMENT_AI_PRIMARY_MODEL,
      reader: createOpenRouterReader({
        apiKey: config.OPENROUTER_API_KEY,
        models: [config.DOCUMENT_AI_PRIMARY_MODEL, config.DOCUMENT_AI_SECONDARY_MODEL].filter(
          (id): id is string => id !== undefined,
        ),
        requireZdr: config.DOCUMENT_AI_REQUIRE_ZDR,
        log: (event) => logger.warn(event),
      }),
      capabilities: { image: true, structuredOutput: true },
      policy: { zeroCost: 'verified-per-read', enabled: true },
      priority: 1,
    });
  }
  // Gemini is deliberately NOT a routed provider: it cannot prove $0 per request
  // (its API exposes no per-request cost), and a boolean flag is not a zero-cost
  // guarantee. Under the zero-cost invariant it is ineligible and the reader is
  // left unwired (§13.31). If Gemini ever exposes a per-request cost, a
  // `verified-per-read` reader could be added here — an env flag never suffices.
  if (providers.length === 0) return null;
  return createProviderRouter(providers, { log: (event) => logger.warn(event) });
}

export function createApp(
  config: Config,
  sql: Sql,
  logger: Logger,
  /*
   * The student cloud, when this deployment has one (M9).
   *
   * Injected rather than constructed here so a test can supply an RLS-scoped
   * connection to a local database and its own verifier, and so a deployment
   * without Supabase configured simply has no student routes — rather than
   * having them and failing at the first query.
   */
  cloud?: {
    readonly sql: Sql;
    /** The ONE authority this deployment trusts: Clerk (request) or legacy Supabase (token). */
    readonly verify: SessionSource;
    /** Runs before the student routes — `clerkMiddleware()` under Clerk. */
    readonly middleware?: RequestHandler;
    readonly deleteAccount?: (userId: string) => Promise<boolean>;
    /** A stand-in for the Gemini reader, for tests. The route still needs GEMINI_API_KEY. */
    readonly documentReader?: DocumentReader;
  },
  /** What the host cannot do. A long-lived server (the default) can do all of it. */
  host: {
    /** `false`: nothing holds a `LISTEN`, and the stream route answers 204. */
    readonly realtime?: boolean;
    readonly cloudPoolMax?: number;
    /** Keeps work alive after the response where the host would freeze it (`waitUntil`). */
    readonly background?: (work: Promise<unknown>) => void;
  } = {},
): Express {
  const background = host.background ?? ((work: Promise<unknown>): void => void work);
  const app = express();

  // Express advertises itself by default; there is no reason to tell an
  // attacker which framework and version to look up (docs/specs/13 §13.5).
  app.disable('x-powered-by');

  /*
   * ONE trusted proxy hop. `trust proxy, 1` makes `req.ip` the RIGHT-most
   * `X-Forwarded-For` entry, the one the proxy appended, so a client cannot forge
   * its address by sending the header itself. The rate limiter (F1) keys on
   * `req.ip`, so this must match the deployment: too few hops lets a client
   * spoof, too many puts every caller in one bucket (docs/specs/13, M22).
   *
   * On Render the right-most entry was measured to be a rotating proxy, so a
   * deployment sets CLIENT_IP_HEADER once `client-address` shows it arrives.
   */
  app.set('trust proxy', 1);
  app.set('client ip header', config.CLIENT_IP_HEADER);

  /*
   * `<`, `>` and `&` are emitted as \uXXXX escapes in every JSON response.
   *
   * Defence in depth for M5A.5: extracted question text comes out of a PDF
   * anyone could have crafted, and a response that is never valid HTML cannot
   * be turned into markup by a client that mis-handles the content type. React
   * escaping at render is the primary defence; this closes the gap before the
   * bytes leave (docs/specs/13 §T-21, M5A.5 §21).
   */
  app.set('json escape', true);

  /*
   * Security headers.
   *
   * A JSON API needs a restrictive CSP even though it serves no HTML: it
   * costs nothing and closes the gap if a response is ever rendered in a
   * browser context. HSTS is enabled but is inert over plaintext localhost.
   */
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'same-site' },
      // docs/specs/13 §13.5 specifies DENY. helmet defaults to SAMEORIGIN, which CSP
      // frame-ancestors already overrides in modern browsers, but the header
      // should not contradict the document it is implementing.
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
    }),
  );

  /*
   * CORS with an explicit allowlist. No wildcard, ever (docs/specs/13 §13.5).
   * Requests without an Origin header (curl, server-to-server, health probes)
   * are allowed because CORS is a browser policy and blocking them would only
   * break monitoring while stopping no attack.
   *
   * ---------------------------------------------------------------------
   * THE METHODS ARE THE ONES THIS API ACTUALLY SERVES
   * ---------------------------------------------------------------------
   *
   * This said `GET, HEAD, OPTIONS` from the milestone where the API served
   * nothing but public reference reads, and was never widened when the student
   * cloud arrived with a POST to push a sync, a PUT to save a profile, a PATCH
   * to mark a notice read and a DELETE to remove an account. A browser asks
   * before it sends any of those, and an answer that omits the method it asked
   * about means the request is never made at all — so the whole mutating half
   * of the cloud was unreachable from the web app's own origin.
   *
   * What keeps this safe is the ORIGIN check above, not the method list: an
   * origin that is not on the allowlist gets no `Access-Control-Allow-Origin`
   * header at all, and the browser refuses the response whatever method it
   * used. Authorization is a bearer token, never a cookie, which is why
   * `credentials` stays false — there is no ambient authority for a cross-site
   * request to ride on.
   */
  app.use(
    cors({
      origin(origin, callback) {
        if (origin === undefined || config.allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      methods: ['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'],
      credentials: false,
      maxAge: 600,
    }),
  );

  /*
   * Rate limiting (F1), BEFORE anything reads a body. Scoped to `/api/v1` so
   * liveness/readiness are NEVER throttled: a limiter that can 429 a health probe
   * would make the platform kill a healthy container. The document-AI route adds
   * a second, stricter limiter of its own (routes/documents.ts). In-memory,
   * per-instance (see rate-limit.ts).
   */
  app.use('/api/v1', createApiLimiter());
  app.post(
    SUPPORT_ROUTES.anonymousReport,
    createAnonymousReportLimiter(),
    createAnonymousReportCeiling(),
  );

  /*
   * The small report limit has to run here: body-parser skips a body that has
   * already been read, so a limit declared on the route after the global parser
   * below never applies.
   */
  app.use(SUPPORT_ROUTES.anonymousReport, express.json({ limit: '16kb' }));

  // 1 MB body limit (docs/specs/10 §10.9).
  app.use(express.json({ limit: '1mb' }));

  /*
   * Request logging with a correlation id.
   *
   * The same id is what a 500 response returns as `reference`, so a user's bug
   * report maps to exactly one log line (docs/specs/24 §24.2).
   */
  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => {
        const id = randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      customLogLevel: (_req, res, err) => {
        if (err !== undefined || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
      // Trim the default serialisers: the full header set is noisy and is the
      // most likely accidental carrier of something sensitive.
      serializers: {
        req: (req) => ({ id: req.id, method: req.method, url: redactQuery(req.url) }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  /*
   * Liveness. Performs NO dependency checks by design: a liveness probe that
   * fails when the database blips makes the platform restart a container that
   * is working perfectly (docs/specs/10 §10.11).
   */
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  /*
   * Readiness. Reports dependency reachability and nothing else — no version,
   * no host, no connection string. Health endpoints reveal minimal
   * information (M5a §18).
   */
  app.get('/health/ready', async (_req, res) => {
    const databaseUp = await isDatabaseReachable(sql);
    res.status(databaseUp ? 200 : 503).json({
      status: databaseUp ? 'ready' : 'degraded',
      checks: { database: databaseUp ? 'up' : 'down' },
    });
  });

  /*
   * The API's own OpenAPI 3.1 description. Public and read-only: it DESCRIBES the
   * surface (so an agent can discover it), it does not expose any protected
   * operation — each of those keeps its real guard. Built once per process.
   */
  const openApiDocument = buildOpenApiDocument();
  app.get(OPENAPI_ROUTE, (_req, res) => {
    res.json(openApiDocument);
  });

  app.use(createAnnouncementRouter(sql, { operatorToken: config.OPERATOR_TOKEN }));

  /*
   * Public problem reporting (no session), so someone who cannot sign in can
   * still report it. Mounted unconditionally — it needs only the reference
   * database — and rate-limited by the `/api/v1` limiter above.
   */
  app.use(createPublicSupportRouter(sql));
  /*
   * STUDENT ROUTES ARE MOUNTED ONLY WHERE A CLOUD EXISTS.
   *
   * A deployment with no Supabase configuration serves the public surface and
   * nothing else — there is no half-configured state in which `/api/v1/me`
   * exists but cannot authorize anybody (docs/specs/25 §25.15).
   */
  /*
   * ONE AUTHORITY PER DEPLOYMENT (CLERK-AUTH-MIGRATION-V1).
   *
   * With Clerk configured, Clerk is the only authority: `clerkMiddleware()`
   * verifies requests and Supabase-issued tokens are not accepted at all.
   * Without it, the legacy Supabase verifier stays in force (rollback path).
   * Never both — there is no state in which either provider's token works.
   * The database (Supabase 0012) is keyed by the text subject either way.
   */
  const clerkKeys =
    config.CLERK_SECRET_KEY !== undefined && config.CLERK_PUBLISHABLE_KEY !== undefined
      ? { secretKey: config.CLERK_SECRET_KEY, publishableKey: config.CLERK_PUBLISHABLE_KEY }
      : undefined;
  const cloudDbUrl = config.SUPABASE_DB_URL;
  const student: typeof cloud =
    cloud ??
    (cloudDbUrl === undefined
      ? undefined
      : clerkKeys !== undefined
        ? (() => {
            const cloudSql = createCloudClient({ url: cloudDbUrl, max: host.cloudPoolMax });
            return {
              sql: cloudSql,
              verify: clerkAuthenticator,
              middleware: createClerkMiddleware({
                ...clerkKeys,
                authorizedParties: (config.CLERK_AUTHORIZED_PARTIES ?? '')
                  .split(',')
                  .map((origin) => origin.trim())
                  .filter((origin) => origin !== ''),
              }),
              /* Data under RLS as the student, then the Clerk user via Clerk's backend. */
              deleteAccount: createAccountDeleter(
                cloudSql,
                createClerkIdentityDeleter(clerkKeys.secretKey),
              ),
            };
          })()
        : config.SUPABASE_URL !== undefined
          ? (() => {
              const cloudSql = createCloudClient({ url: cloudDbUrl, max: host.cloudPoolMax });
              return {
                sql: cloudSql,
                verify: createVerifier(authConfigFor(config.SUPABASE_URL)),
                /*
                 * LEGACY: the `auth.users` login can only be removed over an
                 * admin connection. Without one, deletion reports itself
                 * unavailable rather than deleting data and leaving the login.
                 */
                ...(config.SUPABASE_ADMIN_DB_URL === undefined
                  ? {}
                  : {
                      deleteAccount: createAccountDeleter(
                        cloudSql,
                        createSupabaseIdentityDeleter(
                          createCloudClient({ url: config.SUPABASE_ADMIN_DB_URL, max: 2 }),
                        ),
                      ),
                    }),
              };
            })()
          : undefined);

  /*
   * The runtime cloud connection, exposed for the startup safety check
   * (`assertStartupSafety`). It is the SAME client the student routes use — the
   * guard must run against the connection that will actually serve data, not a
   * second one. Undefined when no student cloud is configured.
   */
  app.locals.cloudSql = student?.sql;

  if (student !== undefined) {
    /* Clerk verifies the request here, before any signed-in route reads `getAuth(req)`. */
    if (student.middleware !== undefined) app.use(student.middleware);

    /*
     * AI document reading: signed-in only, and only where an AI key is
     * configured — OpenRouter (free models only, §13.30) before Gemini. With
     * neither, the route does not exist and documents are read on the device
     * only (docs/specs/13 §13.29).
     */
    // The route exists only where an AI key is configured — never on a mere
    // injected reader — so "no key" means no route (404), unchanged. When it
    // does exist, the reader is the injected one (tests) or the approved
    // provider router; a router with no eligible provider (e.g. only Gemini,
    // which cannot prove $0) yields null, and the route stays absent.
    const aiKeyConfigured =
      config.OPENROUTER_API_KEY !== undefined || config.GEMINI_API_KEY !== undefined;
    const documentReader = aiKeyConfigured
      ? (cloud?.documentReader ?? buildDocumentReader(config, logger))
      : null;
    if (documentReader !== null) {
      app.use(
        createDocumentRouter({
          verify: student.verify,
          reader: documentReader,
          model: config.DOCUMENT_AI_PRIMARY_MODEL,
          termsAccepted: (session) =>
            withUser(
              student.sql,
              session,
              async (tx) => (await readAcceptance(tx, CURRENT_TERMS.version)) !== null,
              { provision: false },
            ),
        }),
      );
    }
    /*
     * Support data lives in the reference database, outside the cloud's cascade.
     * FIRST, while the session still works: if this fails the student can retry,
     * and once the identity is gone they cannot.
     */
    const removeAccount = student.deleteAccount;
    const deleteStudentAccount =
      removeAccount === undefined
        ? undefined
        : async (userId: string): Promise<boolean> => {
            await forgetSupportSubject(sql, userId);
            return removeAccount(userId);
          };
    app.use(
      createStudentRouter({
        cloud: student.sql,
        verify: student.verify,
        realtime: host.realtime,
        documentAi: documentReader !== null,
        ...(deleteStudentAccount === undefined ? {} : { deleteAccount: deleteStudentAccount }),
      }),
    );

    /*
     * Problem reports (OBSERVABILITY-AND-SUPPORT-V1). Authenticated, self-only,
     * and stored in the reference database (`sql`) rather than the student
     * cloud — operational data an operator must read across users.
     */
    app.use(createSupportRouter({ sql, verify: student.verify }));

    /*
     * ONE `LISTEN` FOR THE PROCESS (Phase 7B.5 §16, §29).
     *
     * The monitoring worker is a different process, so its notifications reach
     * connected browsers through the database rather than an in-memory emitter.
     * This opens the single session that hears them; the SSE route registers
     * per-connection listeners against it.
     *
     * Failing to listen is NOT fatal. Every notification is already persisted
     * and every inbox still works — what is lost is the doorbell, and a
     * deployment that refused to boot over a doorbell would be trading a real
     * outage for a cosmetic one (§25, §110).
     */
    if (host.realtime !== false) {
      void startListening(student.sql).catch(() => {
        /* Delivery is degraded; the notifications themselves are unaffected. */
      });
    }
  }

  app.use(createReferenceRouter(sql));

  /*
   * Operator observability API (OBSERVABILITY-AND-SUPPORT-V1). Mounted only
   * when an operator token is configured, behind the same bearer gate as the
   * announcement operator writes; otherwise its routes 404 like any other.
   */
  if (config.OPERATOR_TOKEN !== undefined) {
    app.use(createOperatorSupportRouter(sql, config.OPERATOR_TOKEN));
  }

  app.use(notFoundHandler);

  /*
   * The error handler records a support incident for a 5xx (echoing its
   * Incident ID to the client) and a security signal for a tripped rate limit.
   * Both are fire-and-forget against the reference database: a telemetry
   * failure never changes the response, and the id is generated synchronously
   * so the student always has one to quote.
   */
  const withinBudget = createWriteBudget();
  const recorder: IncidentRecorder = {
    recordFault(ctx) {
      const incidentId = newIncidentId();
      if (!withinBudget()) return incidentId;
      background(
        recordEventSafe(
          sql,
          {
            eventType: 'API_5XX',
            severity: 'error',
            incidentId,
            subject: ctx.subject,
            requestId: ctx.requestId,
            route: ctx.route,
            httpStatus: ctx.httpStatus,
            errorCode: 'INTERNAL_ERROR',
            platform: ctx.platform,
            appVersion: ctx.appVersion,
            metadata: { reference: ctx.reference },
          },
          logger,
        ),
      );
      return incidentId;
    },
    recordSecurity(ctx) {
      if (!withinBudget()) return;
      background(
        recordEventSafe(
          sql,
          {
            eventType: 'RATE_LIMIT_TRIGGERED',
            severity: 'security',
            subject: ctx.subject,
            requestId: ctx.requestId,
            route: ctx.route,
            httpStatus: ctx.httpStatus,
            errorCode: 'RATE_LIMITED',
            platform: ctx.platform,
            appVersion: ctx.appVersion,
          },
          logger,
        ),
      );
    },
  };
  app.use(createErrorHandler(recorder));

  return app;
}

/**
 * Fail-fast dependency check, run at startup before the server accepts traffic.
 *
 * The student cloud connection MUST use a role that cannot bypass RLS
 * (`authenticator`), because RLS is the entire authorization model for student
 * data (docs/specs/13 §13.17). `assertCloudRoleIsSafe` proves that against the live
 * connection; wiring it here — on the same client `createApp` gave the student
 * routes — is what turns "documented" into "enforced". A misconfigured
 * `SUPABASE_DB_URL` (e.g. `postgres`/`service_role`, which carry `bypassrls`)
 * makes this reject, and `main.ts` exits rather than serve data with RLS off.
 *
 * A no-op when no student cloud is configured: there is nothing to serve and
 * nothing to guard.
 */
export async function assertStartupSafety(app: Express): Promise<void> {
  const cloudSql = app.locals.cloudSql as Sql | undefined;
  if (cloudSql !== undefined) await assertCloudRoleIsSafe(cloudSql);
}
