import { z } from 'zod';
import sharp from 'sharp';
import { boundedJson, createMetaMediaReader, InstagramReadError } from './meta-reader.js';
import type { PublishedMediaReader } from './practice.js';
import { downloadPreview } from './preview.js';

export interface InstagramProvider {
  mode: 'live' | 'practice';
  authorizationUrl(state: string): string;
  exchange(code: string): Promise<{ accountId: string; scopedId?: string; username: string; token: string; expiresIn: number; scopes?: string[] }>;
  renew(token: string): Promise<{ token: string; expiresIn: number }>;
  reader(accountId: string, token: string, scenario?: string): PublishedMediaReader;
  preview(url: string): Promise<Buffer>;
}
export const readScope = 'instagram_business_basic';
const tokenValue = z.string().min(1).max(4096);
const longToken = z.object({ access_token: tokenValue, expires_in: z.number().int().positive().max(90 * 86400) });
const shortToken = z.object({ access_token: tokenValue, user_id: z.string().regex(/^\d{1,40}$/),
  permissions: z.union([z.array(z.string()), z.string()]).optional() });
const accountId = z.union([z.string().regex(/^\d{1,40}$/), z.number().int().positive().max(Number.MAX_SAFE_INTEGER).transform(String)]);

export function createInstagramProvider(config: { appId: string; appSecret: string; callback: string; version: string; fetcher?: typeof fetch }): InstagramProvider {
  const fetcher = config.fetcher ?? fetch;
  async function call(url: URL | string, init?: RequestInit) {
    try {
      const result = await fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8000) });
      if (!result.ok) {
        const error = z.object({ error: z.object({ code: z.number() }) }).safeParse(await boundedJson(result).catch(() => null));
        const code = error.success ? error.data.error.code : undefined;
        throw new InstagramReadError(result.status === 429 || [4, 17, 32, 613, 80002].includes(code ?? 0) ? 'rate_limited'
          : result.status === 401 || code === 190 ? 'expired' : 'unavailable');
      }
      return await boundedJson(result, true);
    } catch (error) {
      throw error instanceof InstagramReadError ? error : new InstagramReadError('unavailable');
    }
  }
  const long = async (path: string, params: Record<string, string>) => {
    const url = new URL(path, 'https://graph.instagram.com');
    url.search = new URLSearchParams(params).toString();
    const value = longToken.parse(await call(url));
    return { token: value.access_token, expiresIn: value.expires_in };
  };
  return {
    mode: 'live',
    authorizationUrl(state) {
      const url = new URL('https://www.instagram.com/oauth/authorize');
      url.search = new URLSearchParams({ client_id: config.appId, redirect_uri: config.callback,
        scope: readScope, response_type: 'code', state, enable_fb_login: 'false', force_reauth: 'true' }).toString();
      return url.href;
    },
    async exchange(code) {
      const form = new FormData();
      for (const [name, value] of Object.entries({ client_id: config.appId, client_secret: config.appSecret,
        grant_type: 'authorization_code', redirect_uri: config.callback, code })) form.set(name, value);
      const response = await call('https://api.instagram.com/oauth/access_token', { method: 'POST', body: form });
      const short = z.union([shortToken, z.object({ data: z.tuple([shortToken]) }).transform(({ data }) => data[0])]).parse(response);
      const scopes = typeof short.permissions === 'string' ? short.permissions.split(/[\s,]+/) : short.permissions;
      if (scopes && !scopes.includes(readScope)) throw new InstagramReadError('expired');
      const credentials = await long('/access_token', { grant_type: 'ig_exchange_token', client_secret: config.appSecret, access_token: short.access_token });
      const identitySchema = z.object({ id: accountId.optional(), user_id: accountId, username: z.string().regex(/^[A-Za-z0-9._]{1,30}$/),
        account_type: z.string().transform((value) => value.toUpperCase()).pipe(z.enum(['BUSINESS', 'MEDIA_CREATOR', 'CREATOR'])) });
      const profile = await call(`https://graph.instagram.com/${config.version}/me?fields=id,user_id,username,account_type`, {
        headers: { Authorization: `Bearer ${credentials.token}` },
      });
      const identity = z.union([identitySchema, z.object({ data: z.tuple([identitySchema]) }).transform(({ data }) => data[0])]).parse(profile);
      if ((identity.id ?? identity.user_id) !== short.user_id && identity.user_id !== short.user_id) throw new InstagramReadError('expired');
      return { ...credentials, accountId: identity.user_id, scopedId: identity.id ?? short.user_id, username: identity.username, scopes };
    },
    renew(token) { return long('/refresh_access_token', { grant_type: 'ig_refresh_token', access_token: token }); },
    reader(id, token) { return createMetaMediaReader({ accountId: id, token, apiVersion: config.version, fetcher, previews: true }); },
    preview: downloadPreview,
  };
}

export function createPracticeInstagramProvider(callback: string): InstagramProvider {
  const kinds = ['photo', 'carousel', 'reel', 'video'] as const;
  return {
    mode: 'practice',
    authorizationUrl(state) {
      const url = new URL(callback);
      url.search = new URLSearchParams({ state, code: 'fictional-grant' }).toString();
      return url.href;
    },
    async exchange(code) {
      if (code !== 'fictional-grant') throw new InstagramReadError('unavailable');
      return { accountId: '1000', username: 'fictional_pocket_studio', token: 'fictional-server-credential', expiresIn: 60 * 86400 };
    },
    async renew() { return { token: 'fictional-renewed-credential', expiresIn: 60 * 86400 }; },
    reader(_id, _token, scenario) {
      return { async page(cursor) {
        if (scenario === 'expired' || scenario === 'rate_limited' || scenario === 'unavailable') throw new InstagramReadError(scenario);
        const items = kinds.map((kind, index) => ({ id: String(index + 101), kind,
          title: `Fictional Instagram ${kind}`, publishedAt: new Date(Date.UTC(2026, 9, 5 - index)).toISOString(),
          previewUrl: kind === 'video' ? undefined : `fixture:${index}` }));
        return cursor ? { items: items.slice(1, scenario === 'changed' ? 2 : 4) } : { items: items.slice(0, 2), next: 'second' };
      } };
    },
    async preview(url) {
      const color = ['#585b60', '#89745c', '#5d3934'][Number(url.slice(-1))] ?? '#585b60';
      const svg = `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><rect width="640" height="480" fill="${color}"/><circle cx="320" cy="200" r="106" fill="#d3bd96"/><circle cx="320" cy="200" r="82" fill="#b49a71"/><text x="320" y="371" font-size="24" text-anchor="middle" fill="white">Fictional studio photograph</text></svg>`;
      return sharp(Buffer.from(svg)).jpeg().toBuffer();
    },
  };
}
