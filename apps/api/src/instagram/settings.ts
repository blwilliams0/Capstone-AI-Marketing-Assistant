import { randomBytes } from 'node:crypto';
import type { InstagramSettings } from './connection.js';
import { createInstagramProvider, createPracticeInstagramProvider } from './provider.js';

export function loadInstagramSettings(webOrigin: string, authMode: 'mock' | 'supabase',
  databaseUrl?: string, env: NodeJS.ProcessEnv = process.env): InstagramSettings | undefined {
  const origin = new URL(webOrigin);
  if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) return undefined;
  const callback = new URL('/instagram/callback', origin).href;
  const practice = databaseUrl === 'postgresql://pocket_preview@127.0.0.1:55437/postgres';
  if (authMode === 'mock') {
    if (!practice || origin.href !== 'http://127.0.0.1:5173/') return undefined;
    return { callback, key: Buffer.from(env.INSTAGRAM_PRACTICE_KEY ?? randomBytes(32).toString('hex'), 'hex'),
      provider: createPracticeInstagramProvider(callback) };
  }
  if (practice || env.INSTAGRAM_ENABLED !== 'true') return undefined;
  const appId = env.INSTAGRAM_APP_ID ?? '';
  const appSecret = env.INSTAGRAM_APP_SECRET ?? '';
  const expectedUsername = env.INSTAGRAM_EXPECTED_USERNAME ?? '';
  const key = env.INSTAGRAM_TOKEN_KEY ?? '';
  const version = env.INSTAGRAM_API_VERSION ?? 'v27.0';
  if (!callback.startsWith('https://') || !/^\d{1,40}$/.test(appId) || !appSecret
    || !/^[a-fA-F0-9]{64}$/.test(key) || !/^[A-Za-z0-9._]{1,30}$/.test(expectedUsername)
    || !/^v\d{1,3}\.\d{1,2}$/.test(version)) return undefined;
  return { callback, expectedUsername, key: Buffer.from(key, 'hex'),
    provider: createInstagramProvider({ appId, appSecret, callback, version }) };
}
