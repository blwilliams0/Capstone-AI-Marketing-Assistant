import type { Db } from '@the-pocket/db';
import type { ReportingWindow } from '@the-pocket/shared';

export const activityDefinitions = {
  created: 'Distinct content items first created during the period.',
  revisions: 'Content versions after version one created during the period.',
  submitted: 'Distinct content items submitted during the period.',
  requests: 'Approval requests submitted during the period, including resubmissions.',
  approved: 'Distinct content items with an approval decision during the period.',
  rejected: 'Distinct content items with a rejection decision during the period.',
  changesRequested: 'Distinct content items with a changes-requested decision during the period.',
  pending: 'Requests still pending at the end of the period, including earlier submissions.',
  published: 'Formal publication records during the period, grouped by the published version.',
  decidedRequests: 'Requests with a valid approval, rejection or changes-requested decision during the period.',
  averageDecisionHours: 'Mean elapsed hours from submission to decision across decided requests. Null when the denominator is zero.',
} as const;

interface ActivityCounts {
  created: number; revisions: number; submitted: number; requests: number;
  approved: number; rejected: number; changesRequested: number; pending: number;
  published: number; decidedRequests: number; averageDecisionHours: number | null;
}

export async function activityReport(db: Db, restaurantId: string, window: ReportingWindow, practice: boolean) {
  const rows = await db.query<ActivityCounts & { distribution: { channel: string; audience: string; count: number }[] }>(`
    WITH bounds AS (
      SELECT $2::date::timestamp AT TIME ZONE 'America/Los_Angeles' AS start_at,
        ($3::date + 1)::timestamp AT TIME ZONE 'America/Los_Angeles' AS end_at
    ), items AS (
      SELECT i.* FROM content_items i
      WHERE i.restaurant_id = $1 AND ($4::boolean OR (NOT i.is_demonstration AND i.title NOT ILIKE 'demo%'))
    ), requested AS (
      SELECT a.* FROM approval_requests a JOIN items i ON i.id = a.item_id
      WHERE a.restaurant_id = $1
    ), decisions AS (
      SELECT a.id, a.item_id, a.requested_at, e.event, e.created_at
      FROM approval_events e JOIN requested a ON a.id = e.approval_id CROSS JOIN bounds b
      WHERE e.restaurant_id = $1 AND e.event IN ('approved','self_approved','rejected','changes_requested')
        AND e.created_at >= b.start_at AND e.created_at < b.end_at AND e.created_at >= a.requested_at
    ), publications AS (
      SELECT v.channel, v.audience
      FROM post_records p JOIN items i ON i.id = p.item_id
      JOIN content_versions v ON v.id = p.content_version_id AND v.restaurant_id = p.restaurant_id
      CROSS JOIN bounds b
      WHERE p.restaurant_id = $1 AND p.posted_at >= b.start_at AND p.posted_at < b.end_at
    ), breakdown AS (
      SELECT channel, audience, count(*)::int AS count FROM publications GROUP BY channel, audience
    )
    SELECT
      (SELECT count(*)::int FROM items i WHERE i.created_at >= b.start_at AND i.created_at < b.end_at) AS created,
      (SELECT count(*)::int FROM content_versions v JOIN items i ON i.id = v.item_id
        WHERE v.restaurant_id = $1 AND v.version > 1 AND v.created_at >= b.start_at AND v.created_at < b.end_at) AS revisions,
      (SELECT count(DISTINCT item_id)::int FROM requested WHERE requested_at >= b.start_at AND requested_at < b.end_at) AS submitted,
      (SELECT count(*)::int FROM requested WHERE requested_at >= b.start_at AND requested_at < b.end_at) AS requests,
      (SELECT count(DISTINCT item_id)::int FROM decisions WHERE event IN ('approved','self_approved')) AS approved,
      (SELECT count(DISTINCT item_id)::int FROM decisions WHERE event = 'rejected') AS rejected,
      (SELECT count(DISTINCT item_id)::int FROM decisions WHERE event = 'changes_requested') AS "changesRequested",
      (SELECT count(*)::int FROM requested a WHERE a.requested_at < b.end_at
        AND NOT EXISTS (
          SELECT 1 FROM approval_events e WHERE e.approval_id = a.id AND e.restaurant_id = $1
            AND e.event <> 'submitted' AND e.created_at < b.end_at
        )) AS pending,
      (SELECT count(*)::int FROM publications) AS published,
      (SELECT count(DISTINCT id)::int FROM decisions) AS "decidedRequests",
      (SELECT (avg(extract(epoch FROM (created_at - requested_at))) / 3600)::float8 FROM decisions) AS "averageDecisionHours",
      (SELECT coalesce(jsonb_agg(to_jsonb(breakdown) ORDER BY channel, audience), '[]'::jsonb) FROM breakdown) AS distribution
    FROM bounds b`, [restaurantId, window.from, window.through, practice]);
  return { window, timezone: 'America/Los_Angeles', practice, definitions: activityDefinitions, ...rows[0]! };
}
