import type { Db } from './types.js';

/** Check due reminders against current membership and the recipient's current preferences. */
export async function deliverPlanningInApp(db: Db, restaurantId: string, now = new Date()) {
  await db.query(`INSERT INTO notifications (restaurant_id, recipient_user_id, kind, title, body, link, dedupe_key)
    SELECT e.restaurant_id, m.user_id, CASE WHEN e.kind = 'event' THEN 'planning_event' ELSE 'manual_reminder' END,
      e.payload->>'title', CASE WHEN e.kind = 'event' THEN 'Calendar event' ELSE 'Manual reminder' END,
      CASE WHEN e.kind = 'event' THEN '/calendar?entry=' ELSE '/reminders?entry=' END || e.id,
      'planning:' || e.id || ':' || e.revision
    FROM planning_entries e
    JOIN memberships m ON m.restaurant_id = e.restaurant_id AND m.status = 'active'
      AND (e.visibility = 'team' OR (e.visibility = 'assigned' AND e.assignee_id = m.user_id)
        OR (e.visibility = 'personal' AND e.owner_id = m.user_id))
    LEFT JOIN planning_notification_preferences p ON p.restaurant_id = m.restaurant_id AND p.user_id = m.user_id
    WHERE e.restaurant_id = $1 AND e.status = 'open' AND e.payload->>'notifyMinutes' IS NOT NULL
      AND COALESCE(e.snoozed_until, e.due_at - make_interval(mins => (e.payload->>'notifyMinutes')::integer))
        BETWEEN $2::timestamptz - interval '48 hours' AND $2::timestamptz
      AND coalesce((p.settings->>'inApp')::boolean, true)
      AND CASE WHEN e.kind = 'event' THEN coalesce((p.settings->>'events')::boolean, true)
        ELSE coalesce((p.settings->>'reminders')::boolean, true) END
    ON CONFLICT (recipient_user_id, dedupe_key) DO NOTHING`, [restaurantId, now.toISOString()]);
}
