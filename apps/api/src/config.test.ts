import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { loadConfig } from './config.js';
import { createMockAuthenticator } from './auth/authenticator.js';
import { createApp } from './app.js';
import type { Db } from '@the-pocket/db';

const real = {
  SUPABASE_URL: 'https://example-project.supabase.co',
  DATABASE_URL: 'postgresql://user:pw@localhost:5432/db',
};

describe('configuration safety', () => {
  it('refuses mock auth in production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production', AUTH_MODE: 'mock' })).toThrow(/mock/i);
  });

  it('refuses mock auth when NODE_ENV is unset (fails closed)', () => {
    expect(() => loadConfig({ AUTH_MODE: 'mock' })).toThrow(/mock/i);
  });

  it('refuses mock auth in staging or any non-dev environment', () => {
    expect(() => loadConfig({ NODE_ENV: 'staging', AUTH_MODE: 'mock' })).toThrow(/mock/i);
  });

  it('allows mock auth only in development or test', () => {
    expect(loadConfig({ NODE_ENV: 'development', AUTH_MODE: 'mock' }).authMode).toBe('mock');
    expect(loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'mock' }).authMode).toBe('mock');
  });

  it('requires explicit verified proxy ranges and rejects forwarded trust in local authentication', () => {
    expect(loadConfig({ ...real }).trustProxy).toEqual([]);
    expect(loadConfig({ NODE_ENV: 'development', AUTH_MODE: 'mock', TRUST_PROXY: '0' }).trustProxy).toEqual([]);
    expect(loadConfig({ ...real, TRUST_PROXY: '192.0.2.14, 2001:db8::/48' }).trustProxy)
      .toEqual(['192.0.2.14', '2001:db8::/48']);
    for (const setting of ['1', 'true', 'uniquelocal', '0.0.0.0/0', '::/0', '192.0.2.0/33', '192.0.2.14,']) {
      expect(() => loadConfig({ ...real, TRUST_PROXY: setting })).toThrow(/explicit proxy IP addresses/);
    }
    expect(() => loadConfig({ NODE_ENV: 'development', AUTH_MODE: 'mock', TRUST_PROXY: '192.0.2.14' }))
      .toThrow(/hosted Supabase authentication/);
  });

  it('keeps live photo advice opt-in and ignores live AI configuration in practice auth', () => {
    const paid = { ANTHROPIC_API_KEY: 'fictional-test-key' };
    expect(loadConfig({ ...real, ...paid }).livePhotoAdvice).toBe(false);
    expect(loadConfig({ ...real, ...paid, AI_LIVE_PHOTO_ADVICE: 'true' }).livePhotoAdvice).toBe(true);
    expect(loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'mock', ...paid, AI_LIVE_PHOTO_ADVICE: 'true' })).toMatchObject({
      aiMode: 'mock', livePhotoAdvice: false,
    });
  });

  it('enables isolated evaluation only for the explicit loopback preview configuration', () => {
    const evaluation = {
      NODE_ENV: 'development', AUTH_MODE: 'mock', AI_ISOLATED_EVALUATION: 'true',
      ANTHROPIC_API_KEY: 'fictional-only', AI_MONTHLY_BUDGET_USD: '1', AI_EVALUATION_MAX_CALLS: '3',
      WEB_ORIGIN: 'http://127.0.0.1:5173', DATABASE_URL: 'postgresql://pocket_preview@127.0.0.1:55437/postgres',
    };
    expect(loadConfig(evaluation)).toMatchObject({ aiMode: 'claude', evaluationMaxCalls: 3, livePhotoAdvice: false });
    expect(loadConfig({ ...evaluation, AI_LIVE_PHOTO_ADVICE: 'true', AI_LIVE_REFERENCE_IMAGES: 'true' }))
      .toMatchObject({ livePhotoAdvice: true, liveReferenceImages: true });
    expect(loadConfig({ ...evaluation, AI_MONTHLY_BUDGET_USD: '10', AI_EVALUATION_MAX_CALLS: '100' }))
      .toMatchObject({ aiMonthlyBudgetUsd: 10, evaluationMaxCalls: 100 });
    expect(() => loadConfig({ ...evaluation, ...real })).toThrow(/practice database/);
    expect(() => loadConfig({ ...evaluation, AI_MONTHLY_BUDGET_USD: '10.01' })).toThrow(/isolated/);
    expect(() => loadConfig({ ...evaluation, AI_MONTHLY_BUDGET_USD: '0' })).toThrow(/isolated/);
    expect(() => loadConfig({ ...evaluation, AI_EVALUATION_MAX_CALLS: '101' })).toThrow(/AI_EVALUATION_MAX_CALLS/);
  });

  it('rejects a non-practice database with mock auth and rejects practice flags with real auth', () => {
    expect(() => loadConfig({ NODE_ENV: 'development', AUTH_MODE: 'mock', DATABASE_URL: real.DATABASE_URL })).toThrow(/practice database/);
    expect(() => loadConfig({ NODE_ENV: 'production', ...real, POCKET_PREVIEW_MEDIA_DIR: '/tmp/practice' })).toThrow(/Practice configuration/);
  });

  it('enforces the $100 hosted ceiling without enabling the isolated evaluation counter', () => {
    const hosted = { ...real, NODE_ENV: 'production', ANTHROPIC_API_KEY: 'fictional-only', AI_EVALUATION_MAX_CALLS: '100' };
    expect(loadConfig({ ...hosted, AI_MONTHLY_BUDGET_USD: '100' })).toMatchObject({
      aiMonthlyBudgetUsd: 100, evaluationMaxCalls: undefined, liveReferenceImages: false,
    });
    expect(() => loadConfig({ ...hosted, AI_MONTHLY_BUDGET_USD: '100.01' })).toThrow(/\$100 V1 maximum/);
    expect(loadConfig({ ...real, NODE_ENV: 'production', AI_MONTHLY_BUDGET_USD: '0' })).toMatchObject({
      aiMode: 'disabled', aiMonthlyBudgetUsd: 0, evaluationMaxCalls: undefined,
    });
  });

  it('defaults to real Supabase authentication, never mock', () => {
    expect(loadConfig({ NODE_ENV: 'development', ...real }).authMode).toBe('supabase');
  });

  it('requires Supabase settings when using real auth', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/SUPABASE_URL/);
    expect(() => loadConfig({ NODE_ENV: 'production', SUPABASE_URL: real.SUPABASE_URL })).toThrow(/DATABASE_URL/);
  });

  it('rejects invalid values', () => {
    expect(() => loadConfig({ NODE_ENV: 'production', ...real, API_PORT: 'abc' })).toThrow(/Invalid configuration/);
    expect(() => loadConfig({ NODE_ENV: 'production', ...real, WEB_ORIGIN: 'not a url' })).toThrow(/Invalid configuration/);
  });

  it('error messages never include secret values', () => {
    try {
      loadConfig({ NODE_ENV: 'production', ...real, API_PORT: 'abc', SUPABASE_SECRET_KEY: 'sb_secret_SHOULD_NOT_LEAK' });
    } catch (e) {
      expect(String(e)).not.toContain('SHOULD_NOT_LEAK');
      expect(String(e)).not.toContain('pw@localhost');
    }
  });
});

describe('mock authenticator (development only)', () => {
  const noDb = {} as Db;
  const { app } = createApp({ db: noDb, authenticator: createMockAuthenticator(), webOrigin: 'http://localhost:5173' });

  it('maps mock:<role> to that role and the shared permission matrix', async () => {
    const res = await request(app).get('/api/me').set('Authorization', 'Bearer mock:viewer');
    expect(res.status).toBe(200);
    expect(res.body.role).toBe('viewer');
    expect(res.body.capabilities).not.toContain('users.invite');
  });

  it('still enforces the backend permission checks', async () => {
    const res = await request(app)
      .post('/api/admin/invitations')
      .set('Authorization', 'Bearer mock:contributor')
      .send({ email: 'a@example.test', name: 'A', role: 'admin' });
    expect(res.status).toBe(403);
  });

  it('rejects unknown roles and missing tokens', async () => {
    expect((await request(app).get('/api/me').set('Authorization', 'Bearer mock:owner')).status).toBe(401);
    expect((await request(app).get('/api/me')).status).toBe(401);
  });
});
