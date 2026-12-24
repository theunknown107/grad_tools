/**
 * The design's five-step import stepper. Announced as an ordered list with the
 * current step marked, so progress is not colour-only.
 */

import { Check } from 'lucide-react';
import { cn } from '../../lib/cn.js';

export const IMPORT_STEPS = ['Select', 'Validate', 'Parse', 'Review', 'Confirm'] as const;
export type ImportStep = (typeof IMPORT_STEPS)[number];

export function ImportStepper({
  at,
  done = false,
}: {
  readonly at: ImportStep;
  readonly done?: boolean;
}) {
  const current = IMPORT_STEPS.indexOf(at) + (done ? 1 : 0);
  return (
    <ol
      aria-label="Import progress"
      className="gt-inset flex w-full min-w-0 items-center gap-1 rounded-full border border-line p-1 sm:w-fit"
    >
      {IMPORT_STEPS.map((step, index) => {
        const complete = index < current;
        const active = index === current;
        return (
          <li
            key={step}
            aria-current={active ? 'step' : undefined}
            className={cn(
              'flex min-h-9 min-w-9 items-center justify-center gap-2 rounded-full px-2 text-caption font-medium transition-[background-color,color] duration-200 sm:px-3',
              /* On a phone only the current step has room for its name. */
              active ? 'gt-control grow text-ink sm:grow-0' : 'text-ink-2',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'tnum grid size-5 shrink-0 place-items-center rounded-full text-caption transition-colors duration-200',
                complete && 'bg-success text-canvas',
                active && 'bg-accent text-on-accent',
                !complete && !active && 'bg-sunken text-ink-2',
              )}
            >
              {complete ? <Check className="size-3" strokeWidth={3} /> : index + 1}
            </span>
            <span className={cn(!active && 'max-sm:sr-only')}>{step}</span>
            <span className="sr-only">{complete ? ' (done)' : active ? ' (current)' : ''}</span>
          </li>
        );
      })}
    </ol>
  );
}
