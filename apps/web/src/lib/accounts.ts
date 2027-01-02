/**
 * Whether this build has accounts at all (docs/specs/32, "Account-free V1").
 *
 * OFF UNLESS THE BUILD SAYS `VITE_ACCOUNTS=on`. V1 keeps every record on the
 * device. The hosting project still holds sign-in keys from earlier versions,
 * so a missing or leftover key must never decide this: without the switch the
 * keys are ignored, and the page's security policy does not allow their hosts.
 */
export function accountsEnabled(): boolean {
  return import.meta.env.VITE_ACCOUNTS === 'on';
}
