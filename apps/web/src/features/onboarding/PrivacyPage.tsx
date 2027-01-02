/** The Privacy Policy. Public: readable before accepting the Terms or signing in. */

import { Link } from 'react-router-dom';
import { GradToolsLogo } from '../../brand/GradToolsLogo.js';
import { Card } from '../../components/ui/card.js';
import { currentPrivacyPolicy, currentTerms } from '../../lib/legal.js';
import { LegalSections, LegalVersion } from './LegalText.js';

export function PrivacyPage() {
  const policy = currentPrivacyPolicy();
  return (
    <main className="mx-auto w-full max-w-2xl py-4">
      <Card className="p-6 sm:p-8">
        <GradToolsLogo size={40} />
        <h1 className="mt-5 font-display text-[26px] leading-tight font-semibold tracking-[-0.02em]">
          {policy.title}
        </h1>
        <LegalVersion document={policy} />
        <p className="mt-4 mb-6 text-sm text-ink-2">{policy.intro}</p>
        <LegalSections document={policy} />
        <p className="mt-6 border-t border-line pt-4 text-[13px]">
          <Link
            to="/terms"
            className="font-medium text-accent-ink underline-offset-4 hover:underline"
          >
            {currentTerms().title}
          </Link>
        </p>
      </Card>
    </main>
  );
}
