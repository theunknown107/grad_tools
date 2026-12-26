/**
 * Report a problem by email: Help & Support in the account-free V1.
 *
 * There is no server to send a report to, so the student's own email app does it,
 * and only if they press send. The draft holds the app version and the kind of
 * browser and system, all shown here first. Nothing leaves the device from this page.
 */

import { Check, Copy, Mail } from 'lucide-react';
import { useState } from 'react';
import { SUPPORT_EMAIL } from '@gradtools/shared-types';
import { Button } from '../../components/ui/button.js';
import { Card } from '../../components/ui/card.js';
import { Callout, toast } from '../../components/ui/feedback.js';
import { SectionTitle } from '../../components/ui/page.js';
import { browserFamily, osFamily, webAppVersion } from '../../lib/client-info.js';

/** False for the placeholder, so no email can be addressed to it. */
const isAddress = (value: string): boolean => /^[^\s@[\]?&]+@[^\s@[\]?&]+\.[a-z]{2,}$/i.test(value);

export function reportMailto(address: string, incidentId?: string): string {
  const body = [
    'What happened:',
    '',
    'What I expected:',
    '',
    `GradTools ${webAppVersion()} · ${browserFamily() ?? 'unknown browser'} · ${osFamily() ?? 'unknown system'}`,
    ...(incidentId === undefined ? [] : [`Incident ID: ${incidentId}`]),
  ].join('\r\n');
  return `mailto:${address}?subject=${encodeURIComponent('GradTools problem report')}&body=${encodeURIComponent(body)}`;
}

export function EmailReport({
  address = SUPPORT_EMAIL,
  incidentId,
}: {
  readonly address?: string;
  /** The error this is about, when the crash screen sent the student here. */
  readonly incidentId?: string | undefined;
}) {
  const [copied, setCopied] = useState(false);
  const ready = isAddress(address);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast('Could not copy. Select the address and copy it yourself.', { tone: 'warning' });
    }
  };

  return (
    <Card className="p-6">
      <SectionTitle>Report a problem</SectionTitle>
      <p className="max-w-xl text-[13px] text-ink-2">
        Tell us by email what went wrong and on which page. The button opens your own email app with
        a draft containing the GradTools version and your type of browser and system. Nothing is
        sent until you send it, and we will see your email address.
      </p>
      <Callout tone="warning" className="mt-4" title="Leave out private details">
        Do not email passwords, your USN, marksheets or academic records that show who you are. If
        you add a screenshot, cover names, USNs and marks first.
      </Callout>
      {incidentId !== undefined && (
        <p className="mt-4 text-[12px] text-ink-2">
          Incident ID: <code className="font-mono">{incidentId}</code>. The draft includes it.
        </p>
      )}
      <div className="mt-4 text-[12px] text-ink-3">Support email</div>
      <p className="mt-1 font-mono text-[13px] font-medium break-words select-all">{address}</p>
      {ready ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild variant="primary" icon={<Mail />}>
            <a href={reportMailto(address, incidentId)}>Write an email</a>
          </Button>
          <Button icon={copied ? <Check /> : <Copy />} onClick={() => void copy()}>
            {copied ? 'Copied' : 'Copy address'}
          </Button>
          <p className="w-full text-[12px] text-ink-3">
            If the first button does nothing, copy the address into any email app or website.
          </p>
        </div>
      ) : (
        <p role="status" className="mt-3 text-[13px] text-ink-2">
          This address has not been set up yet, so reports cannot be sent.
        </p>
      )}
    </Card>
  );
}
