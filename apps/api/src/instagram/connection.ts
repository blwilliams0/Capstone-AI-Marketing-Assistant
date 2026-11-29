import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Db } from '@the-pocket/db';
import { capabilitiesFor, type InstagramConnection, type Role } from '@the-pocket/shared';
import { z } from 'zod';
import { recordAudit } from '../audit.js';
import type { PolicyRouter } from '../policy.js';
import type { AuthContext } from '../types.js';
import { InstagramReadError } from './meta-reader.js';
import { fetchPublishedMedia } from './practice.js';
import type { InstagramProvider } from './provider.js';

export interface InstagramSettings {
  callback: string;
  key: Buffer;
  provider: InstagramProvider;
  expectedUsername?: string;
}

type Media = InstagramConnection['media'];
type SyncError = InstagramConnection['lastError'];
interface Connection {
  generation: string;
  account_id: string | null;
  username: string | null;
  encrypted_token: string | null;
  expires_at: string | null;
  issued_at: string | null;
  last_attempt_at: string | null;
  last_synced_at: string | null;
  last_error: SyncError;
  lease_until: string | null;
  media: Media;
}
const columns = 'generation, account_id, username, encrypted_token, expires_at, issued_at, last_attempt_at, last_synced_at, last_error, lease_until, media';
const nonce = z.string().regex(/^[a-f0-9]{64}$/);
const startSchema = z.object({ browser: nonce }).strict();
const finishSchema = z.object({ browser: nonce, state: nonce, callback: z.string().max(500),
  code: z.string().min(1).max(2048).optional(), denied: z.literal(true).optional() }).strict()
  .refine(({ code, denied }) => Boolean(code) !== Boolean(denied));
const syncSchema = z.object({ scenario: z.enum(['normal', 'changed', 'expired', 'rate_limited', 'unavailable']).optional() }).strict();
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const previewLifetime = 24 * 3600 * 1000;
const day = 24 * 3600 * 1000;
const expired = (value: string | null) => !value || Date.parse(value) <= Date.now();

export function tokenCipher(key: Buffer) {
  if (key.length !== 32) throw new Error('Instagram encryption key must be 32 bytes.');
  return {
    seal(token: string, binding: string) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(Buffer.from(binding));
      const data = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
      return Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), data]).toString('base64');
    },
    open(token: string, binding: string) {
      const bytes = Buffer.from(token, 'base64');
      if (bytes.length < 30 || bytes[0] !== 1) throw new Error('Invalid encrypted Instagram credential.');
      const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(1, 13));
      cipher.setAAD(Buffer.from(binding));
      cipher.setAuthTag(bytes.subarray(13, 29));
      return Buffer.concat([cipher.update(bytes.subarray(29)), cipher.final()]).toString('utf8');
    },
  };
}

async function management(db: Db, actor: AuthContext, practice: boolean, lock = false) {
  const [row] = await db.query<{ id: string; role: Role }>(`SELECT id, role FROM memberships
    WHERE restaurant_id = $1 AND user_id = $2 AND status = 'active' ${lock ? 'FOR SHARE' : ''}`, [actor.restaurantId, actor.userId]);
  return row && (practice || row.id === actor.membershipId) && capabilitiesFor(row.role).includes('channel.connect') ? row.id : null;
}

function binding(tenant: string, generation: string, account: string) {
  return `instagram:${tenant}:${generation}:${account}`;
}

