/** What the server says about the signed-in account: asked, never assumed. */

import { CURRENT_TERMS, STUDENT_ROUTES, type TermsAcceptance } from '@gradtools/shared-types';
import type { AuthAdapter } from '../repositories/cloud/supabase.js';
import { authorizedFetch } from './api.js';

export interface AccountStatus {
  /** This account's recorded acceptance of the CURRENT Terms, or null. */
  readonly terms: TermsAcceptance | null;
  /** Whether this server can read documents with AI at all. */
  readonly documentAi: boolean;
}

/** Null when it could not be found out, which is never the same as "accepted". */
export async function readAccountStatus(
  adapter: AuthAdapter | null,
): Promise<AccountStatus | null> {
  try {
    const response = await authorizedFetch(adapter, STUDENT_ROUTES.me, {
      signal: AbortSignal.timeout(10_000),
    });
    if (response === null || !response.ok) return null;
    const body = (await response.json()) as {
      terms?: TermsAcceptance | null;
      documentAi?: unknown;
    };
    return {
      terms: body.terms?.version === CURRENT_TERMS.version ? body.terms : null,
      documentAi: body.documentAi === true,
    };
  } catch {
    return null;
  }
}
