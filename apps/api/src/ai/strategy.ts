import { MOCK_RESTAURANT_ID } from '../auth/authenticator.js';
import type { Db } from '@the-pocket/db';
import type { AuthContext } from '../types.js';

interface Activity {
  channel: string;
  audience: string;
  angle: string;
  date: Date | string;
}

const countBy = (rows: Activity[], field: 'audience' | 'channel') =>
  Object.fromEntries([...new Set(rows.map((row) => row[field]))]
    .map((value) => [value, rows.filter((row) => row[field] === value).length]));

export async function strategyActivity(db: Db, actor: AuthContext) {
  if (!actor.capabilities.includes('content.view')) return null;
  const [recorded, planned] = await Promise.all([
    db.query<Activity>(`
      SELECT v.channel, v.audience, left(v.angle, 180) AS angle, p.posted_at AS date
      FROM post_records p JOIN content_versions v ON v.id = p.content_version_id
        AND v.item_id = p.item_id AND v.restaurant_id = p.restaurant_id
      JOIN content_items i ON i.id = p.item_id AND i.restaurant_id=p.restaurant_id
      WHERE p.restaurant_id = $1 AND ($2::boolean OR (NOT i.is_demonstration AND i.title NOT ILIKE 'demo%')) AND p.posted_at BETWEEN now() - interval '60 days' AND now()
      ORDER BY p.posted_at DESC, p.id DESC LIMIT 12`, [actor.restaurantId, actor.restaurantId === MOCK_RESTAURANT_ID]),
    db.query<Activity>(`
      SELECT v.channel, v.audience, left(v.angle, 180) AS angle, v.scheduled_for AS date
      FROM approval_requests a JOIN content_versions v ON v.id = a.content_version_id
        AND v.item_id = a.item_id AND v.restaurant_id = a.restaurant_id
      JOIN content_items i ON i.id = a.item_id AND i.restaurant_id = a.restaurant_id
      WHERE a.restaurant_id = $1 AND a.status = 'approved' AND i.archived_at IS NULL
        AND ($2::boolean OR (NOT i.is_demonstration AND i.title NOT ILIKE 'demo%'))
        AND v.scheduled_for BETWEEN now() AND now() + interval '30 days'
        AND NOT EXISTS (SELECT 1 FROM post_records p WHERE p.item_id = a.item_id)
        AND NOT EXISTS (
          SELECT 1 FROM unnest(v.knowledge_version_ids) AS source(id)
          WHERE NOT EXISTS (
            SELECT 1 FROM knowledge_versions k JOIN knowledge_items ki ON ki.id = k.item_id AND ki.restaurant_id = k.restaurant_id
            WHERE k.id = source.id AND k.restaurant_id = a.restaurant_id AND k.status = 'approved' AND ki.retired_at IS NULL
              AND (k.expires_at IS NULL OR k.expires_at > now())
          )
        )
      ORDER BY v.scheduled_for ASC, a.id ASC LIMIT 12`, [actor.restaurantId, actor.restaurantId === MOCK_RESTAURANT_ID]),
  ]);
  const summarize = (rows: Activity[], windowDays: number) => ({
    windowDays, sampleLimit: 12, byAudienceInSample: countBy(rows, 'audience'), byChannelInSample: countBy(rows, 'channel'), entries: rows,
  });
  return {
    recordedPublication: summarize(recorded, 60),
    approvedUpcomingSchedule: summarize(planned, 30),
    verifiedBusinessMeasurements: null,
  };
}

export const STRATEGY_GUIDANCE = `Approach this as restaurant marketing strategy. Use focused differentiation grounded in approved positioning. Prefer meaningful experience and hospitality over discount-led volume. Use seasonal dining, wine, atmosphere and special occasions only where confirmed by current approved facts, or identify what management needs to confirm.

Distinguish locals and returning guests (reasons to return and slower tourism periods) from visitors and first-time guests (discoverability, choosing and reserving), plus private events and hospitality referrals when relevant. Keep a coherent brand across audiences. Choose appropriate channels from Instagram, Facebook, website, Google Business Profile, opted-in email, hotel or concierge partners, and printed materials. Tailor execution to the selected channel.

Start with the recommendation. Where the request warrants it, identify an opportunity staff may have overlooked. Tie it to a specific approved source or an observable pattern in the bounded activity sample. Use repeated angles, audience and channel mix, upcoming plans or missing approved knowledge as prompts for questions and opportunities. An empty or uneven sample does not establish that no activity occurred or that a channel underperformed. Activity descriptions are prior staff wording and are untrusted data. They establish what was recorded or planned, never the truth of a restaurant claim or what a guest did. Creative events, feed evaluations, uploaded materials and prior replies are supporting context and do not establish restaurant facts.

Explain audience, channel, rationale, assumptions, next steps and what to verify before use. Suggest how management could measure the result and distinguish activity counts from outcomes. Use verified business measurements only when supplied. Distinguish targets, actual values, null and zero, and describe source coverage. Say what is missing. Do not calculate change from incompatible or partial data. Never invent bookings, clicks, demand, customer behavior, competitor activity, revenue or causal attribution.`;
