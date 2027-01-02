/** Which legal documents this build shows: the short V1 pair, or the account-based pair (V2). */
import {
  CURRENT_TERMS,
  PRIVACY_POLICY,
  V1_PRIVACY_POLICY,
  V1_TERMS,
  type Terms,
} from '@gradtools/shared-types';
import { accountsEnabled } from './accounts.js';

/** True until the V1 Terms are published with a date. */
export const V1_DRAFT = V1_TERMS.effectiveDate === null;

export const currentTerms = (): Terms => (accountsEnabled() ? CURRENT_TERMS : V1_TERMS);
export const currentPrivacyPolicy = (): Terms =>
  accountsEnabled() ? PRIVACY_POLICY : V1_PRIVACY_POLICY;
