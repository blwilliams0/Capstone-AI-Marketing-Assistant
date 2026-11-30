import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { createHarness } from '../testing/harness.js';
import { createPracticeInstagramProvider, createInstagramProvider } from './provider.js';
import { tokenCipher } from './connection.js';
import { downloadPreview, normalizePreview, previewDestination, previewResponseAllowed } from './preview.js';
import { InstagramReadError } from './meta-reader.js';
import { fetchPublishedMedia } from './practice.js';

const callback = 'https://studio.example.test/instagram/callback';
const browser = 'a'.repeat(64);

it('exchanges only with fixed Meta hosts, verifies professional identity and retrieves eligible media fields', async () => {
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response('{"data":[{"access_token":"fixture-short","user_id":90071992547409931,"permissions":"instagram_business_basic"}]}'))
    .mockResolvedValueOnce(Response.json({ access_token: 'fixture-long', expires_in: 5184000 }))
    .mockResolvedValueOnce(Response.json({ data: [{ id: '90071992547409931', user_id: '123456789', username: 'restaurant', account_type: 'Business' }] }))
    .mockResolvedValueOnce(Response.json({ data: [
      { id: '101', media_type: 'IMAGE', timestamp: '2026-10-03T18:00:00Z', media_url: 'https://s.cdninstagram.com/photo' },
      { id: '102', media_type: 'CAROUSEL_ALBUM', timestamp: '2026-10-02T18:00:00Z',
        children: { data: [{ media_type: 'IMAGE', media_url: 'https://s.cdninstagram.com/cover' }] } },
      { id: '103', media_type: 'VIDEO', timestamp: '2026-10-01T18:00:00Z',
        media_url: 'https://s.cdninstagram.com/video', thumbnail_url: 'https://s.cdninstagram.com/thumb' },
    ] }))
    .mockResolvedValueOnce(Response.json({ access_token: 'fixture-renewed', expires_in: 5184000 }));
  const adapter = createInstagramProvider({ appId: '7', appSecret: 'fictional', callback, version: 'v27.0', fetcher });
  const authorize = new URL(adapter.authorizationUrl('fictional-state'));
  expect(authorize.origin).toBe('https://www.instagram.com');
  expect(authorize.searchParams.get('scope')).toBe('instagram_business_basic');
  expect(authorize.searchParams.get('redirect_uri')).toBe(callback);
  const exchange = await adapter.exchange('fictional-code');
  expect(exchange).toMatchObject({ accountId: '123456789', scopedId: '90071992547409931', token: 'fixture-long' });
  expect((fetcher.mock.calls[0]![1]!.body as FormData).get('redirect_uri')).toBe(callback);
  const data = await fetchPublishedMedia(adapter.reader(exchange.accountId, exchange.token), true);
  expect(data.map((item) => item.previewUrl?.split('/').at(-1))).toEqual(['photo', 'cover', 'thumb']);
  expect(fetcher.mock.calls[3]![0].toString()).not.toContain('media_product_type');
  expect((await adapter.renew(exchange.token)).token).toBe('fixture-renewed');
  expect(fetcher.mock.calls[4]![0].toString()).toContain('/refresh_access_token?');
});

it('rejects unsafe preview destinations, private DNS, malformed images and oversized image data', async () => {
  for (const url of ['http://s.cdninstagram.com/x', 'https://localhost/x', 'https://s.cdninstagram.com.evil.test/x',
    'https://name@s.cdninstagram.com/x', 'https://s.cdninstagram.com:778/x', 'https://169.254.169.254/x']) {
    expect(() => previewDestination(url)).toThrow();
  }
  for (const address of ['10.2.3.4', '169.254.169.254', '127.0.0.1', '100.64.2.5']) {
    await expect(downloadPreview('https://s.cdninstagram.com/x', async () => [address])).rejects.toThrow('Unusable');
  }
  expect(previewResponseAllowed(302, 'image/jpeg', 100)).toBe(false);
  expect(previewResponseAllowed(200, 'video/mp4', 100)).toBe(false);
  await expect(normalizePreview(Buffer.alloc(5 * 1024 * 1024))).rejects.toThrow('too large');
  await expect(normalizePreview(Buffer.from('not an image'))).rejects.toThrow();
});

