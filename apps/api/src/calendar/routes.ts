import { z } from 'zod';
import { deliverPlanningInApp, runReminderScan, RESTAURANT_TIME_ZONE, type Db } from '@the-pocket/db';
import { calendarQuerySchema, hospitalityOptions, marketingOccasions, pacificDay, type CalendarResponse, type HospitalityOccasion, type NotificationView, type NotificationsResponse } from '@the-pocket/shared';
import { listPosts } from '../content/service.js';
import { badRequest } from '../knowledge/routes.js';
import { addPlanningRoutes, calendarPlanning } from './planning.js';
import type { PolicyRouter } from '../policy.js';
import { recordAudit } from '../audit.js';

const idParam = z.object({ notificationId: z.string().uuid() });

/** At most one reminder scan per restaurant per 10 minutes from the API (the worker also scans). */
const notificationVisibility = `AND EXISTS (SELECT 1 FROM (SELECT
  coalesce((p.settings->>'inApp')::boolean, true) AS enabled,
  coalesce((p.settings->>'automatic')::boolean, true) AS automatic,
  coalesce((p.settings->>'events')::boolean, true) AS events,
  coalesce((p.settings->>'reminders')::boolean, true) AS reminders
  FROM (SELECT 1) base LEFT JOIN planning_notification_preferences p
    ON p.user_id = $1 AND p.restaurant_id = $2) preference
  WHERE enabled AND CASE kind
    WHEN 'planning_event' THEN events WHEN 'manual_reminder' THEN reminders ELSE automatic END)
  AND (kind NOT IN ('planning_event', 'manual_reminder') OR EXISTS (
    SELECT 1 FROM planning_entries e WHERE e.restaurant_id = $2 AND e.status = 'open'
      AND notifications.dedupe_key = 'planning:' || e.id || ':' || e.revision
      AND (e.visibility = 'team' OR (e.visibility = 'personal' AND e.owner_id = $1)
        OR (e.visibility = 'assigned' AND e.assignee_id = $1))))`;

const SCAN_EVERY_MS = 10 * 60 * 1000;

