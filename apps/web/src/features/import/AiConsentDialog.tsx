/**
 * What happens to a document read with AI, and the student's agreement to it.
 *
 * Asked each time the option is turned on, and never remembered: the agreement
 * covers the documents added while it is on, and turning it off or leaving the
 * import ends it.
 */

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AI_NOTICE } from '@gradtools/shared-types';
import { Button } from '../../components/ui/button.js';
import { Dialog, DialogBody, DialogContent, DialogFooter } from '../../components/ui/dialog.js';
import { Checkbox } from '../../components/ui/field.js';

export function AiConsentDialog({
  onAgree,
  onClose,
}: {
  readonly onAgree: () => void;
  readonly onClose: () => void;
}) {
  const [agreed, setAgreed] = useState(false);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title="Send documents to an AI service?"
        description="Read this before you turn on Read with AI."
      >
        <DialogBody className="flex flex-col gap-3 text-[13px] leading-relaxed text-ink-2">
          {AI_NOTICE.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          <p>
            More in the{' '}
            <Link
              to="/privacy"
              className="font-medium text-accent-ink underline-offset-4 hover:underline"
            >
              Privacy Policy
            </Link>
            .
          </p>
          <div className="mt-1 flex items-start gap-3">
            <Checkbox
              id="ai-consent"
              checked={agreed}
              onCheckedChange={setAgreed}
              label="I agree to send the documents I add to this AI service"
            />
            <label htmlFor="ai-consent" className="text-ink">
              I agree to send the documents I add to this AI service.
            </label>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Keep it off
          </Button>
          <Button variant="primary" disabled={!agreed} onClick={onAgree}>
            Turn on Read with AI
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
