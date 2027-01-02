/** The Privacy Policy is reachable before the Terms are accepted, and says who holds what. */

import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import {
  CURRENT_TERMS,
  PRIVACY_POLICY,
  V1_PRIVACY_POLICY,
  V1_TERMS,
} from '@gradtools/shared-types';
import { App } from '../src/App.js';
import { AuthProvider } from '../src/features/auth/AuthContext.js';
import { ThemeProvider } from '../src/hooks/useTheme.js';
import { fakeAdapter } from './helpers/auth-harness.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open(route: string, signedIn = false) {
  window.localStorage.removeItem('gradtools:v1:terms-accepted');
  render(
    <MemoryRouter initialEntries={[route]}>
      <ThemeProvider>
        <AuthProvider adapter={fakeAdapter(signedIn)}>
          <App />
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

it('opens the policy from the Terms without accepting anything', async () => {
  open('/terms');
  await userEvent.click(await screen.findByRole('link', { name: 'Privacy Policy' }));
  expect(await screen.findByRole('heading', { level: 1, name: PRIVACY_POLICY.title })).toBeTruthy();
  expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(PRIVACY_POLICY.sections.length);
  expect(window.localStorage.getItem('gradtools:v1:terms-accepted')).toBeNull();
});

it('still sends an unaccepted device to the Terms', async () => {
  open('/import');
  expect(await screen.findByRole('heading', { level: 1, name: CURRENT_TERMS.title })).toBeTruthy();
});

it.each([
  [false, /saved in this browser only/i],
  [true, /recorded on your account/i],
])('says where acceptance is stored (signed in: %s)', async (signedIn, text) => {
  open('/terms', signedIn);
  expect(await screen.findByText(text)).toBeTruthy();
});

it('names every company that can receive data, and is dated only once published', () => {
  const policy = PRIVACY_POLICY.sections.flatMap((s) => s.body).join(' ');
  for (const name of ['Vercel', 'Supabase', 'Clerk', 'Google', 'OpenRouter'])
    expect(policy).toContain(name);
  for (const doc of [CURRENT_TERMS, PRIVACY_POLICY, V1_TERMS, V1_PRIVACY_POLICY]) {
    const draft =
      doc.version.includes('draft') ||
      doc.sections.some((s) => s.body.some((p) => p.includes('[')));
    expect(doc.effectiveDate === null).toBe(draft);
  }
});

it('says who runs the V1 and how to reach them, and is still marked as a draft', () => {
  for (const doc of [V1_TERMS, V1_PRIVACY_POLICY]) {
    const first = doc.sections[0]!.body[0];
    expect(first).toContain('is run by Salman Kadalgi.');
    expect(first).toContain('support.gradtools@gmail.com');
    expect(doc.version).toContain('draft');
    expect(doc.effectiveDate).toBeNull();
  }
});
