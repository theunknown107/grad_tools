/** The Privacy Policy. Public: readable before accepting the Terms or signing in. */

import { Link } from 'react-router-dom';
import { PRIVACY_POLICY } from '@gradtools/shared-types';
import { GradToolsLogo } from '../../brand/GradToolsLogo.js';
import { Card } from '../../components/ui/card.js';
import { LegalSections, LegalVersion } from './LegalText.js';

export function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-2xl py-4">
      <Card className="p-6 sm:p-8">
        <GradToolsLogo size={40} />
        <h1 className="mt-5 font-display text-[26px] leading-tight font-semibold tracking-[-0.02em]">
          {PRIVACY_POLICY.title}
        </h1>
        <LegalVersion document={PRIVACY_POLICY} />
        <p className="mt-4 mb-6 text-sm text-ink-2">{PRIVACY_POLICY.intro}</p>
        <LegalSections document={PRIVACY_POLICY} />
        <p className="mt-6 border-t border-line pt-4 text-[13px]">
          <Link
            to="/terms"
            className="font-medium text-accent-ink underline-offset-4 hover:underline"
          >
            Terms &amp; Conditions
          </Link>
        </p>
      </Card>
    </main>
  );
}
