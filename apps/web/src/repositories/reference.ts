/**
 * Reference-data repository.
 *
 * Authority: M5a §12, docs/specs/07 §The repository boundary
 *
 * This is the FIRST repository that actually crosses the network. Student
 * repositories stay local and unchanged (docs/specs/33 §33.3): the split is the
 * point, not an accident of implementation order.
 *
 *   Reference data (public)   ->  API  ->  PostgreSQL
 *   Student data   (private)  ->  IndexedDB, and nowhere else
 *
 * Responses are parsed through the SHARED Zod contract, so a server that
 * drifts from the contract fails here with a clear error rather than causing a
 * confusing render further downstream.
 */

import { accountsEnabled } from '../lib/accounts.js';
import {
  API_ROUTES,
  branchSchema,
  errorResponseSchema,
  listResponseSchema,
  ruleSetMetaSchema,
  schemeSchema,
  subjectSchema,
  syllabusModuleSchema,
  universitySchema,
  type Branch,
  type RuleSetMeta,
  type Scheme,
  type Subject,
  type SubjectQuery,
  type SyllabusModule,
  type University,
} from '@gradtools/shared-types';

export interface ReferenceRepository {
  listUniversities(signal?: AbortSignal): Promise<University[]>;
  listSchemes(signal?: AbortSignal): Promise<Scheme[]>;
  listBranches(signal?: AbortSignal): Promise<Branch[]>;
  listSubjects(query: SubjectQuery, signal?: AbortSignal): Promise<Subject[]>;
  /** `collegeId` selects a college-specific rule set, falling back to scheme-wide. */
  getSchemeRules(schemeId: string, collegeId?: string, signal?: AbortSignal): Promise<RuleSetMeta>;
  /** By subject **id**, not code: a code does not identify one subject (M4.1 §2). */
  listSyllabus(subjectId: string, signal?: AbortSignal): Promise<SyllabusModule[]>;
}

/**
 * A failure the UI can describe to a student.
 *
 * `kind` separates "we could not reach the server" from "the server said no",
 * because the two deserve different copy and only the first is worth a retry
 * button (docs/specs/04 §4.6).
 */
export class ReferenceError extends Error {
  readonly kind: 'network' | 'server' | 'contract' | 'unconfigured';

  constructor(kind: 'network' | 'server' | 'contract' | 'unconfigured', message: string) {
    super(message);
    this.name = 'ReferenceError';
    this.kind = kind;
  }
}

/**
 * The base URL of the API.
 *
 * Public configuration only: `VITE_` variables are compiled into the browser
 * bundle, so a secret must never be read here. The database URL lives on the
 * server and the browser never sees it (M5a §13).
 *
 * Unset, development talks to the local API and a production build talks to
 * its own origin. A production bundle must never fall back to localhost: on a
 * phone that is the phone itself, and every request would fail silently. A
 * staging site or the Android app on another origin sets `VITE_API_URL`.
 */
export function apiBaseUrl(): string {
  const configured: unknown = import.meta.env.VITE_API_URL;
  if (typeof configured === 'string' && configured !== '') return configured.replace(/\/$/, '');
  return import.meta.env.DEV ? 'http://localhost:3001' : '';
}

/**
 * Whether this build has a GradTools server to talk to at all.
 *
 * A web build served next to its API uses its own origin, which is a real
 * server. The Android app's own origin is `https://localhost` — the phone —
 * and its local asset server answers an unknown path with the app's
 * index.html and a 200, so a request there "succeeds" with a web page and
 * the screen used to report that the server had failed. It had not: no server
 * was configured. That is a different fact and gets different words.
 *
 * The account-free V1 has no server, whatever VITE_API_URL says. Its privacy
 * policy depends on this: a subject request carries the scheme, branch and
 * semester (docs/legal/V1_NETWORK_AUDIT.md).
 */
export function apiConfigured(): boolean {
  if (!accountsEnabled()) return false;
  const configured: unknown = import.meta.env.VITE_API_URL;
  if (typeof configured === 'string' && configured !== '') return true;
  const native = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return native?.isNativePlatform?.() !== true;
}

export const NOT_CONNECTED = 'This copy of GradTools is not connected to a GradTools server.';

async function fetchJson(path: string, signal?: AbortSignal): Promise<unknown> {
  // Nothing to reach: say so, and send no request that could only mislead.
  if (!apiConfigured()) throw new ReferenceError('unconfigured', NOT_CONNECTED);

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, {
      headers: { Accept: 'application/json' },
      ...(signal ? { signal } : {}),
    });
  } catch (cause) {
    // An aborted request is a navigation, not a failure; let the caller ignore it.
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    throw new ReferenceError('network', 'Could not reach the GradTools server.');
  }

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const parsed = errorResponseSchema.safeParse(body);
    throw new ReferenceError(
      'server',
      parsed.success ? parsed.data.error.message : 'The server returned an error.',
    );
  }

  return body;
}

function parseOrThrow<T>(
  schema: { safeParse: (v: unknown) => { success: boolean } },
  value: unknown,
  what: string,
): T {
  const result = schema.safeParse(value) as { success: boolean; data?: T };
  if (!result.success || result.data === undefined) {
    throw new ReferenceError('contract', `The server sent unexpected ${what} data.`);
  }
  return result.data;
}

/** The real implementation. It genuinely calls Express; nothing is faked. */
export const apiReferenceRepository: ReferenceRepository = {
  async listUniversities(signal) {
    const body = await fetchJson(API_ROUTES.universities, signal);
    return parseOrThrow<{ data: University[] }>(
      listResponseSchema(universitySchema),
      body,
      'university',
    ).data;
  },

  async listSchemes(signal) {
    const body = await fetchJson(API_ROUTES.schemes, signal);
    return parseOrThrow<{ data: Scheme[] }>(listResponseSchema(schemeSchema), body, 'scheme').data;
  },

  async listBranches(signal) {
    const body = await fetchJson(API_ROUTES.branches, signal);
    return parseOrThrow<{ data: Branch[] }>(listResponseSchema(branchSchema), body, 'branch').data;
  },

  async listSubjects(query, signal) {
    const params = new URLSearchParams();
    if (query.scheme !== undefined) params.set('scheme', query.scheme);
    if (query.branch !== undefined) params.set('branch', query.branch);
    if (query.semester !== undefined) params.set('semester', String(query.semester));
    const suffix = params.toString() === '' ? '' : `?${params.toString()}`;

    const body = await fetchJson(`${API_ROUTES.subjects}${suffix}`, signal);
    return parseOrThrow<{ data: Subject[] }>(listResponseSchema(subjectSchema), body, 'subject')
      .data;
  },

  async getSchemeRules(schemeId, collegeId, signal) {
    const body = await fetchJson(API_ROUTES.schemeRules(schemeId, collegeId), signal);
    return parseOrThrow<RuleSetMeta>(ruleSetMetaSchema, body, 'rule set');
  },

  async listSyllabus(subjectId, signal) {
    const body = await fetchJson(API_ROUTES.subjectSyllabus(subjectId), signal);
    return parseOrThrow<{ data: SyllabusModule[] }>(
      listResponseSchema(syllabusModuleSchema),
      body,
      'syllabus',
    ).data;
  },
};
