/**
 * Reference-data hooks.
 *
 * Authority: M5a §21, docs/specs/04 §4.4-§4.6
 *
 * Every server-backed screen must handle loading, success, empty, network
 * error, server error and retry. This hook models all of them explicitly as a
 * discriminated state rather than the usual `{data, loading, error}` triple,
 * where "loaded but empty" and "not loaded yet" blur together and produce the
 * blank screens M5a §21 forbids.
 */

import { useCallback, useEffect, useState } from 'react';
import { API_ROUTES, collegeSchema, listResponseSchema } from '@gradtools/shared-types';
import { VTU_COLLEGES } from '@gradtools/vtu-catalogue/data';
import {
  ReferenceError,
  apiBaseUrl,
  apiConfigured,
  apiReferenceRepository,
} from '../repositories/reference.js';

export type AsyncState<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly data: T }
  | { readonly status: 'error'; readonly kind: ReferenceError['kind']; readonly message: string };

export interface AsyncResult<T> {
  readonly state: AsyncState<T>;
  readonly retry: () => void;
}

/**
 * Runs an async reference query, with cancellation and retry.
 *
 * `deps` deliberately drives re-fetching, and an in-flight request is aborted
 * when they change so a slow first response cannot overwrite a fast second one.
 */
export function useAsync<T>(
  run: (signal: AbortSignal) => Promise<T>,
  deps: readonly unknown[],
): AsyncResult<T> {
  const [state, setState] = useState<AsyncState<T>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });

    run(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ status: 'ready', data });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        if (error instanceof ReferenceError) {
          setState({ status: 'error', kind: error.kind, message: error.message });
          return;
        }
        setState({
          status: 'error',
          kind: 'network',
          message: 'Something went wrong loading reference data.',
        });
      },
    );

    return () => {
      controller.abort();
    };
    // `run` is recreated each render by callers; deps + attempt are the real
    // inputs. Including `run` would re-fetch on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt]);

  const retry = useCallback(() => {
    setAttempt((current) => current + 1);
  }, []);

  return { state, retry };
}

/** Schemes GradTools supports, from the server. */
export function useSchemes() {
  return useAsync((signal) => apiReferenceRepository.listSchemes(signal), []);
}

/** Branches, from the server. */
export function useBranches() {
  return useAsync((signal) => apiReferenceRepository.listBranches(signal), []);
}

/** Subjects for a scheme, branch and semester. */
export function useSubjects(scheme?: string, branch?: string, semester?: number) {
  return useAsync(
    (signal) =>
      apiReferenceRepository.listSubjects(
        {
          ...(scheme === undefined ? {} : { scheme }),
          ...(branch === undefined ? {} : { branch }),
          ...(semester === undefined ? {} : { semester }),
        },
        signal,
      ),
    [scheme, branch, semester],
  );
}

/**
 * Rule-set metadata for a scheme.
 *
 * Metadata only. Calculations still run through @gradtools/academic-rules on
 * the client; this exists so the UI can show which thresholds and clause
 * citations are in force without hard-coding them (M5a §9).
 */
export function useSchemeRules(schemeId: string | null, collegeId?: string) {
  return useAsync(
    (signal) =>
      schemeId === null
        ? Promise.resolve(null)
        : apiReferenceRepository.getSchemeRules(schemeId, collegeId, signal),
    [schemeId, collegeId],
  );
}

/**
 * A college as the UI lists it. `reviewed` is true only for a row the API
 * published (a person verified it); the bundled transcription is unreviewed.
 */
export interface College {
  readonly id: string;
  /** The @gradtools/vtu-catalogue id this row came from, or null if none. */
  readonly catalogueId: string | null;
  readonly name: string;
  readonly code: string | null;
  readonly region: string | null;
  readonly reviewed: boolean;
}

export interface CollegesResult {
  readonly items: readonly College[];
  readonly loading: boolean;
  readonly error: string | null;
}

const BUNDLED_COLLEGES: readonly College[] = VTU_COLLEGES.entries.map((entry) => ({
  id: entry.id,
  catalogueId: entry.id,
  name: entry.name,
  code: entry.code,
  region: entry.region,
  reviewed: VTU_COLLEGES.source.reviewed,
}));

/**
 * Lays published rows over the bundled list: a published row replaces the
 * bundled row with the same catalogueId (keeping the bundled region, which the
 * API does not carry); a published row with no bundled match is appended.
 * Every other bundled row stays.
 */
export function overlayColleges(
  bundled: readonly College[],
  published: readonly College[],
): College[] {
  const byCatalogueId = new Map(
    published.flatMap((row) => (row.catalogueId === null ? [] : [[row.catalogueId, row] as const])),
  );
  const used = new Set<College>();
  const merged = bundled.map((row) => {
    const hit = byCatalogueId.get(row.id);
    if (hit === undefined) return row;
    used.add(hit);
    return { ...hit, region: hit.region ?? row.region };
  });
  return [...merged, ...published.filter((row) => !used.has(row))];
}

/**
 * VTU-affiliated colleges.
 *
 * The API serves only VERIFIED colleges (the database refuses to publish an
 * unverified one), so the list is the bundled one-time transcription from
 * @gradtools/vtu-catalogue with any published rows laid over it by
 * `catalogueId` (see `overlayColleges`). An unreachable API is therefore not an
 * empty picker: the bundled list still shows, and `error` stays null.
 */
export function useColleges(): CollegesResult {
  const { state } = useAsync(
    (signal) =>
      // No server: the bundled list is the whole answer, and no request is sent.
      !apiConfigured()
        ? Promise.resolve([])
        : fetch(`${apiBaseUrl()}${API_ROUTES.colleges}`, {
            headers: { Accept: 'application/json' },
            signal,
          })
            .then((response) => (response.ok ? response.json() : null))
            .then((body: unknown) => {
              const parsed = listResponseSchema(collegeSchema).safeParse(body);
              return parsed.success
                ? parsed.data.data.map<College>((college) => ({
                    id: college.id,
                    catalogueId: college.catalogueId,
                    name: college.name,
                    code: college.code,
                    region: null,
                    reviewed: true,
                  }))
                : [];
            }),
    [],
  );
  if (state.status === 'loading') return { items: [], loading: true, error: null };
  const items = overlayColleges(BUNDLED_COLLEGES, state.status === 'ready' ? state.data : []);
  return {
    items,
    loading: false,
    error: items.length === 0 && state.status === 'error' ? state.message : null,
  };
}