export function addInstagramRoutes(router: PolicyRouter, db: Db, settings?: InstagramSettings) {
  const provider = settings?.provider;
  const cipher = settings && tokenCipher(settings.key);
  const practice = provider?.mode === 'practice';

  async function view(tenant: string): Promise<InstagramConnection> {
    const [row] = provider ? await db.query<Connection>(`SELECT ${columns} FROM instagram_connections WHERE restaurant_id=$1`, [tenant]) : [];
    const active = row?.encrypted_token && !expired(row.expires_at);
    const fresh = Boolean(active && row.last_synced_at && Date.now() - Date.parse(row.last_synced_at) < previewLifetime);
    const state = !provider ? 'not_configured' : !row?.account_id ? 'disconnected' : row.last_error === 'reauthorize' ? 'reauthorize'
      : !active ? 'expired' : !expired(row.lease_until) ? 'syncing' : row.last_error ? 'failed' : 'connected';
    return { mode: provider?.mode ?? 'disabled', state, username: row?.username ?? null,
      lastAttemptAt: row?.last_attempt_at ?? null, lastSyncedAt: row?.last_synced_at ?? null, lastError: row?.last_error ?? null,
      media: fresh ? row?.media ?? [] : [] };
  }

  router.get('/instagram/connection', 'content.draft', async (req, res) => {
    res.set('Cache-Control', 'private, no-store').json(await view(req.auth!.restaurantId));
  });

  router.post('/instagram/authorize', 'channel.connect', async (req, res) => {
    const body = startSchema.safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: 'Invalid authorization request.' });
    if (!provider) return res.status(503).json({ error: 'Instagram is not configured.' });
    const actor = req.auth!;
    const tenant = actor.restaurantId;
    const state = randomBytes(32).toString('hex');
    const allowed = await db.transaction(async (tx) => {
      const member = await management(tx, actor, practice, true);
      if (!member) return false;
      await tx.query('INSERT INTO instagram_connections (restaurant_id) VALUES ($1) ON CONFLICT DO NOTHING', [tenant]);
      await tx.query('DELETE FROM instagram_oauth_states WHERE expires_at <= now() OR (restaurant_id=$1 AND user_id=$2)', [tenant, actor.userId]);
      await tx.query(`INSERT INTO instagram_oauth_states (state_hash, restaurant_id, user_id, membership_id, browser_hash, generation, expires_at)
        SELECT $2,$1,$3,$4,$5,generation,now() + interval '10 minutes' FROM instagram_connections WHERE restaurant_id=$1`,
      [tenant, hash(state), actor.userId, member, hash(body.data.browser)]);
      return true;
    });
    if (!allowed) return res.status(403).json({ error: 'Management authorization is required.' });
    return res.set('Cache-Control', 'no-store').json({ authorizationUrl: provider.authorizationUrl(state) });
  });

  router.post('/instagram/callback', 'channel.connect', async (req, res) => {
    const body = finishSchema.safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: 'Invalid Instagram callback.' });
    if (!provider || !cipher || !settings) return res.status(503).json({ error: 'Instagram is not configured.' });
    if (body.data.callback !== settings.callback) return res.status(400).json({ error: 'Unexpected Instagram callback location.' });
    const actor = req.auth!;
    const tenant = actor.restaurantId;
    const member = await management(db, actor, practice);
    if (!member) return res.status(403).json({ error: 'Management authorization is required.' });
    const [state] = await db.query<{ generation: string }>(`DELETE FROM instagram_oauth_states
      WHERE state_hash=$1 AND restaurant_id=$2 AND user_id=$3 AND membership_id=$4 AND browser_hash=$5 AND expires_at>now()
      RETURNING generation`, [hash(body.data.state), tenant, actor.userId, member, hash(body.data.browser)]);
    if (!state || !body.data.code) return res.status(400).json({ error: 'Authorization was declined, expired, or already used. Start again.' });
    let result;
    try { result = await provider.exchange(body.data.code); }
    catch { return res.status(502).json({ error: 'Instagram authorization could not be verified. Start again.' }); }
    if (settings.expectedUsername && settings.expectedUsername.toLowerCase() !== result.username.toLowerCase()) {
      return res.status(409).json({ error: 'This Instagram username does not match the configured restaurant account.' });
    }
    const generation = randomUUID();
    const encrypted = cipher.seal(result.token, binding(tenant, generation, result.accountId));
    const saved = await db.transaction(async (tx) => {
      if (await management(tx, actor, practice, true) !== member) return false;
      const rows = await tx.query(`UPDATE instagram_connections SET generation=$2, account_id=$3, username=$4,
        encrypted_token=$5, expires_at=$6, issued_at=now(), renewed_at=NULL, last_error=NULL, lease_id=NULL, lease_until=NULL, granted_scopes=$8, scoped_id=$9
        WHERE restaurant_id=$1 AND generation=$7 AND (account_id IS NULL OR account_id=$3) RETURNING generation`,
      [tenant, generation, result.accountId, result.username, encrypted, new Date(Date.now() + result.expiresIn * 1000).toISOString(), state.generation, result.scopes ?? null, result.scopedId ?? null]);
      if (!rows.length) return false;
      await recordAudit(tx, { restaurantId: tenant, actorUserId: actor.userId, action: 'instagram.connect', requestId: req.requestId });
      return true;
    });
    if (!saved) return res.status(409).json({ error: 'The connection or management access changed. Start again. To replace an account, disconnect it first.' });
    return res.set('Cache-Control', 'no-store').json(await view(tenant));
  });

  router.post('/instagram/disconnect', 'channel.connect', async (req, res) => {
    if (!z.object({}).strict().safeParse(req.body ?? {}).success) return res.status(400).json({ error: 'Invalid disconnect request.' });
    const actor = req.auth!;
    await db.transaction(async (tx) => {
      await tx.query('DELETE FROM instagram_connections WHERE restaurant_id=$1', [actor.restaurantId]);
      await tx.query('DELETE FROM instagram_oauth_states WHERE restaurant_id=$1', [actor.restaurantId]);
      await recordAudit(tx, { restaurantId: actor.restaurantId, actorUserId: actor.userId, action: 'instagram.disconnect', requestId: req.requestId });
    });
    return res.set('Cache-Control', 'no-store').json(await view(actor.restaurantId));
  });

  router.post('/instagram/sync', 'channel.connect', async (req, res) => {
    const body = syncSchema.safeParse(req.body);
    if (!body.success || (body.data.scenario && !practice)) return res.status(400).json({ error: 'Invalid synchronization request.' });
    if (!provider || !cipher) return res.status(503).json({ error: 'Instagram is not configured.' });
    const tenant = req.auth!.restaurantId;
    const lease = randomUUID();
    const [row] = await db.query<Connection>(`UPDATE instagram_connections SET lease_id=$2, lease_until=now()+interval '2 minutes', last_attempt_at=now()
      WHERE restaurant_id=$1 AND encrypted_token IS NOT NULL AND expires_at>now()
        AND (lease_until IS NULL OR lease_until<=now())
        AND ($3::boolean OR last_attempt_at IS NULL OR last_attempt_at < now()-interval '30 seconds')
      RETURNING ${columns}`, [tenant, lease, practice]);
    if (!row?.encrypted_token || !row.account_id) return res.status(409).json({ error: 'Connect or reauthorize Instagram, or wait before starting another refresh.' });
    const associated = binding(tenant, row.generation, row.account_id);
    const guard = [tenant, row.generation, lease];
    try {
      let token: string;
      try { token = cipher.open(row.encrypted_token, associated); }
      catch { throw new InstagramReadError('expired'); }
      if (Date.parse(row.expires_at!) - Date.now() < 7 * day && Date.now() - Date.parse(row.issued_at!) >= day) {
        const renewed = await provider.renew(token);
        token = renewed.token;
        const updated = await db.query(`UPDATE instagram_connections SET encrypted_token=$4, expires_at=$5, issued_at=now(), renewed_at=now()
          WHERE restaurant_id=$1 AND generation=$2 AND lease_id=$3 AND lease_until>now() RETURNING generation`,
        [...guard, cipher.seal(token, associated), new Date(Date.now() + renewed.expiresIn * 1000).toISOString()]);
        if (!updated.length) return res.status(409).json({ error: 'The Instagram connection changed.' });
      }
      const entries = await fetchPublishedMedia(provider.reader(row.account_id, token, body.data.scenario), true);
      const previews: Record<string, string> = {};
      for (let index = 0; index < Math.min(12, entries.length); index += 3) {
        await Promise.all(entries.slice(index, index + 3).map(async ({ id, previewUrl }) => {
          if (!previewUrl) return;
          const bytes = await provider.preview(previewUrl).catch(() => null);
          if (bytes && bytes.length <= 256 * 1024) previews[id] = bytes.toString('base64');
        }));
      }
      const media = entries.map(({ id, title, kind, publishedAt }) => ({ id, title, kind, publishedAt, hasPreview: Object.hasOwn(previews, id) }));
      const updated = await db.query(`UPDATE instagram_connections SET media=$4::jsonb, previews=$5::jsonb,
        last_synced_at=now(), last_error=NULL, lease_id=NULL, lease_until=NULL
        WHERE restaurant_id=$1 AND generation=$2 AND lease_id=$3 AND lease_until>now() RETURNING generation`,
      [...guard, JSON.stringify(media), JSON.stringify(previews)]);
      if (!updated.length) return res.status(409).json({ error: 'The Instagram connection changed.' });
    } catch (error) {
      const reason = error instanceof InstagramReadError ? error.reason : 'unavailable';
      await db.query(`UPDATE instagram_connections SET last_error=$4, lease_id=NULL, lease_until=NULL,
        encrypted_token=CASE WHEN $4 IN ('expired','reauthorize') THEN NULL ELSE encrypted_token END,
        media=CASE WHEN $4 IN ('expired','reauthorize') THEN '[]'::jsonb ELSE media END,
        previews=CASE WHEN $4 IN ('expired','reauthorize') THEN '{}'::jsonb ELSE previews END
        WHERE restaurant_id=$1 AND generation=$2 AND lease_id=$3`, [...guard, reason === 'expired' && !(practice && body.data.scenario === 'expired') ? 'reauthorize' : reason]);
    }
    return res.set('Cache-Control', 'no-store').json(await view(tenant));
  });

  router.get('/instagram/previews/:id', 'content.draft', async (req, res) => {
    const id = z.string().regex(/^\d{1,40}$/).safeParse(req.params.id);
    if (!provider || !id.success) return res.status(404).end();
    const [row] = await db.query<{ image: string | null }>(`SELECT previews->>$2 AS image FROM instagram_connections
      WHERE restaurant_id=$1 AND encrypted_token IS NOT NULL AND expires_at>now() AND last_synced_at>now()-interval '24 hours'`,
    [req.auth!.restaurantId, id.data]);
    if (!row?.image) return res.status(404).end();
    res.set('Cache-Control', 'private, no-store').type('image/jpeg').send(Buffer.from(row.image, 'base64'));
  });
}

export async function cleanupInstagram(db: Db) {
  await db.query('DELETE FROM instagram_oauth_states WHERE expires_at<=now()');
  await db.query(`UPDATE instagram_connections SET media='[]'::jsonb, previews='{}'::jsonb
    WHERE last_synced_at <= now()-interval '24 hours' AND media <> '[]'::jsonb`);
  await db.query(`UPDATE instagram_connections SET encrypted_token=NULL, media='[]'::jsonb, previews='{}'::jsonb
    WHERE encrypted_token IS NOT NULL AND expires_at<=now() AND (lease_until IS NULL OR lease_until<=now())`);
}
