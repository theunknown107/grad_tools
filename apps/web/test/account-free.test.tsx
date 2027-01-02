/**
 * Account-free V1 (docs/specs/32): without `VITE_ACCOUNTS=on` a build has no accounts,
 * even when sign-in keys are present, as they still are in the hosting project.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { screen } from '@testing-library/dom';
import { App } from '../src/App.js';
import { V1_PRIVACY_POLICY, V1_TERMS } from '@gradtools/shared-types';
import { EmailReport, reportMailto } from '../src/features/support/EmailReport.js';
import { firstRunStep, markFirstRunDone } from '../src/lib/first-run.js';
import { apiConfigured } from '../src/repositories/reference.js';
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

  it('never calls a server, even with an address set', () => {
    vi.stubEnv('VITE_API_URL', 'https://api.synthetic.example');
    vi.stubEnv('VITE_ACCOUNTS', '');
    expect(apiConfigured()).toBe(false);
    vi.stubEnv('VITE_ACCOUNTS', 'on');
    expect(apiConfigured()).toBe(true);
  });

  it('shows the draft Terms once and stores no acceptance', async () => {
    vi.stubEnv('VITE_ACCOUNTS', '');
    window.localStorage.clear();
    renderWith(<App />, { route: '/' });
    expect(await screen.findByRole('heading', { level: 1, name: V1_TERMS.title })).toBeTruthy();
    expect(screen.getByText('Draft — not in force')).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
    screen.getByRole('button', { name: /continue to gradtools/i }).click();
    expect(await screen.findByText(/No results are saved yet/)).toBeTruthy();
    expect(window.localStorage.getItem('gradtools:v1:terms-accepted')).toBeNull();
    expect(firstRunStep()).toBeNull();
    /* Seeing a V1 draft never counts as accepting the account-based Terms. */
    vi.stubEnv('VITE_ACCOUNTS', 'on');
    expect(firstRunStep()).toBe('terms');
  });

  it.each(['/sign-in', '/sign-up', '/reset-password', '/first-sync'])(
    'opens the app instead of %s',
    async (route) => {
      vi.stubEnv('VITE_ACCOUNTS', '');
      markFirstRunDone();
      renderWith(<App />, { route });
      expect(await screen.findByText(/No results are saved yet/)).toBeTruthy();
      expect(screen.queryByRole('link', { name: /sign in|create account/i })).toBeNull();
    },
  );

  it('takes reports by email and offers a backup, but no sign-in', async () => {
    vi.stubEnv('VITE_ACCOUNTS', '');
    markFirstRunDone();
    renderWith(<App />, { route: '/account?section=support' });
    expect(await screen.findByText(/Do not email passwords, your USN, marksheets/)).toBeTruthy();
    expect(screen.getByText('support.gradtools@gmail.com')).toBeTruthy();
    expect(screen.getByRole('link', { name: /write an email/i }).getAttribute('href')).toBe(
      reportMailto('support.gradtools@gmail.com'),
    );
    expect(screen.getByRole('button', { name: /copy address/i })).toBeTruthy();
    expect(screen.queryByText('Loading…')).toBeNull();
    cleanup();
    renderWith(<App />, { route: '/account?section=data' });
    expect(await screen.findByRole('button', { name: /save backup file/i })).toBeTruthy();
    expect(screen.queryByText(/sign in/i)).toBeNull();
  });

  it('names Google as the mailbox provider and covers the Android app', () => {
    const policy = V1_PRIVACY_POLICY.sections.flatMap((section) => section.body).join(' ');
    expect(policy).toContain('Our mailbox is Gmail, provided by Google');
    expect(V1_PRIVACY_POLICY.sections.map((section) => section.heading)).toContain(
      'The Android app',
    );
    expect(V1_PRIVACY_POLICY.sections.map((section) => section.n)).toEqual(
      V1_PRIVACY_POLICY.sections.map((_, index) => index + 1),
    );
  });

  it('offers no buttons while the address is a placeholder', () => {
    renderWith(<EmailReport address="[support email: to be supplied]" />);
    expect(screen.getByText(/has not been set up yet/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /write an email/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /copy address/i })).toBeNull();
  });

  it('writes to a real address, with nothing about the student in the draft', () => {
    renderWith(<EmailReport address="help@example.org" />, { route: '/results/4?semester=4' });
    const link = screen.getByRole('link', { name: /write an email/i }).getAttribute('href') ?? '';
    expect(link).toBe(reportMailto('help@example.org'));
    expect(link.startsWith('mailto:help@example.org?subject=GradTools%20problem%20report')).toBe(
      true,
    );
    expect(decodeURIComponent(reportMailto('help@example.org', 'inc-1'))).toContain(
      'Incident ID: inc-1',
    );
    expect(decodeURIComponent(link)).not.toMatch(/results|semester/);
    expect(screen.getByRole('button', { name: /copy address/i })).toBeTruthy();
  });

  it('keeps both V1 documents drafts until every blank is filled', () => {
    for (const doc of [V1_TERMS, V1_PRIVACY_POLICY]) {
      const text = JSON.stringify(doc.sections);
      expect(doc.effectiveDate === null).toBe(
        doc.version.includes('draft') || /\[[^\]]*to be /.test(text),
      );
    }
  });
});
