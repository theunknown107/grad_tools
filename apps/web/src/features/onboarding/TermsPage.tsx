/**
 * Terms & Conditions acceptance (TERMS-AND-ONBOARDING, Slice 2).
 *
 * Renders this build's Terms and gates continuation behind an explicit,
 * initially-unchecked consent box. It is the first screen on a new device
 * (`OnboardingGate`). Signed out, acceptance is recorded on the device and the
 * student moves on to Sign in / Sign up. Signed in, it POSTs the exact version
 * it displayed, then RE-READS `/me` to confirm the server recorded it, and only
 * then moves on. If the POST or the verification fails, it says so and stays
 * put — it never claims an acceptance it could not confirm.
 *
 * AN ACCOUNT IS ASKED ONCE PER VERSION. Signed in, the account's own record is
 * read first. If it already holds this version, a browser that was only here to
 * be asked goes on to the app, and nothing is recorded again. If that cannot be
 * found out, the Terms are shown: not knowing is never treated as accepted.
 */

import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { TERMS_ROUTES } from '@gradtools/shared-types';
import { GradToolsLogo } from '../../brand/GradToolsLogo.js';
import { Button } from '../../components/ui/button.js';
import { Card } from '../../components/ui/card.js';
import { Callout } from '../../components/ui/feedback.js';
import { Checkbox } from '../../components/ui/field.js';
import { PageSkeleton } from '../../components/ui/skeleton.js';
import { readAccountStatus } from '../../lib/account.js';
import { authorizedFetch } from '../../lib/api.js';
import { accountsEnabled } from '../../lib/accounts.js';
import { firstRunStep, markFirstRunDone, markTermsAccepted } from '../../lib/first-run.js';
import { V1_DRAFT, currentTerms } from '../../lib/legal.js';
import { useAuth } from '../auth/AuthContext.js';
import { LegalSections, LegalVersion } from './LegalText.js';

export function TermsPage() {
  const terms = currentTerms();
  const { adapter, state, signOut } = useAuth();
  const navigate = useNavigate();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signedIn = adapter !== null && state.status === 'signed_in';
  /** When this account accepted this version; null = it has not, or we could not tell. */
  const [acceptedAt, setAcceptedAt] = useState<string | null | 'checking'>('checking');

  useEffect(() => {
    if (!signedIn) return;
    let current = true;
    setAcceptedAt('checking');
    void readAccountStatus(adapter).then((account) => {
      if (!current) return;
      const accepted = account?.terms ?? null;
      setAcceptedAt(accepted?.acceptedAt ?? null);
      if (accepted === null) return;
      const wasAsked = firstRunStep() === 'terms';
      markTermsAccepted();
      if (wasAsked) navigate('/', { replace: true });
    });
    return () => {
      current = false;
    };
  }, [signedIn, adapter, navigate]);

  // While the session or the account's record is still loading we wait rather than guess.
  if (state.status === 'restoring' || (signedIn && acceptedAt === 'checking')) {
    return <PageSkeleton label="Loading" />;
  }
  const alreadyAccepted = signedIn && acceptedAt !== null;

  const accept = async (): Promise<void> => {
    // Signed out (a new device): record it here and continue to Sign in.
    if (adapter === null || !signedIn) {
      markTermsAccepted();
      navigate(firstRunStep() === 'sign-in' ? '/sign-in' : '/', { replace: true });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await authorizedFetch(adapter, TERMS_ROUTES.acceptance, {
        method: 'POST',
        body: JSON.stringify({ version: terms.version }),
      });
      if (res === null) {
        setError('Your session has ended. Please sign in again.');
        return;
      }
      if (!res.ok) {
        setError('We couldn’t record your acceptance. Please try again.');
        return;
      }
      // Verify the SERVER state rather than trusting the POST alone.
      const account = await readAccountStatus(adapter);
      if (account === null || account.terms === null) {
        setError('We couldn’t confirm your acceptance. Please try again.');
        return;
      }
      markTermsAccepted();
      navigate('/onboarding', { replace: true });
    } catch {
      setError('We couldn’t reach the server. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 py-4">
      <Card className="p-6 sm:p-8">
        <GradToolsLogo size={40} />
        <h1 className="mt-5 font-display text-[26px] leading-tight font-semibold tracking-[-0.02em]">
          {terms.title}
        </h1>
        <LegalVersion document={terms} />
        <p className="mt-4 text-sm text-ink-2">{terms.intro}</p>
        <p className="mt-2 text-sm text-ink-2">
          Read the{' '}
          <Link
            to="/privacy"
            className="font-medium text-accent-ink underline-offset-4 hover:underline"
          >
            Privacy Policy
          </Link>{' '}
          to see what is stored, where, and which companies process it.
        </p>

        <div
          tabIndex={0}
          aria-label="Terms and Conditions"
          className="scroll-quiet mt-6 max-h-[48vh] overflow-y-auto rounded-xl border border-line gt-surface p-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          <LegalSections document={terms} />
        </div>

        {error !== null && (
          <Callout tone="warning" role="alert" className="mt-5">
            {error}
          </Callout>
        )}

        {!accountsEnabled() && V1_DRAFT ? (
          /* Nothing to accept: no box, and nothing recorded but that this was shown. */
          <div className="mt-5">
            <p className="text-[13px] text-ink-2">
              This is a draft and is not in force, so you are not asked to accept it. GradTools only
              remembers in this browser that you have seen this page.
            </p>
            <Button
              variant="primary"
              className="mt-5 w-full sm:w-auto"
              onClick={() => {
                markFirstRunDone();
                navigate('/', { replace: true });
              }}
            >
              Continue to GradTools
            </Button>
          </div>
        ) : alreadyAccepted ? (
          <p className="mt-5 text-[13px] text-ink-2">
            Your account accepted this version on{' '}
            {new Date(acceptedAt).toLocaleDateString('en-GB', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
            . You do not need to accept it again.{' '}
            <Link to="/" className="font-medium text-accent-ink underline-offset-4 hover:underline">
              Go to GradTools
            </Link>
          </p>
        ) : (
          <>
            <div className="mt-5 flex items-start gap-3">
              <Checkbox
                id="accept-terms"
                checked={agreed}
                onCheckedChange={setAgreed}
                label="I have read and agree to the Terms & Conditions"
                disabled={busy}
              />
              <label htmlFor="accept-terms" className="text-[13px] leading-relaxed text-ink-2">
                I have read and agree to the Terms &amp; Conditions.
              </label>
            </div>

            <p className="mt-3 text-[12px] text-ink-3">
              {signedIn
                ? 'You are signed in, so this is recorded on your account with the version, date and time.'
                : adapter === null
                  ? 'This is saved in this browser only. It is not sent to us.'
                  : 'You are signed out, so this is saved in this browser only. Nothing is sent to our server or linked to an account.'}
            </p>
            {adapter !== null && !signedIn && (
              <p className="mt-2 text-[12px] text-ink-3">
                Already accepted these Terms with your account?{' '}
                <Link
                  to="/sign-in"
                  className="font-medium text-accent-ink underline-offset-4 hover:underline"
                >
                  Sign in
                </Link>{' '}
                and we will check, so you are not asked again.
              </p>
            )}

            <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
              <Button
                variant="primary"
                className="w-full sm:w-auto"
                disabled={!agreed}
                loading={busy}
                onClick={() => void accept()}
              >
                {busy ? 'Recording…' : 'Accept & Continue'}
              </Button>
              {signedIn && (
                <Button
                  variant="ghost"
                  className="w-full sm:w-auto"
                  disabled={busy}
                  onClick={() => void signOut()}
                >
                  Sign out
                </Button>
              )}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