export function addCalendarRoutes(r: PolicyRouter, db: Db) {
  addPlanningRoutes(r, db);
  const lastScan = new Map<string, number>();

  async function maybeScan(restaurantId: string) {
    const now = Date.now();
    if (now - (lastScan.get(restaurantId) ?? 0) < SCAN_EVERY_MS) return;
    lastScan.set(restaurantId, now);
    try {
      await runReminderScan(db, restaurantId);
      await deliverPlanningInApp(db, restaurantId);
    } catch (err) {
      console.error(JSON.stringify({ level: 'error', msg: 'reminder scan failed', error: err instanceof Error ? err.message : String(err) }));
    }
  }

  r.get('/notifications', 'member', async (req, res) => {
    const a = req.auth!;
    // In the background: the reply never waits for a scan (new reminders show on the next check).
    void maybeScan(a.restaurantId);
    const rows = await db.query<{ id: string; kind: NotificationView['kind']; title: string; body: string; link: string; created_at: Date | string; read_at: unknown }>(
      `SELECT id, kind, title, body, link, created_at, read_at FROM notifications
        WHERE recipient_user_id = $1 AND restaurant_id = $2 ${notificationVisibility}
        ORDER BY (read_at IS NULL) DESC, created_at DESC LIMIT 50`,
      [a.userId, a.restaurantId],
    );
    const [{ n }] = (await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM notifications WHERE recipient_user_id = $1 AND restaurant_id = $2 AND read_at IS NULL ${notificationVisibility}`,
      [a.userId, a.restaurantId],
    )) as [{ n: number }];
    const out: NotificationsResponse = {
      notifications: rows.map((x) => ({ id: x.id, kind: x.kind, title: x.title, body: x.body, link: x.link, createdAt: new Date(x.created_at).toISOString(), read: x.read_at !== null })),
      unread: n,
    };
    res.json(out);
  });

  r.post('/notifications/:notificationId/read', 'member', async (req, res) => {
    const p = idParam.safeParse(req.params);
    if (!p.success) return badRequest(res, p.error);
    const a = req.auth!;
    await db.query(`UPDATE notifications SET read_at = now() WHERE id = $1 AND recipient_user_id = $2 AND restaurant_id = $3 AND read_at IS NULL`, [
      p.data.notificationId,
      a.userId,
      a.restaurantId,
    ]);
    res.json({ status: 'read' });
  });

  r.post('/notifications/read-all', 'member', async (req, res) => {
    const a = req.auth!;
    await db.query(`UPDATE notifications SET read_at = now() WHERE recipient_user_id = $1 AND restaurant_id = $2 AND read_at IS NULL`, [a.userId, a.restaurantId]);
    res.json({ status: 'read' });
  });

  r.post('/calendar', 'brand.approve', async (req, res) => {
    const settings = z.object({ hospitalityOccasions: hospitalityOptions }).strict().safeParse(req.body);
    if (!settings.success) return badRequest(res, settings.error);
    const actor = req.auth!;
    await db.transaction(async (tx) => {
      await tx.query('UPDATE restaurants SET calendar_hospitality_occasions=$2 WHERE id=$1',
        [actor.restaurantId, settings.data.hospitalityOccasions]);
      await recordAudit(tx, { restaurantId: actor.restaurantId, actorUserId: actor.userId, action: 'calendar.occasions_changed',
        targetType: 'restaurant', targetId: actor.restaurantId, details: settings.data, requestId: req.requestId });
    });
    return res.json(settings.data);
  });

  r.get('/calendar', 'content.view', async (req, res) => {
    const q = calendarQuerySchema.safeParse(req.query);
    if (!q.success) return badRequest(res, q.error);
    const a = req.auth!;
    const { from, to } = q.data;
    const start = `($2::date::timestamp AT TIME ZONE '${RESTAURANT_TIME_ZONE}')`;
    const end = `(($3::date + 1)::timestamp AT TIME ZONE '${RESTAURANT_TIME_ZONE}')`;

    // Each post's latest version decides its date: posts scheduled in range, plus undated open posts.
    const latest = await db.query<{ item_id: string; scheduled_for: Date | string | null }>(
      `SELECT v.item_id, v.scheduled_for
         FROM content_items i
         JOIN LATERAL (SELECT item_id, scheduled_for FROM content_versions cv WHERE cv.item_id = i.id ORDER BY cv.version DESC LIMIT 1) v ON true
        WHERE i.restaurant_id = $1 AND i.archived_at IS NULL
          AND ((v.scheduled_for >= ${start} AND v.scheduled_for < ${end})
               OR (v.scheduled_for IS NULL AND NOT EXISTS (SELECT 1 FROM post_records r WHERE r.item_id = i.id)))
        ORDER BY (v.scheduled_for IS NULL), i.created_at DESC LIMIT 300`,
      [a.restaurantId, from, to],
    );
    const when = new Map(latest.map((s) => [s.item_id, s.scheduled_for]));
    const posts = latest.length ? await listPosts(db, a.restaurantId, { itemIds: latest.map((s) => s.item_id) }) : [];
    const facts = await db.query<{ item_id: string; title: string; expires_at: Date | string }>(
      `SELECT ki.id AS item_id, ki.title, kv.expires_at FROM knowledge_versions kv JOIN knowledge_items ki ON ki.id = kv.item_id AND ki.retired_at IS NULL
        WHERE kv.restaurant_id = $1 AND kv.status = 'approved' AND kv.expires_at >= ${start} AND kv.expires_at < ${end} ORDER BY kv.expires_at`,
      [a.restaurantId, from, to],
    );

    const entries = await calendarPlanning(db, a, from, to);
    const automaticRows = await db.query<CalendarResponse['automatic'][number] & { relatedId: string | null }>(`
      SELECT id, title, link, created_at AS "createdAt", read_at IS NOT NULL AS read,
        CASE WHEN kind IN ('post_due', 'post_overdue') THEN
          (SELECT item_id FROM approval_requests WHERE restaurant_id = $1 AND id::text = split_part(n.dedupe_key, ':', 2))
        WHEN kind IN ('fact_expiring', 'fact_expired') THEN
          (SELECT item_id FROM knowledge_versions WHERE restaurant_id = $1 AND id::text = split_part(n.dedupe_key, ':', 2))
        END AS "relatedId"
      FROM notifications n WHERE restaurant_id = $1 AND recipient_user_id = $4
        AND kind NOT IN ('planning_event', 'manual_reminder') AND created_at >= ${start} AND created_at < ${end}
      ORDER BY created_at, id LIMIT 300`, [a.restaurantId, from, to, a.userId]);
    const factDays = new Map(facts.map((fact) => [fact.item_id, pacificDay(new Date(fact.expires_at))]));
    const [settings] = await db.query<{ options: HospitalityOccasion[] }>(
      'SELECT calendar_hospitality_occasions AS options FROM restaurants WHERE id=$1', [a.restaurantId]);
    const hospitalityOccasions = settings?.options ?? [];
    const out: CalendarResponse = { entries, automatic: [], posts: [],
      hospitalityOccasions, occasions: marketingOccasions(from, to, hospitalityOccasions), facts: facts.map((f) => ({
      itemId: f.item_id, title: f.title, expiresAt: new Date(f.expires_at).toISOString(),
    })), unscheduled: [] };
    for (const { relatedId, ...notice } of automaticRows) {
      const day = pacificDay(new Date(notice.createdAt));
      const scheduledAt = relatedId && when.get(relatedId);
      if (relatedId && (factDays.get(relatedId) === day || (scheduledAt && pacificDay(new Date(scheduledAt)) === day))) continue;
      out.automatic.push(notice);
    }
    for (const p of posts) {
      const s = when.get(p.id);
      if (!s) {
        if (p.status !== 'posted') out.unscheduled.push({ itemId: p.id, title: p.title, status: p.status });
        continue;
      }
      const t = new Date(s);
      out.posts.push({ itemId: p.id, title: p.title, status: p.status, channel: p.channel, scheduledFor: t.toISOString() });
    }
    out.posts.sort((x, y) => x.scheduledFor.localeCompare(y.scheduledFor));
    res.json(out);
  });
}
