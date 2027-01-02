/**
 * Announcements and notifications, joined on the device.
 *
 * Authority: docs/specs/12 §12.12 · M7 §13, §15, §22, §40
 *
 * The server returns a feed identical for every visitor. Everything personal —
 * which notices matter, which have been read, which are muted — happens here,
 * from data that never leaves the browser (M7 §40).
 */

import { useCallback, useEffect, useMemo } from 'react';
import { SOURCE_ROUTES, type Announcement } from '@gradtools/shared-types';
import {
  buildNotifications,
  DEFAULT_PREFERENCES,
  markAllRead,
  markState,
  unreadCount,
  type Notification,
  type NotificationPreferences,
  type NotificationRecord,
  type NotificationState,
} from '../domain/notifications.js';
import { sortForStudent, type StudentContext } from '../domain/announcements.js';
import { useRepositories } from '../repositories/context.js';
import { NOT_CONNECTED, apiBaseUrl, apiConfigured } from '../repositories/reference.js';
import {
  VTU_ANNOUNCEMENTS_SNAPSHOT,
  VTU_SNAPSHOT_CAPTURED_AT,
} from '../data/vtu-announcements-snapshot.js';
import { publish, storeFor, useShared, type SharedStore } from './shared-store.js';
import { useProfile, useSemesters } from './useCollection.js';
import { buildSemesterViews, currentSemester } from '../domain/academics.js';
import { branchNameForCode, parseUsn, semesterFromAdmission } from '../domain/usn.js';
import { VTU_COLLEGES } from '@gradtools/vtu-catalogue/data';

/* -------------------------------------------------------------------------- */
/* The feed                                                                   */
/* -------------------------------------------------------------------------- */

export interface AnnouncementsState {
  readonly items: readonly Announcement[];
  readonly total: number;
  readonly loading: boolean;
  readonly error: string | null;
  /** Set when the live feed is unreachable and the bundled VTU snapshot is shown. */
  readonly snapshotAt: string | null;
  readonly reload: () => void;
}

type FeedSnapshot = Omit<AnnouncementsState, 'reload'>;

const FEED_INITIAL: FeedSnapshot = {
  items: [],
  total: 0,
  loading: true,
  error: null,
  snapshotAt: null,
};

/**
 * The bundled VTU snapshot, filtered as the live query would be. Shown only
 * when the live feed cannot be reached, and always labelled as a snapshot.
 */
function snapshotFor(query: string): FeedSnapshot {
  const category = new URLSearchParams(query).get('category');
  const items = VTU_ANNOUNCEMENTS_SNAPSHOT.filter(
    (item) => category === null || item.category === category,
  );
  return {
    items,
    total: items.length,
    loading: false,
    error: null,
    snapshotAt: VTU_SNAPSHOT_CAPTURED_AT,
  };
}

/**
 * One feed per query per app session, shared by every consumer.
 *
 * The shell's badge, the Notifications page, the Dashboard and Announcements
 * used to hold a `useState` feed each: every mount fetched again, and the shell
 * — which never remounts — kept whatever it fetched first, so a notice
 * published while the app was open reached the page but never the badge. Now
 * they read one shared store (see `shared-store.ts`), keyed on the repository
 * bundle like the read state, so a test or a new account scope starts fresh.
 */
const feedKeys = new WeakMap<object, Map<string, object>>();
const inFlight = new WeakMap<SharedStore<FeedSnapshot>, Promise<FeedSnapshot>>();
/** When each feed last came back from the server, successfully. */
const loadedAt = new WeakMap<SharedStore<FeedSnapshot>, number>();

/**
 * How old the feed may be before a consumer that mounts refreshes it. Pages
 * are lazy-loaded, so a page mounts moments after the shell's first fetch has
 * finished; without this it would ask again for what just arrived.
 */
const MOUNT_REFRESH_AFTER_MS = 30_000;

function feedStore(scope: object, query: string): SharedStore<FeedSnapshot> {
  let byQuery = feedKeys.get(scope);
  if (byQuery === undefined) {
    byQuery = new Map();
    feedKeys.set(scope, byQuery);
  }
  let key = byQuery.get(query);
  if (key === undefined) {
    key = {};
    byQuery.set(query, key);
  }
  return storeFor<FeedSnapshot>(key, () => FEED_INITIAL);
}

/** The API's largest page (`MAX_LIMIT` in `routes/announcements.ts`). */
const PAGE_SIZE = 100;