it('binds and consumes OAuth state and persists tenant-private, consistent snapshots across refresh and disconnect', async () => {
  const key = randomBytes(32);
  const practice = createPracticeInstagramProvider(callback);
  const h = await createHarness({ instagram: { callback, key, provider: practice } });
  try {
    const admin = await h.addUser('admin');
    const staff = await h.addUser('contributor');
    const other = await h.addUser('admin', { restaurantId: await h.addRestaurant('Other Restaurant') });
    const api = request(h.app);
    const post = (path: string, token = admin.token) => api.post('/api/instagram/' + path).auth(token, { type: 'bearer' });
    const get = (path: string, token = admin.token) => api.get('/api/instagram/' + path).auth(token, { type: 'bearer' });
    const start = async () => new URL((await post('authorize').send({ browser }).expect(200)).body.authorizationUrl).searchParams.get('state');
    await post('authorize', staff.token).send({ browser }).expect(403);
    const state = await start();
    const finish = { callback, browser, state, code: 'fictional-grant' };
    await post('callback').send({ ...finish, state: 'c'.repeat(64) }).expect(400);
    await post('callback').send({ ...finish, callback: callback + '/' }).expect(400);
    await post('callback').send({ ...finish, browser: 'b'.repeat(64) }).expect(400);
    await post('callback', other.token).send(finish).expect(400);
    const saved = await post('callback').send(finish).expect(200);
    expect(saved.body.state).toBe('connected');
    expect(saved.text).not.toContain('fictional-server-credential');
    await post('callback').send(finish).expect(400);
    const [stored] = await h.db.query<{ encrypted_token: string; generation: string }>('SELECT encrypted_token,generation FROM instagram_connections WHERE restaurant_id=$1', [h.restaurantId]);
    expect(stored?.encrypted_token).not.toContain('fictional-server-credential');
    expect(tokenCipher(key).open(stored!.encrypted_token, `instagram:${h.restaurantId}:${stored!.generation}:1000`)).toBe('fictional-server-credential');
    expect(() => tokenCipher(key).open(stored!.encrypted_token, 'wrong binding')).toThrow();
    const synchronized = await post('sync').send({}).expect(200);
    expect(synchronized.body.media.map((item: { id: string }) => item.id)).toEqual(['101', '102', '103', '104']);
    for (const id of ['101', '102', '103']) await get('previews/' + id, staff.token).expect('Content-Type', /image\/jpeg/).expect(200);
    await get('previews/104').expect(404);
    await get('previews/101', other.token).expect(404);
    const limited = await post('sync').send({ scenario: 'rate_limited' }).expect(200);
    expect(limited.body).toMatchObject({ state: 'failed', lastError: 'rate_limited', media: synchronized.body.media, lastSyncedAt: synchronized.body.lastSyncedAt });
    await h.db.query("UPDATE instagram_connections SET expires_at=now()+interval '1 day', issued_at=now()-interval '26 hours' WHERE restaurant_id=$1", [h.restaurantId]);
    await post('sync').send({ scenario: 'changed' }).expect(200);
    expect(await h.db.query('SELECT 1 FROM instagram_connections WHERE renewed_at IS NOT NULL')).toHaveLength(1);
    await get('previews/103').expect(404);
    expect((await post('sync').send({ scenario: 'expired' }).expect(200)).body).toMatchObject({ state: 'expired', media: [] });
    await get('previews/101').expect(404);
    const expiring = await start();
    await h.db.query("UPDATE instagram_oauth_states SET expires_at=now()-interval '1 second'");
    await post('callback').send({ ...finish, state: expiring }).expect(400);
    await post('callback').send({ ...finish, state: await start(), code: 'invalid-code' }).expect(502);
    await post('callback').send({ ...finish, state: await start() }).expect(200);
    await post('disconnect', staff.token).send({}).expect(403);
    expect((await post('disconnect').send({}).expect(200)).body).toMatchObject({ state: 'disconnected', media: [] });
    expect(await h.db.query('SELECT encrypted_token FROM instagram_connections')).toEqual([]);
  } finally { await h.db.close(); }
});

it('prevents stale authorization and sync work from restoring a disconnected or replaced account', async () => {
  const practice = createPracticeInstagramProvider(callback);
  let entered!: () => void;
  let release!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  const held = new Promise<void>((resolve) => { release = resolve; });
  let waitOnPage = false;
  let renewalFailure = false;
  const h = await createHarness({ instagram: { callback, key: randomBytes(32), provider: {
    ...practice,
    async exchange(code) {
      if (code === 'replacement') return { ...(await practice.exchange('fictional-grant')), accountId: '2000', username: 'second_fixture' };
      return practice.exchange(code);
    },
    async renew(token) {
      if (renewalFailure) throw new InstagramReadError('expired');
      return practice.renew(token);
    },
    reader(...args) {
      const reader = practice.reader(...args);
      return { async page(cursor) {
        if (waitOnPage) { entered(); await held; }
        return reader.page(cursor);
      } };
    },
  } } });
  try {
    const admin = await h.addUser('admin');
    const initiating = await h.addUser('admin');
    const api = request(h.app);
    const post = (path: string, token = admin.token) => api.post('/api/instagram/' + path).auth(token, { type: 'bearer' });
    const start = async (token = admin.token) => new URL((await post('authorize', token).send({ browser }).expect(200)).body.authorizationUrl).searchParams.get('state');
    const finish = (state: string | null, code = 'fictional-grant') => ({ callback, browser, state, code });
    const initiated = await start(initiating.token);
    await h.db.query("UPDATE memberships SET role='contributor' WHERE user_id=$1", [initiating.userId]);
    await post('callback', initiating.token).send(finish(initiated)).expect(403);
    await post('callback').send(finish(await start())).expect(200);
    await post('callback').send(finish(await start(), 'replacement')).expect(409);
    waitOnPage = true;
    const running = post('sync').send({}).then((response) => response);
    try {
      await started;
      await post('sync').send({}).expect(409);
      await post('disconnect').send({}).expect(200);
      const connected = await post('callback').send(finish(await start(), 'replacement')).expect(200);
      expect(connected.body).toMatchObject({ username: 'second_fixture', media: [] });
    } finally {
      waitOnPage = false;
      release();
    }
    expect((await running).status).toBe(409);
    await h.db.query("UPDATE instagram_connections SET issued_at=now()-interval '26 hours', expires_at=now()+interval '1 day'");
    renewalFailure = true;
    expect((await post('sync').send({}).expect(200)).body).toMatchObject({ state: 'reauthorize', media: [] });
    expect(await h.db.query('SELECT encrypted_token FROM instagram_connections')).toEqual([{ encrypted_token: null }]);
  } finally { release(); await h.db.close(); }
});
