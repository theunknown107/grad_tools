/** How a legal document is drawn: shared by the Terms gate and the Privacy Policy. */

import type { Terms } from '@gradtools/shared-types';

export function LegalVersion({ document }: { readonly document: Terms }) {
  return (
    <p className="mt-1.5 text-[12px] text-ink-3">
      Version {document.version} ·{' '}
      {document.effectiveDate === null
        ? 'Draft for review, not in force'
        : `Effective ${document.effectiveDate}`}
    </p>
  );
}

export function LegalSections({ document }: { readonly document: Terms }) {
  return document.sections.map((section) => (
    <section key={section.n} className="mb-5 last:mb-0">
      <h2 className="text-[14px] font-semibold text-ink">
        {section.n}. {section.heading}
      </h2>
      {section.body.map((paragraph) => (
        <p key={paragraph} className="mt-1.5 text-[13px] leading-relaxed text-ink-2">
          {paragraph}
        </p>
      ))}
    </section>
  ));
}
