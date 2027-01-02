/**
 * The student's own data.
 *
 * Authority: docs/specs/10 §10.16 · docs/specs/13 §13.17 · M9 §14, §41, §42, §43
 *
 * ---------------------------------------------------------------------------
 * THERE IS NO IDENTIFIER IN ANY PATH HERE
 * ---------------------------------------------------------------------------
 *
 * Every route is `me`. The owner comes from a signature this server verified,
 * so there is nothing in a URL for a caller to substitute and no parameter that
 * could name somebody else's records (M9 §42). IDOR is not defended against on
 * these routes; it has no surface to attack.
 *
 * Ownership is then enforced a second time, by the database, because every
 * query runs inside `withUser` and every table is RLS-scoped to `auth.uid()`.
 * A mistake in this file returns the caller's own rows, not another student's.
 *
 * ---------------------------------------------------------------------------
 * THE PUBLIC/PRIVATE LINE
 * ---------------------------------------------------------------------------
 *
 * Reference data, announcements and the question-paper library stay public and
 * unauthenticated (docs/specs/10 §10.14, §10.15). Everything in this file requires a
 * session, and nothing that used to be local has been made public by acquiring
 * a cloud copy (M9 §43).
 */

import { Router, type Request, type Response } from 'express';
import express from 'express';
import { z } from 'zod';
import {
  CURRENT_TERMS,
  STUDENT_ROUTES,
  TERMS_ROUTES,
  profileInputSchema,
  syncPushSchema,
  termsAcceptanceInputSchema,
  type CloudProfile,
  type SyncOutcome,
  type SyncRecord,
} from '@gradtools/shared-types';
import type { Sql } from '../db/client.js';
import { withUser } from '../db/cloud.js';
import {
  markAllRead,
  NOTIFICATION_STATES,
  readInbox,
  setNotificationState,
  unreadCount,
} from '../monitor/inbox.js';
import { addListener, forClient, MAX_CONNECTIONS_PER_USER } from '../monitor/realtime.js';
import { requireSession, sessionOf, type SessionSource } from '../auth/session.js';
import { supportIdFor } from '../support/id.js';
import { acceptTerms, readAcceptance } from '../account/terms-store.js';
import { ApiError, notFound } from '../http/errors.js';
import {
  COLLECTION_TABLES,
  pullChanges,
  pushRecord,
  readProfile,
  upsertProfile,
} from '../student/store.js';

export interface StudentRouterDeps {
  readonly cloud: Sql;
  readonly verify: SessionSource;
  /**
   * Present only where an admin connection is configured. Returns false when
   * the account was already gone, so "deleted" and "there was nothing to
   * delete" stay distinguishable (docs/specs/25 §25.15).
   */
  readonly deleteAccount?: (userId: string) => Promise<boolean>;
  /** `false` where nothing can ring the doorbell (a serverless host). */
  readonly realtime?: boolean | undefined;
  /** Whether this deployment can read documents with AI, so the app offers it only then. */
  readonly documentAi?: boolean;
}

