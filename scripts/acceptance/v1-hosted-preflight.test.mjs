import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hostedTarget } from '../v1-hosted-preflight.mjs';

const ref = 'abcdefghijklmnopqrst';
const base = { POCKET_HOSTED_ENV: 'staging', POCKET_HOSTED_PROJECT_REF: ref,
  SUPABASE_URL: `https://${ref}.supabase.co`,
  DATABASE_URL: `postgresql://postgres.${ref}:fixture@aws-0-us-west-1.pooler.supabase.com:5432/postgres?sslmode=verify-full` };

test('binds the expected Auth, database and environment to a new project', () => {
  assert.equal(hostedTarget(base).ref, ref);
  const direct = `postgresql://postgres:fixture@db.${ref}.supabase.co:5432/postgres?sslmode=verify-full`;
  assert.equal(hostedTarget({ ...base, DATABASE_URL: direct }).databaseUrl, direct);
  const shared = 'mbreqjzeahistjyrhwto';
  for (const env of [
    { ...base, POCKET_HOSTED_ENV: 'development' },
    { ...base, POCKET_HOSTED_PROJECT_REF: shared, SUPABASE_URL: `https://${shared}.supabase.co`,
      DATABASE_URL: base.DATABASE_URL.replaceAll(ref, shared) },
    { ...base, SUPABASE_URL: 'https://another.supabase.co' },
    { ...base, DATABASE_URL: base.DATABASE_URL.replace(ref, 'differentproject') },
    { ...base, DATABASE_URL: base.DATABASE_URL.replace('5432', '6543') },
    { ...base, DATABASE_URL: base.DATABASE_URL.replace('verify-full', 'disable') },
    { ...base, DATABASE_URL: base.DATABASE_URL.replace('pooler.supabase.com', 'pooler.supabase.com.fixture.invalid') },
  ]) assert.throws(() => hostedTarget(env));
});
