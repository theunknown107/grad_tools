/**
 * Account-free V1 (docs/32): without `VITE_ACCOUNTS=on` a build has no accounts,
 * even when sign-in keys are present, as they still are in the hosting project.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { screen } from '@testing-library/dom';
import { App } from '../src/App.js';
import { firstRunStep, markTermsAccepted } from '../src/lib/first-run.js';
import { clerkPublishableKey } from '../src/repositories/cloud/clerk.js';
import { cloudConfig, createAuthAdapter } from '../src/repositories/cloud/supabase.js';
import { renderWith } from './helpers.js';

beforeEach(() => {
  vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY', 'pk_test_synthetic');
  vi.stubEnv('VITE_SUPABASE_URL', 'https://synthetic.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'synthetic');
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe('a build without accounts', () => {
  it.each(['', 'off', 'true', '1'])('ignores leftover sign-in keys (VITE_ACCOUNTS=%j)', (value) => {
    vi.stubEnv('VITE_ACCOUNTS', value);
    expect(clerkPublishableKey()).toBeNull();
    expect(cloudConfig()).toBeNull();
    expect(createAuthAdapter()).toBeNull();
  });

  it('reads the keys only when accounts are on', () => {
    vi.stubEnv('VITE_ACCOUNTS', 'on');
    expect(clerkPublishableKey()).toBe('pk_test_synthetic');
    expect(cloudConfig()).not.toBeNull();
  });

  it('asks for the Terms and then nothing else', () => {
    vi.stubEnv('VITE_ACCOUNTS', '');
    window.localStorage.clear();
    expect(firstRunStep()).toBe('terms');
    markTermsAccepted();
    expect(firstRunStep()).toBeNull();
    vi.stubEnv('VITE_ACCOUNTS', 'on');
    expect(firstRunStep()).toBe('sign-in');
  });

  it.each(['/sign-in', '/sign-up', '/reset-password', '/first-sync'])(
    'opens the app instead of %s',
    async (route) => {
      vi.stubEnv('VITE_ACCOUNTS', '');
      markTermsAccepted();
      renderWith(<App />, { route });
      expect(await screen.findByText(/No results are saved yet/)).toBeTruthy();
      expect(screen.queryByRole('link', { name: /sign in|create account/i })).toBeNull();
    },
  );

  it('offers a report form that needs no account, and a backup, but no sign-in', async () => {
    vi.stubEnv('VITE_ACCOUNTS', '');
    markTermsAccepted();
    renderWith(<App />, { route: '/account?section=support' });
    expect(await screen.findByRole('button', { name: /send report/i })).toBeTruthy();
    expect(screen.queryByText('Loading…')).toBeNull();
    cleanup();
    renderWith(<App />, { route: '/account?section=data' });
    expect(await screen.findByRole('button', { name: /save backup file/i })).toBeTruthy();
    expect(screen.queryByText(/sign in/i)).toBeNull();
  });
});
