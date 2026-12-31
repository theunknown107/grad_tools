import Lenis from 'lenis';
import { useEffect, useRef, type RefObject } from 'react';
import { useTheme } from './useTheme.js';

/**
 * Eased wheel scrolling for one scroll container (the page when none is given).
 *
 * Mouse and trackpad only. A touch screen already scrolls with the platform's
 * own momentum on the compositor, and taking that over in script makes it worse.
 * Off under reduced motion. Scrollable areas inside (menus, tables) keep their
 * own scrolling.
 */
export function useSmoothScroll(
  container?: RefObject<HTMLElement | null>,
): RefObject<Lenis | null> {
  const lenis = useRef<Lenis | null>(null);
  const { preference } = useTheme();
  const reduced = preference.reducedMotion;
  useEffect(() => {
    if (reduced || typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia('(pointer: fine)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const wrapper = container?.current;
    if (container !== undefined && (wrapper === null || wrapper === undefined)) return;
    const live = new Lenis({
      ...(wrapper ? { wrapper, content: wrapper, eventsTarget: wrapper } : {}),
      lerp: 0.14,
      /* Pages change length as records load; read it, never cache it. */
      naiveDimensions: true,
      allowNestedScroll: true,
      autoRaf: true,
    });
    lenis.current = live;
    return () => {
      live.destroy();
      lenis.current = null;
    };
  }, [container, lenis, reduced]);
  return lenis;
}