/**
 * Every published notice matching `query`, page by page, in the server's order.
 *
 * Relevance and read state are decided on the device, so the device needs the
 * whole feed: taking only the API's default first page meant a notice for this
 * student that sat behind twenty newer ones never reached Notifications or the
 * badge. A notice published between two page requests shifts the later pages,
 * so a repeated id is dropped. Any failed page fails the whole read: a feed
 * missing its older half must not be presented as complete.
 */
async function fetchWholeFeed(query: string): Promise<{ data: Announcement[]; total: number }> {
  if (!apiConfigured()) throw new Error(NOT_CONNECTED);
  const data: Announcement[] = [];
  const seen = new Set<string>();
  let total = 0;
  let offset = 0;
  for (;;) {
    const params = new URLSearchParams(query);
    params.set('limit', String(PAGE_SIZE));
    params.set('offset', String(offset));
    const response = await fetch(`${apiBaseUrl()}${SOURCE_ROUTES.announcements}?${params}`);
    if (!response.ok) throw new Error(String(response.status));
    const page = (await response.json()) as { data: Announcement[]; total: number };
    total = page.total;
    for (const item of page.data) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      data.push(item);
    }
    offset += page.data.length;
    if (page.data.length === 0 || offset >= total) return { data, total };
  }
}

/**
 * Fetches the feed, joining a request already under way rather than sending a
 * second identical one. Never rejects: a failure becomes the error state.
 */
function requestFeed(store: SharedStore<FeedSnapshot>, query: string): Promise<FeedSnapshot> {
  const pending = inFlight.get(store);
  if (pending !== undefined) return pending;

  const request = fetchWholeFeed(query)
    .then(
      (body): FeedSnapshot => {
        loadedAt.set(store, Date.now());
        return {
          items: body.data,
          total: body.total,
          loading: false,
          error: null,
          snapshotAt: null,
        };
      },
      // A feed that cannot be reached falls back to the bundled VTU snapshot,
      // labelled as such, rather than an empty state that would read as
      // "there is nothing to tell you".
      (): FeedSnapshot => snapshotFor(query),
    )
    .finally(() => {
      inFlight.delete(store);
    });
  inFlight.set(store, request);
  return request;
}

/** Refetches in the background and publishes the result to every consumer. */
function refreshFeed(store: SharedStore<FeedSnapshot>, query: string): void {
  void requestFeed(store, query).then((next) => {
    publish(store, next);
  });
}

/**
 * Published announcements from the API.
 *
 * NO STUDENT CONTEXT IS SENT — not a branch, not a semester, not an optional
 * hint. The request is identical for every visitor, which is what makes the
 * feed impossible to personalise server-side and therefore impossible to
 * profile from.
 *
 * FRESHNESS WITHOUT POLLING. The first consumer loads the feed; returning to
 * the tab refreshes it; and a consumer that mounts later (a navigation)
 * refreshes it quietly once it is older than `MOUNT_REFRESH_AFTER_MS`. A
 * refresh keeps what is on screen until the answer arrives, so only the first
 * load and an explicit retry show a loading state.
 */
