/**
 * "What is this?" — a small round button that opens a short explanation.
 *
 * Explanations live behind it so a page shows its figures and actions, not its
 * manual. A popover, not a tooltip: it has to open on a tap. Never put a
 * warning, a consent or a consequence in here; those stay on the page.
 */

import * as PopoverPrimitive from '@radix-ui/react-popover';
import { Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.js';
import { collisionInsets } from '../../lib/viewport.js';

export function InfoButton({
  label,
  children,
  className,
}: {
  /** What it explains: "About attendance". */
  readonly label: string;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger
        type="button"
        aria-label={label}
        className={cn(
          'gt-hit inline-grid size-7 shrink-0 place-items-center rounded-full align-middle text-ink-3 transition-[background-color,color,transform] duration-150 hover:bg-accent-weak hover:text-accent-ink active:scale-[0.94] data-[state=open]:bg-accent-weak data-[state=open]:text-accent-ink',
          className,
        )}
      >
        <Info className="size-4" aria-hidden="true" />
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          data-slot="popup"
          aria-label={label}
          align="start"
          sideOffset={6}
          collisionPadding={collisionInsets()}
          className="gt-panel z-[95] flex w-[min(20rem,calc(100vw-2rem))] origin-(--radix-popover-content-transform-origin) animate-pop flex-col gap-2 rounded-xl border border-line p-4 text-label leading-relaxed text-ink-2 outline-none"
        >
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
