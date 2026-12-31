/**
 * A tap you can feel: one small vocabulary of buzzes for the whole app.
 *
 * Native `navigator.vibrate`, not a dependency: it reaches the phone's motor in
 * Chrome on Android and in the Android app, and does nothing where there is no
 * motor (desktop) or no API (Safari on iPhone has none).
 *
 * Haptics are deliberately NOT tied to the reduced-motion preference: a buzz is
 * touch feedback, not on-screen motion. They have their own switch
 * (Themes → Interface), and the phone's own vibration setting still wins.
 */
const PATTERNS = {
  /** Moving between options: a segment, a day, a radio, a menu item. */
  selection: [6],
  /** Pressing a button or following a link. */
  light: [10],
  /** A switch, or the main action of a page. */
  medium: [18],
  /** Saved or completed. */
  success: [14, 40, 24],
  /** Done, with something to look at. */
  warning: [24, 60, 24],
  /** Refused or failed. */
  error: [30, 45, 30, 45, 40],
} as const;

export type Haptic = keyof typeof PATTERNS;

const KEY = 'gradtools:haptics';

export function hapticsEnabled(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setHapticsEnabled(on: boolean): void {
  try {
    if (on) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, 'off');
  } catch {
    /* A preference that cannot persist is not worth interrupting anyone for. */
  }
}

/** Whether this device can buzz from the web at all. */
export function hapticsSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function haptic(kind: Haptic): void {
  if (!hapticsSupported() || !hapticsEnabled()) return;
  try {
    navigator.vibrate([...PATTERNS[kind]]);
  } catch {
    /* A vibrator that refuses is not an error worth surfacing. */
  }
}

/** Which buzz a pressed element gets; null for anything that is not a control. */
export function hapticFor(target: Element): Haptic | null {
  const control = target.closest(
    'button, a[href], summary, [role="button"], [role="option"], [role^="menuitem"]',
  );
  if (control === null || control.matches(':disabled, [aria-disabled="true"], [data-disabled]')) {
    return null;
  }
  const role = control.getAttribute('role');
  if (role === 'switch' || role === 'checkbox' || control.matches('.gt-primary, .gt-orb')) {
    return 'medium';
  }
  if (role === 'radio' || role === 'tab' || role === 'option' || role?.startsWith('menuitem')) {
    return 'selection';
  }
  return 'light';
}

/** One listener for the whole app, so no component has to remember to buzz. */
export function installHaptics(): void {
  document.addEventListener(
    'click',
    (event) => {
      /* Real presses only: a scripted click is not a touch. */
      if (!event.isTrusted || !(event.target instanceof Element)) return;
      const kind = hapticFor(event.target);
      if (kind !== null) haptic(kind);
    },
    { capture: true, passive: true },
  );
}