export function useAnnouncements(category?: string, source?: string): AnnouncementsState {
  const scope = useRepositories();
  const params = new URLSearchParams();
  if (category !== undefined && category !== 'all') params.set('category', category);
  if (source !== undefined && source !== 'all') params.set('source', source);
  const query = params.toString();

  const store = feedStore(scope, query);
  const snapshot = useShared(store, () => requestFeed(store, query));

  useEffect(() => {
    // A navigation refreshes a feed that has gone stale, and joins a load that
    // is still running rather than starting a second one.
    const age = Date.now() - (loadedAt.get(store) ?? 0);
    if (inFlight.has(store) || age > MOUNT_REFRESH_AFTER_MS) refreshFeed(store, query);

    const onFocus = (): void => {
      refreshFeed(store, query);
    };
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') refreshFeed(store, query);
    };
    window.addEventListener('focus', onFocus);
    // The Android app coming back from the background (Capacitor).
    document.addEventListener('resume', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('resume', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [store, query]);

  const reload = useCallback(() => {
    publish(store, { ...store.snapshot, loading: true, error: null });
    refreshFeed(store, query);
  }, [store, query]);

  return { ...snapshot, reload };
}

/* -------------------------------------------------------------------------- */
/* Student context                                                            */
/* -------------------------------------------------------------------------- */

/**
 * What the device knows about the student, for relevance.
 *
 * The semester comes from the degree first and the profile second: a semester
 * marked in progress is something the student maintains, while the profile
 * field is a number they typed once and may not have revisited.
 */
export function useStudentContext(): StudentContext {
  const { profile } = useProfile();
  const { items: semesters } = useSemesters();

  return useMemo(() => {
    const inProgress = currentSemester(buildSemesterViews(semesters, []));
    /*
     * The USN fills in what the profile leaves blank: its college code, branch
     * code and admission year. On the device only; nothing here is sent.
     */
    const usn = parseUsn(profile?.usn);
    const college =
      usn === null
        ? null
        : (VTU_COLLEGES.entries.find((entry) => entry.code === usn.collegeCode)?.name ?? null);
    return {
      schemeId: profile?.schemeId ?? null,
      branchName: profile?.branch ?? (usn === null ? null : branchNameForCode(usn.branchCode)),
      collegeName: profile?.collegeName ?? college,
      currentSemester:
        inProgress?.number ??
        profile?.currentSemester ??
        (usn === null ? null : semesterFromAdmission(usn.admissionYear, new Date())),
    };
  }, [profile, semesters]);
}

/* -------------------------------------------------------------------------- */
/* Notifications                                                              */
/* -------------------------------------------------------------------------- */

export interface NotificationsState {
  readonly notifications: readonly Notification[];
  readonly unread: number;
  readonly preferences: NotificationPreferences;
  readonly loading: boolean;
  readonly setState: (announcement: Announcement, state: NotificationState) => Promise<void>;
  readonly readAll: () => Promise<void>;
  readonly savePreferences: (preferences: NotificationPreferences) => Promise<void>;
}

interface NotificationStore {
  readonly records: readonly NotificationRecord[];
  readonly preferences: NotificationPreferences;
  readonly loading: boolean;
}

const EMPTY_STORE: NotificationStore = {
  records: [],
  preferences: DEFAULT_PREFERENCES,
  loading: true,
};

/**
 * The notification list for this device.
 *
 * READ STATE IS SHARED ACROSS EVERY CONSUMER. It used to live in a `useState`
 * inside this hook, so the shell's badge, the notifications page and the
 * settings screen each held their own copy: pressing "Mark all read" cleared
 * the page and left the badge still saying 9+ until the app was reloaded. One
 * store beside the repository fixes all four consumers at once — see
 * `shared-store.ts`.
 *
 * `now` is taken once per hook call rather than per render, so priority and
 * "days left" cannot flicker between two renders of the same screen.
 */
export function useNotifications(announcements: readonly Announcement[]): NotificationsState {
  const repository = useRepositories().notifications;
  const context = useStudentContext();
  const store = storeFor<NotificationStore>(repository, () => EMPTY_STORE);

  const { records, preferences, loading } = useShared(store, async () => {
    const [loadedRecords, loadedPreferences] = await Promise.all([
      repository.listStates(),
      repository.getPreferences(),
    ]);
    return {
      records: loadedRecords,
      preferences: loadedPreferences ?? DEFAULT_PREFERENCES,
      loading: false,
    };
  });

  const now = useMemo(() => new Date(), []);

  const notifications = useMemo(
    () => buildNotifications(announcements, records, context, preferences, now),
    [announcements, records, context, preferences, now],
  );

  /*
   * Every write reads the CURRENT snapshot rather than a value captured when
   * the callback was built, so two consumers writing in the same tick cannot
   * overwrite one another with a stale list.
   */
  const saveRecords = useCallback(
    async (next: readonly NotificationRecord[]) => {
      publish(store, { ...store.snapshot, records: next });
      await repository.saveStates(next);
    },
    [repository, store],
  );

  const setState = useCallback(
    async (announcement: Announcement, state: NotificationState) => {
      await saveRecords(
        markState(store.snapshot.records, announcement, state, new Date().toISOString()),
      );
    },
    [saveRecords, store],
  );

  const readAll = useCallback(async () => {
    await saveRecords(markAllRead(store.snapshot.records, notifications, new Date().toISOString()));
  }, [saveRecords, notifications, store]);

  const savePreferences = useCallback(
    async (next: NotificationPreferences) => {
      publish(store, { ...store.snapshot, preferences: next });
      await repository.savePreferences(next);
    },
    [repository, store],
  );

  return {
    notifications,
    unread: unreadCount(notifications),
    preferences,
    loading,
    setState,
    readAll,
    savePreferences,
  };
}

/** The student's feed, ordered by relevance then urgency then recency. */
export function useSortedAnnouncements(
  announcements: readonly Announcement[],
): readonly Announcement[] {
  const context = useStudentContext();
  const now = useMemo(() => new Date(), []);
  return useMemo(() => sortForStudent(announcements, context, now), [announcements, context, now]);
}
