/** How a legal document is drawn: shared by the Terms gate and the Privacy Policy. */

import type { Terms } from '@gradtools/shared-types';
import { Badge } from '../../components/ui/badge.js';

export function LegalVersion({ document }: { readonly document: Terms }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-ink-3">
      {document.effectiveDate === null && <Badge tone="warning">Draft — not in force</Badge>}
      <span>
        Version {document.version}
        {document.effectiveDate !== null && ` · Effective ${document.effectiveDate}`}
      </span>
    </div>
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