export function createStudentRouter(deps: StudentRouterDeps): Router {
  const router = Router();
  const guard = requireSession(deps.verify);

  /*
   * Student data is NEVER cacheable, anywhere, by anyone. `no-store` on every
   * response in this file, set once so no individual handler can forget.
   */
  router.use('/api/v1/me', (_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    next();
  });

  /* ---------------------------------------------------------------------- */
  /* Who am I                                                               */
  /* ---------------------------------------------------------------------- */

  /**
   * The signed-in student, and whether they have a profile yet.
   *
   * The email is echoed from the VERIFIED token for display only. It is not
   * read from the database and nothing is looked up by it (M9 §12).
   */
  router.get(STUDENT_ROUTES.me, guard, async (req: Request, res: Response) => {
    const session = sessionOf(req);
    // Profile and Terms acceptance are read in ONE RLS-scoped transaction, so the
    // onboarding gate sees a consistent view of both in a single round trip.
    const { profile, terms } = await withUser(deps.cloud, session, async (tx) => ({
      profile: await readProfile(tx),
      terms: await readAcceptance(tx, CURRENT_TERMS.version),
    }));

    res.json({
      identity: {
        userId: session.userId,
        email: typeof session.claims.email === 'string' ? session.claims.email : null,
        provider:
          typeof (session.claims as { app_metadata?: { provider?: unknown } }).app_metadata
            ?.provider === 'string'
            ? (session.claims as { app_metadata: { provider: string } }).app_metadata.provider
            : null,
        /*
         * The Support ID a student quotes when reporting a problem. Derived
         * from the verified subject (support/id.ts), so it exposes neither the
         * Clerk user id nor the Supabase uuid, and is stable for this account.
         */
        supportId: supportIdFor(session.userId),
      },
      profile,
      /* A student with no cloud profile has not finished onboarding. */
      onboarded: profile !== null,
      /*
       * Terms gate state (TERMS-AND-ONBOARDING). `currentVersion` is what the
       * client must have accepted; `terms` is this account's acceptance of it,
       * or null. The onboarding gate reads this — never localStorage.
       */
      termsCurrentVersion: CURRENT_TERMS.version,
      terms,
      documentAi: deps.documentAi === true,
    });
  });

  /* ---------------------------------------------------------------------- */
  /* Terms & Conditions acceptance                                          */
  /* ---------------------------------------------------------------------- */

  /**
   * Records the authenticated user's acceptance of the CURRENT Terms version.
   *
   * The client sends the exact version it displayed; any other version is
   * refused, so a stale tab cannot record acceptance of terms the user never
   * saw. The write is RLS-scoped to the verified subject and idempotent, and the
   * stored record (version + timestamp) is returned so the client can confirm it
   * persisted before advancing — acceptance is never assumed on the client.
   */
  router.post(
    TERMS_ROUTES.acceptance,
    guard,
    express.json({ limit: '4kb' }),
    async (req: Request, res: Response) => {
      const session = sessionOf(req);
      const { version } = termsAcceptanceInputSchema.parse(req.body);
      if (version !== CURRENT_TERMS.version) {
        throw new ApiError(
          'VALIDATION_FAILED',
          'Those are not the current Terms. Reload and try again.',
        );
      }
      const acceptance = await withUser(deps.cloud, session, (tx) => acceptTerms(tx, version));
      res.status(201).json(acceptance);
    },
  );

  /* ---------------------------------------------------------------------- */
  /* The profile                                                            */
  /* ---------------------------------------------------------------------- */

  /**
   * Create or update the profile.
   *
   * `baseRevision` is how a second device is stopped from silently overwriting
   * the first. Absent means "I am creating this"; present and stale means
   * CONFLICT, returned with the server's version so the student can choose
   * (M9 §28).
   */
  router.put(
    STUDENT_ROUTES.meProfile,
    guard,
    express.json({ limit: '32kb' }),
    async (req: Request, res: Response) => {
      const session = sessionOf(req);
      const input = profileInputSchema.parse(req.body);

      const outcome = await withUser(deps.cloud, session, (tx) => upsertProfile(tx, input));

      if (outcome.kind === 'conflict') {
        res.status(409).json({
          error: {
            code: 'CONFLICT',
            message: 'This profile changed on another device.',
          },
          server: outcome.server,
        });
        return;
      }

      res.json(outcome.profile satisfies CloudProfile);
    },
  );

  /* ---------------------------------------------------------------------- */
  /* Sync                                                                   */
  /* ---------------------------------------------------------------------- */

  /**
   * Pull everything that changed since a cursor.
   *
   * Deletions are INCLUDED, without content. A deletion is a change like any other, and a pull
   * that omitted them would resurrect deleted records on the next push
   * (M9 §68).
   */
  router.get(STUDENT_ROUTES.meSync, guard, async (req: Request, res: Response) => {
    const session = sessionOf(req);
    const rawSince = req.query.since;
    const since =
      typeof rawSince === 'string' && rawSince !== '' && !Number.isNaN(Date.parse(rawSince))
        ? new Date(rawSince).toISOString()
        : null;

    const { cursor, ...result } = await withUser(deps.cloud, session, async (tx) => {
      const [clock] = await tx<{ at: Date }[]>`SELECT now() - interval '2 minutes' AS at`;
      return {
        cursor: (clock as { at: Date }).at.toISOString(),
        profile: await readProfile(tx),
        records: await pullChanges(tx, since),
      };
    });

    res.json({
      ...result,
      // The cursor the client should send next time. The DATABASE's clock, which
      // also stamps the rows, minus the longest a request may run (vercel.json
      // `maxDuration`): a change is stamped when its transaction starts, so one
      // still being saved during this pull would otherwise be skipped for good.
      // The overlap sends some records twice; the client ignores repeats.
      syncedAt: cursor,
    } satisfies { profile: CloudProfile | null; records: SyncRecord[]; syncedAt: string });
  });

  /**
   * Push local changes.
   *
   * EVERY RECORD GETS ITS OWN OUTCOME. A push is not all-or-nothing: one
   * conflicting attendance row must not prevent six other edits from landing,
   * and the student needs to be told precisely which record needs them.
   */
  router.post(
    STUDENT_ROUTES.meSync,
    guard,
    express.json({ limit: '2mb' }),
    async (req: Request, res: Response) => {
      const session = sessionOf(req);
      const push = syncPushSchema.parse(req.body);

      if (push.records.length > 500) {
        throw new ApiError('VALIDATION_FAILED', 'Too many records in one sync. Send fewer.');
      }

      const outcomes = await withUser(deps.cloud, session, async (tx) => {
        const profile = await readProfile(tx);
        if (profile === null) {
          throw new ApiError(
            'VALIDATION_FAILED',
            'Set up your profile before syncing academic records.',
          );
        }
        /*
         * TERMS ARE ENFORCED HERE, not just by the client (M9 §… terms gate).
         * The honest client withholds the upload until the current Terms are
         * accepted (useSync), but a stale or modified client — or any caller
         * with a valid token and an existing profile — must not be able to
         * write records the server considers unauthorised. Mirrors the profile
         * guard above; refuses the UPLOAD only, local data is untouched.
         */
        if ((await readAcceptance(tx, CURRENT_TERMS.version)) === null) {
          throw new ApiError(
            'VALIDATION_FAILED',
            'Accept the current Terms before syncing academic records.',
          );
        }

        const results: SyncOutcome[] = [];
        for (const record of push.records) {
          results.push(await pushRecord(tx, profile.id, record));
        }
        return results;
      });

      res.json({ outcomes, syncedAt: new Date().toISOString() });
    },
  );

  /* ---------------------------------------------------------------------- */
  /* Export                                                                 */
  /* ---------------------------------------------------------------------- */

  /**
   * Everything the cloud holds about this student (M9 §35).
   *
   * Produced through the same RLS-scoped connection as every other read, so
   * "only their own records" is a database guarantee rather than a filter
   * somebody remembered to write. No token, no provider secret and no internal
   * identifier belonging to anyone else appears in it.
   */
  router.get(STUDENT_ROUTES.meExport, guard, async (req: Request, res: Response) => {
    const session = sessionOf(req);

    const payload = await withUser(deps.cloud, session, async (tx) => {
      const profile = await readProfile(tx);
      const records: Record<string, unknown[]> = {};
      for (const collection of Object.keys(COLLECTION_TABLES)) {
        const rows = await pullChanges(tx, null, collection);
        records[collection] = rows.map((row) => ({
          id: row.id,
          ...row.data,
          updatedAt: row.updatedAt,
          deletedAt: row.deletedAt,
        }));
      }
      return { profile, records };
    });

    res.setHeader('Content-Disposition', 'attachment; filename="gradtools-export.json"');
    res.json({
      exportedAt: new Date().toISOString(),
      format: 'gradtools.student.v1',
      identity: {
        userId: session.userId,
        email: typeof session.claims.email === 'string' ? session.claims.email : null,
      },
      ...payload,
    });
  });

  /* ---------------------------------------------------------------------- */
  /* Deletion                                                               */
  /* ---------------------------------------------------------------------- */

  /**
   * Delete the account and everything in it.
   *
   * COMPLETE DELETION IS THE DEFAULT and there is no retention exception
   * (M9 §34). Removing the `accounts` row (as the user, under RLS) cascades
   * through every student table by foreign key, so there is no list of tables
   * here to fall out of date — the schema deletes itself. Only then is the
   * identity (the Clerk user) deleted, server-side (db/cloud.ts). Support reports
   * and events live in another database and go first (`forgetSupportSubject`).
   *
   * Local data on the device is NOT touched by this route, and the interface
   * says so: it is the student's copy, on their machine, and deleting the cloud
   * account is not consent to wipe their phone (M9 §36).
   */
  /* ---------------------------------------------------------------------- */
  /* Notifications                                                          */
  /* ---------------------------------------------------------------------- */

  /**
   * What the monitor decided this student should know about.
   *
   * The rows were created by a background run, through a role that cannot read
   * them back (Supabase 0009). This is the only path that reads them, and it
   * runs inside `withUser` — so "only their own" is the database's answer, not
   * a filter written here (§47, §79).
   */
  router.get(STUDENT_ROUTES.meNotifications, guard, async (req: Request, res: Response) => {
    const session = sessionOf(req);
    const payload = await withUser(deps.cloud, session, async (tx) => ({
      notifications: await readInbox(tx),
      unread: await unreadCount(tx),
    }));
    res.json(payload);
  });

  /**
   * The doorbell: server-sent events for this student's own notifications.
   *
   * ---------------------------------------------------------------------------
   * SSE, NOT A WEBSOCKET
   * ---------------------------------------------------------------------------
   *
   * Everything here travels one way: the server has news, the browser renders
   * it. Marking something read is an ordinary PATCH that already exists and
   * already works when the stream is down. A WebSocket would buy a channel back
   * to the server that nothing needs, and cost a second protocol to
   * authenticate, proxy, scale and debug (§15).
   *
   * SSE is an HTTP GET that does not end. Every piece of infrastructure in front
   * of it already understands it.
   *
   * ---------------------------------------------------------------------------
   * WHOSE STREAM IT IS, IS NOT UP FOR DISCUSSION
   * ---------------------------------------------------------------------------
   *
   * The user comes from `guard`, which is the same verified token every other
   * route on this router uses. There is no `?user_id=`, no path parameter and
   * no body — so there is nothing for an attacker to change (§17, §20, §71).
   * A listener is registered in the set belonging to that id and no other, so
   * B's connection is not filtered out of A's events; it is never in the set
   * those events are delivered to (§19).
   *
   * THE STREAM IS A HINT, NOT THE RECORD. It replays nothing on reconnect and
   * guarantees nothing about what was missed — `GET /me/notifications` is the
   * authority, and the client reads it on connect (§22, §26, §74).
   */
  router.get(STUDENT_ROUTES.meNotificationsStream, guard, (req: Request, res: Response) => {
    /*
     * 204 is how SSE tells a client not to reconnect. Holding a function open
     * for every student would use up the free plan to deliver nothing.
     */
    if (deps.realtime === false) {
      res.status(204).end();
      return;
    }
    const session = sessionOf(req);

    const send = (event: string, data: unknown): void => {
      /* The SSE frame: a name, a line of JSON, and a blank line to flush it. */
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const stop = addListener(session.userId, (created) => {
      send('notification.created', forClient(created));
    });

    /* §150, §154. Refusing is better than growing without bound; the inbox is
     * unaffected, and the student has three other tabs already working. */
    if (stop === null) {
      throw new ApiError(
        'VALIDATION_FAILED',
        `This account already has ${String(MAX_CONNECTIONS_PER_USER)} live connections open. ` +
          `Close one, or reload — your notifications are unaffected.`,
      );
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      /* Proxies that buffer turn a stream into a very slow page. */
      'X-Accel-Buffering': 'no',
    });
    send('ready', { ok: true });

    /*
     * A comment line every 25 seconds. It is not a poll and asks the client for
     * nothing: it exists because an idle connection is indistinguishable from a
     * dead one to anything in between, and 30s is a common proxy idle timeout
     * (§27, §153).
     */
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 25_000);
    heartbeat.unref?.();

    /*
     * THE CLEANUP IS THE WHOLE POINT OF THE ENDPOINT'S SAFETY. Without it the
     * listener — and through it this response object — outlives the connection,
     * which is how a streaming route runs a server out of memory over a week
     * (§28, §151).
     */
    const close = (): void => {
      clearInterval(heartbeat);
      stop();
    };
    req.on('close', close);
    res.on('close', close);
  });

  /**
   * Mark one read or dismissed.
   *
   * A NOT-FOUND FOR SOMEBODY ELSE'S ID, and the same not-found for an id that
   * never existed (§48). RLS scopes the UPDATE to the caller's rows, so the
   * distinction is invisible here — which is exactly what stops this route
   * confirming that a given notification belongs to someone.
   */
  router.patch(
    STUDENT_ROUTES.meNotification,
    guard,
    express.json({ limit: '4kb' }),
    async (req: Request, res: Response) => {
      const session = sessionOf(req);
      const body = z.object({ state: z.enum(NOTIFICATION_STATES) }).parse(req.body);

      /*
       * Express types a route parameter as possibly repeated. A UUID that is
       * not a UUID is a not-found rather than a 500 from the database, and
       * checking the shape here is what keeps it that way.
       */
      const raw = req.params['id'];
      const id = typeof raw === 'string' ? raw : '';
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound('notification');

      const updated = await withUser(deps.cloud, session, (tx) =>
        setNotificationState(tx, id, body.state),
      );
      if (updated === null) throw notFound('notification');
      res.json({ notification: updated });
    },
  );

  /** §83. Everything unread becomes read, in one statement, for this student. */
  router.post(STUDENT_ROUTES.meNotificationsRead, guard, async (req: Request, res: Response) => {
    const session = sessionOf(req);
    const marked = await withUser(deps.cloud, session, (tx) => markAllRead(tx));
    res.json({ marked });
  });

  router.delete(STUDENT_ROUTES.me, guard, async (req: Request, res: Response) => {
    const session = sessionOf(req);
    const deleteAccount = deps.deleteAccount;

    if (deleteAccount === undefined) {
      throw new ApiError(
        'DEPENDENCY_UNAVAILABLE',
        'Account deletion is not available on this deployment. See docs/specs/25 §25.15.',
      );
    }

    const removed = await deleteAccount(session.userId);
    /*
     * `deleted: true` either way. An account that is already gone is the state
     * the student asked for, and reporting "there was nothing to delete" would
     * be a distinction that only matters to us.
     */
    res.status(200).json({ deleted: true, existed: removed });
  });

  return router;
}

/** Kept so a caller cannot import a not-found helper by accident. */
export { notFound };
