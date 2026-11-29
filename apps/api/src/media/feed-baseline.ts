import type { Db } from '@the-pocket/db';
import { feedBaselineEntrySchema, type FeedBaseline, type FeedBaselineEntry } from '@the-pocket/shared';
import { z } from 'zod';
import { recordAudit } from '../audit.js';
import type { PolicyRouter } from '../policy.js';
import { albumGrant } from './collections.js';

const revision = z.number().int().nonnegative();
const update = z.discriminatedUnion('action', [
  z.object({ action: z.literal('save'), revision, items: z.array(feedBaselineEntrySchema).max(36) }).strict(),
  z.object({ action: z.literal('publish'), revision, item: feedBaselineEntrySchema }).strict(),
]);

export async function readFeedBaseline(db: Db, tenant: string): Promise<FeedBaseline> {
  const [row] = await db.query<{ revision: number; items: FeedBaselineEntry[] }>(
    'SELECT revision, items FROM feed_baselines WHERE restaurant_id=$1', [tenant]);
  if (!row) return { revision: 0, items: [] };
  const allowed = await db.query<{ id: string }>(`SELECT a.id FROM visual_assets a
    WHERE a.restaurant_id=$1 AND $2::boolean AND ${albumGrant} AND a.id=ANY($4::uuid[])`,
  [tenant, true, false, row.items.map(({ assetId }) => assetId)]);
  const ids = new Set(allowed.map(({ id }) => id));
  return { revision: row.revision, items: row.items.map((item) => ids.has(item.assetId) ? item : null) };
}

export function addFeedBaselineRoutes(router: PolicyRouter, db: Db) {
  router.get('/visual/feed-baseline', 'content.draft', async (req, res) => {
    res.set('Cache-Control', 'private, no-store').json(await readFeedBaseline(db, req.auth!.restaurantId));
  });
  router.post('/visual/feed-baseline', 'brand.approve', async (req, res) => {
    const body = update.safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: 'Invalid existing feed update.' });
    const input = body.data;
    const actor = req.auth!;
    const result = await db.transaction(async (tx) => {
      const tenant = actor.restaurantId;
      await tx.query('SELECT id FROM restaurants WHERE id=$1 FOR UPDATE', [tenant]);
      const [prior] = await tx.query<{ revision: number; items: FeedBaselineEntry[] }>(
        'SELECT revision, items FROM feed_baselines WHERE restaurant_id=$1', [tenant]);
      const version = prior?.revision ?? 0;
      if (version !== input.revision) return 'conflict';
      if (input.action === 'publish' && input.item.postUrl) {
        const identity = new URL(input.item.postUrl).pathname.replace(/\/$/, '');
        const records = await tx.query(`SELECT 1 FROM post_records WHERE restaurant_id=$1
          AND regexp_replace(split_part(split_part(post_url,'?',1),'#',1), '^https?://(www[.])?instagram[.]com|/$', '', 'g')=$2 LIMIT 1`, [tenant, identity]);
        if (records.length) return 'formal';
      }
      const items = input.action === 'save' ? input.items : [input.item, ...(prior?.items ?? []).filter(({ assetId }) => assetId !== input.item.assetId)];
      const ids = items.map(({ assetId }) => assetId);
      if (ids.length > 36 || new Set(ids).size !== ids.length) return 'invalid';
      const authorized = await tx.query(`SELECT a.id FROM visual_assets a WHERE a.restaurant_id=$1
        AND $2::boolean AND ${albumGrant} AND a.id = ANY($4::uuid[])`, [tenant, true, false, ids]);
      if (authorized.length !== ids.length) return 'access';
      await tx.query(`INSERT INTO feed_baselines (restaurant_id,revision,items) VALUES ($1,$2,$3::jsonb)
        ON CONFLICT (restaurant_id) DO UPDATE SET revision=EXCLUDED.revision,items=EXCLUDED.items`,
      [tenant, version + 1, JSON.stringify(items)]);
      await recordAudit(tx, { restaurantId: tenant, actorUserId: actor.userId,
        action: input.action === 'publish' ? 'visual.feed_manually_reported' : 'visual.feed_baseline_saved',
        requestId: req.requestId, details: { revision: version + 1, items } });
      return { revision: version + 1, items };
    });
    if (result === 'conflict') return res.status(409).json({ error: 'The existing feed changed. Reload before saving.' });
    if (result === 'access') return res.status(400).json({ error: 'Existing feed photos must be shared through a team album. Remove unavailable tiles before saving.' });
    if (result === 'formal') return res.status(409).json({ error: 'This link already has a formal publication record in the grid.' });
    if (result === 'invalid') return res.status(400).json({ error: 'Use up to 36 distinct existing photos.' });
    return res.json(result);
  });
}
