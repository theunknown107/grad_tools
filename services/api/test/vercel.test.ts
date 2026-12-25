/**
 * The Vercel Function's environment guard, and the stream route without a doorbell.
 *
 * Every connection string here is invented; only the project references are real,
 * and those are public.
 */
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { assertSafeExposure, loadConfig } from '../src/config.js';
import type { Sql } from '../src/db/client.js';
import { createStudentRouter } from '../src/routes/me.js';
import { vercelEnvironment } from '../src/vercel.js';

const STAGING = 'rfemmvantfiumeexzags';
const PRODUCTION = 'pvlplnasgufkedpozfhp';
const db = (ref: string, port = 6543): string =>
  `postgresql://gradtools_reference.${ref}:not-a-password@aws-0-ap-south-1.pooler.supabase.com:${String(port)}/postgres?sslmode=require`;

const preview = {
  VERCEL_ENV: 'preview',
  VERCEL_URL: 'grad-tools-abc.vercel.app',
  VERCEL_BRANCH_URL: 'grad-tools-git-branch.vercel.app',
  GRADTOOLS_REFERENCE_DB_URL: db(STAGING),
};

describe('the environment a Vercel deployment runs with', () => {
  it('never uses the DATABASE_URL an integration put there', () => {
    const neon = 'postgresql://neon.example/neondb';
    expect(vercelEnvironment({ ...preview, DATABASE_URL: neon }).DATABASE_URL).toBe(db(STAGING));
    expect(() => vercelEnvironment({ VERCEL_ENV: 'preview', DATABASE_URL: neon })).toThrow(
      /GRADTOOLS_REFERENCE_DB_URL is not set/,
    );
  });

  it.each(['GRADTOOLS_REFERENCE_DB_URL', 'SUPABASE_DB_URL', 'SUPABASE_ADMIN_DB_URL'])(
    'refuses production in Preview and staging in Production through %s',
    (name) => {
      expect(() => vercelEnvironment({ ...preview, [name]: db(PRODUCTION) })).toThrow(name);
      expect(() =>
        vercelEnvironment({
          VERCEL_ENV: 'production',
          GRADTOOLS_REFERENCE_DB_URL: db(PRODUCTION),
          [name]: db(STAGING),
        }),
      ).toThrow(name);
    },
  );

  it('is not fooled by the right project named only in the password or the query', () => {
    const disguised = `${db(PRODUCTION).replace('not-a-password', STAGING)}&options=.${STAGING}`;
    expect(() => vercelEnvironment({ ...preview, GRADTOOLS_REFERENCE_DB_URL: disguised })).toThrow(
      /not the preview Supabase project/,
    );
  });

  it('refuses session mode, the wrong SUPABASE_URL and live Clerk keys in Preview', () => {
    expect(() =>
      vercelEnvironment({ ...preview, GRADTOOLS_REFERENCE_DB_URL: db(STAGING, 5432) }),
    ).toThrow(/6543/);
    expect(() =>
      vercelEnvironment({ ...preview, SUPABASE_URL: `https://${PRODUCTION}.supabase.co` }),
    ).toThrow(/SUPABASE_URL/);
    expect(() => vercelEnvironment({ ...preview, CLERK_SECRET_KEY: 'sk_live_x' })).toThrow(/Clerk/);
  });

  it('starts without sign-in when only the public Clerk key is present', () => {
    const env = vercelEnvironment({ ...preview, VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_x' });
    expect(loadConfig(env).CLERK_PUBLISHABLE_KEY).toBeUndefined();
    expect(() =>
      vercelEnvironment({ ...preview, VITE_CLERK_PUBLISHABLE_KEY: 'pk_live_x' }),
    ).toThrow(/Clerk/);
  });

  it('trusts the public address in Production only', () => {
    const address = { VERCEL_PROJECT_PRODUCTION_URL: 'grad-tools.vercel.app' };
    expect(vercelEnvironment({ ...preview, ...address }).WEB_ORIGIN).not.toContain(
      'https://grad-tools.vercel.app',
    );
    expect(
      vercelEnvironment({
        VERCEL_ENV: 'production',
        GRADTOOLS_REFERENCE_DB_URL: db(PRODUCTION),
        ...address,
      }).WEB_ORIGIN,
    ).toBe('https://localhost,https://grad-tools.vercel.app');
  });

  it('never repeats a connection string in its refusal', () => {
    let message = '';
    try {
      vercelEnvironment({ ...preview, SUPABASE_DB_URL: db(PRODUCTION, 5432) });
    } catch (error) {
      message = String(error);
    }
    expect(message).toMatch(/SUPABASE_DB_URL/);
    expect(message).not.toMatch(/not-a-password|postgres(ql)?:/);
  });

  it('passes the deployed-environment checks, trusting the deployment and the app', () => {
    const env = vercelEnvironment({
      ...preview,
      CLERK_SECRET_KEY: 'sk_test_x',
      VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_x',
    });
    const config = loadConfig(env);
    assertSafeExposure(config, env);
    expect(config.APP_ENV).toBe('staging');
    expect(config.CLERK_PUBLISHABLE_KEY).toBe('pk_test_x');
    expect(config.allowedOrigins).toEqual([
      'https://localhost',
      'https://grad-tools-abc.vercel.app',
      'https://grad-tools-git-branch.vercel.app',
    ]);
    expect(config.CLERK_AUTHORIZED_PARTIES).toBe(config.allowedOrigins.join(','));
    expect(
      vercelEnvironment({
        VERCEL_ENV: 'production',
        GRADTOOLS_REFERENCE_DB_URL: db(PRODUCTION),
      }).APP_ENV,
    ).toBe('alpha');
  });
});

describe('the notification stream where nothing can ring it', () => {
  const app = express().use(
    createStudentRouter({
      cloud: {} as Sql,
      verify: async (token: string) => ({ userId: token, token, claims: { sub: token } }),
      realtime: false,
    }),
  );
  const path = '/api/v1/me/notifications/stream';

  it('answers 204, and still only to somebody signed in', async () => {
    expect((await request(app).get(path).set('Authorization', 'Bearer someone')).status).toBe(204);
    expect((await request(app).get(path)).status).not.toBe(204);
  });
});
