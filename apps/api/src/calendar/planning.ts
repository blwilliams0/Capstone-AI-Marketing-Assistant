import type { Db } from '@the-pocket/db';
import {
  defaultNotificationPreferences, nextPlanningDay, notificationPreferences, pacificInstant,
  planningAction, planningInput, planningKind,
  type PlanningEntry, type PlanningInput, type NotificationPreferences,
} from '@the-pocket/shared';
import { z } from 'zod';
import { recordAudit } from '../audit.js';
import type { PolicyRouter } from '../policy.js';
import type { AuthContext } from '../types.js';

const idSchema = z.uuid();
const access = `e.restaurant_id = $1 AND e.status <> 'deleted'
  AND (e.owner_id = $2 OR e.assignee_id = $2 OR e.visibility = 'team' OR ($3::boolean AND e.visibility = 'assigned'))`;
const editable = `((e.visibility = 'personal' AND e.owner_id = $2) OR ($3::boolean AND e.visibility <> 'personal'))`;
const entries = `SELECT e.id, e.revision, e.status, e.payload, e.due_at, e.snoozed_until, e.repeat_anchor, e.owner_id = $2 AS owned,
  ${editable} AS editable,
  (${editable} OR COALESCE(e.assignee_id = $2, false)) AS actionable,
  p.id AS post_id, linked.id AS event_id
 FROM planning_entries e
 LEFT JOIN content_items p ON p.id = (e.payload->>'postId')::uuid
   AND p.restaurant_id = e.restaurant_id AND p.archived_at IS NULL
 LEFT JOIN planning_entries linked ON linked.id = (e.payload->>'eventId')::uuid AND linked.kind = 'event'
   AND linked.restaurant_id = e.restaurant_id AND linked.status = 'open'
   AND (linked.owner_id = $2 OR linked.assignee_id = $2 OR linked.visibility = 'team'
     OR ($3::boolean AND linked.visibility = 'assigned'))`;
type Row = {
  id: string; revision: number; status: PlanningEntry['status']; payload: PlanningInput;
  due_at: Date; snoozed_until: Date | null; repeat_anchor: number; owned: boolean;
  editable: boolean; actionable: boolean; post_id: string | null; event_id: string | null;
};
const actorKey = (actor: AuthContext) => [actor.restaurantId, actor.userId, actor.role === 'admin'] as const;
const view = (row: Row): PlanningEntry => ({
  ...row.payload, id: row.id, revision: row.revision, status: row.status,
  editable: row.editable, actionable: row.actionable, postId: row.post_id, eventId: row.event_id,
  dueAt: new Date(row.due_at).toISOString(), snoozedUntil: row.snoozed_until ? new Date(row.snoozed_until).toISOString() : null,
});

export async function calendarPlanning(db: Db, actor: AuthContext, from: string, to: string) {
  return (await db.query<Row>(`${entries} WHERE ${access} AND e.status = 'open'
    AND e.local_day <= $5::date AND e.end_day >= $4::date ORDER BY e.local_day, e.due_at, e.id LIMIT 1000`,
  [...actorKey(actor), from, to])).map(view);
}

export function addPlanningRoutes(r: PolicyRouter, db: Db) {
  r.get('/planning', 'member', async (req, res) => {
    const query = z.object({ kind: planningKind }).safeParse(req.query);
    if (!query.success) return res.status(400).json({ error: 'Choose events or reminders.' });
    const rows = await db.query<Row>(`${entries} WHERE ${access} AND e.kind = $4
      ORDER BY (e.status <> 'open'), CASE WHEN e.status = 'open' THEN e.due_at END, e.changed_at DESC, e.id LIMIT 250`,
    [...actorKey(req.auth!), query.data.kind]);
    return res.json({ entries: rows.map(view) });
  });

  r.get('/planning/people', 'users.manage', async (req, res) => {
    const people = await db.query(`SELECT p.user_id AS id, p.name FROM memberships m JOIN profiles p ON p.user_id = m.user_id
      WHERE m.restaurant_id = $1 AND m.status = 'active' ORDER BY p.name, p.user_id`, [req.auth!.restaurantId]);
    return res.json({ people });
  });

  r.get('/planning/:id', 'member', async (req, res) => {
    const id = idSchema.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ error: 'Invalid planning entry.' });
    const [row] = await db.query<Row>(`${entries} WHERE ${access} AND e.id = $4`, [...actorKey(req.auth!), id.data]);
    return row ? res.json(view(row)) : res.status(404).json({ error: 'Planning entry unavailable.' });
  });

  r.post('/planning', 'member', async (req, res) => {
    const parsed = planningInput.safeParse(req.body);
    const query = z.object({ id: idSchema.optional(), revision: z.coerce.number().int().positive().optional() }).safeParse(req.query);
    if (!parsed.success || !query.success || Boolean(query.data.id) !== Boolean(query.data.revision)) {
      return res.status(400).json({ error: parsed.error?.issues[0]?.message ?? 'Invalid planning entry or revision.' });
    }
    const actor = req.auth!;
    const value = parsed.data;
    const { id, revision } = query.data;
    const due = pacificInstant(value.day, value.time ?? (value.kind === 'reminder' ? '09:00' : '00:00'));
    if (!due || (value.endTime && !pacificInstant(value.endDay ?? value.day, value.endTime))) {
      return res.status(400).json({ error: 'That Pacific time does not exist. Choose a different time.' });
    }
    if ((value.kind === 'event' && !actor.capabilities.includes('content.draft'))
      || (value.visibility !== 'personal' && actor.role !== 'admin')) {
      return res.status(403).json({ error: 'You do not have permission for this planning action.' });
    }
    const result = await db.transaction(async (tx) => {
      let anchor = Number(value.day.slice(-2));
      if (id) {
        const [row] = await tx.query<Row>(`${entries} WHERE ${access} AND e.id = $4 FOR UPDATE OF e`, [...actorKey(actor), id]);
        if (!row || !row.editable || row.payload.kind !== value.kind || (!row.owned && value.visibility === 'personal')) return 404;
        if (row.payload.day === value.day && row.payload.recurrence === value.recurrence) anchor = row.repeat_anchor;
        if (row.revision !== revision || row.status !== 'open') return 409;
      }
      if (value.assigneeId && !(await tx.query(`SELECT 1 FROM memberships
        WHERE restaurant_id = $1 AND user_id = $2 AND status = 'active' FOR SHARE`, [actor.restaurantId, value.assigneeId])).length) return 400;
      if (value.postId && !(await tx.query(`SELECT 1 FROM content_items WHERE restaurant_id = $1 AND id = $2 AND archived_at IS NULL`,
        [actor.restaurantId, value.postId])).length) return 400;
      if (value.eventId && !(await tx.query(`${entries} WHERE ${access} AND e.id = $4 AND e.kind = 'event' AND e.status = 'open'`,
        [...actorKey(actor), value.eventId])).length) return 400;
      const args = [value.visibility, value.assigneeId, JSON.stringify(value), value.day, value.endDay ?? value.day,
        due.toISOString(), anchor];
      const [saved] = id
        ? await tx.query<{ id: string; revision: number }>(`UPDATE planning_entries SET visibility = $1, assignee_id = $2,
            payload = $3, local_day = $4, end_day = $5, due_at = $6, repeat_anchor = $7,
            snoozed_until = NULL, revision = revision + 1, changed_at = now() WHERE id = $8 RETURNING id, revision`, [...args, id])
        : await tx.query<{ id: string; revision: number }>(`INSERT INTO planning_entries
            (visibility, assignee_id, payload, local_day, end_day, due_at, repeat_anchor, restaurant_id, owner_id, kind)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id, revision`, [...args, actor.restaurantId, actor.userId, value.kind]);
      await recordAudit(tx, { restaurantId: actor.restaurantId, actorUserId: actor.userId, action: id ? 'planning.updated' : 'planning.created',
        targetType: value.kind, targetId: saved!.id, requestId: req.requestId, details: { revision: saved!.revision } });
      return saved!;
    });
    if (typeof result === 'number') return res.status(result).json({ error: 'The entry, assignment, or related item is unavailable or changed.' });
    return res.status(id ? 200 : 201).json(result);
  });

  r.post('/planning/:id/action', 'member', async (req, res) => {
    const id = idSchema.safeParse(req.params.id);
    const input = planningAction.safeParse(req.body);
    if (!id.success || !input.success) return res.status(400).json({ error: 'Invalid planning action.' });
    const actor = req.auth!;
    const { action, revision } = input.data;
    const result = await db.transaction(async (tx) => {
      const [row] = await tx.query<Row>(`${entries} WHERE ${access} AND e.id = $4 FOR UPDATE OF e`, [...actorKey(actor), id.data]);
      const reminderAction = action === 'complete' || action === 'snooze';
      if (!row || (reminderAction ? !row.actionable || row.payload.kind !== 'reminder' : !row.editable)) return 404;
      if (row.revision !== revision || (row.status !== 'open' && action !== 'delete')) return 409;
      const status = { complete: 'complete', snooze: 'open', cancel: 'cancelled', delete: 'deleted' }[action];
      await tx.query(`UPDATE planning_entries SET status = $2,
        snoozed_until = CASE WHEN $3 = 'snooze' THEN greatest(now() + interval '1 hour', due_at - make_interval(mins => coalesce((payload->>'notifyMinutes')::integer, 0))) ELSE NULL END,
        revision = revision + 1, changed_at = now() WHERE id = $1`, [id.data, status, action]);
      if (action === 'complete') {
        const { recurrence, day, time, repeatUntil } = row.payload;
        let next = nextPlanningDay(day, recurrence, row.repeat_anchor);
        let when = next && pacificInstant(next, time ?? '09:00');
        // Shift the exceptional spring-gap occurrence for that day only.
        if (next && !when) when = pacificInstant(next, '03:00');
        if (repeatUntil && next && next > repeatUntil) next = undefined;
        if (next && when) {
          await tx.query(`INSERT INTO planning_entries
            (restaurant_id, owner_id, assignee_id, kind, visibility, payload, local_day, end_day, due_at, repeat_anchor)
            SELECT restaurant_id, owner_id, assignee_id, kind, visibility, payload || jsonb_build_object('day', $2::text),
              $2::date, $2::date, $3, repeat_anchor FROM planning_entries WHERE id = $1`,
          [id.data, next, when.toISOString()]);
        }
      }
      await recordAudit(tx, { restaurantId: actor.restaurantId, actorUserId: actor.userId, action: `planning.${action}`,
        targetType: row.payload.kind, targetId: row.id, requestId: req.requestId, details: { revision: revision + 1 } });
      return 200;
    });
    return res.status(result).json(result === 200 ? { status: action } : { error: 'Planning entry unavailable or changed.' });
  });

  r.get('/notification-preferences', 'member', async (req, res) => {
    const { restaurantId, userId } = req.auth!;
    const [row] = await db.query<{ settings: NotificationPreferences }>(`SELECT settings FROM planning_notification_preferences
      WHERE restaurant_id = $1 AND user_id = $2`, [restaurantId, userId]);
    const [delivery] = await db.query<{ confirmedAt: Date | null }>(`SELECT max(sent_at) AS "confirmedAt"
      FROM planning_email_receipts WHERE restaurant_id = $1 AND user_id = $2`, [restaurantId, userId]);
    return res.json({ ...(row?.settings ?? defaultNotificationPreferences), lastEmailConfirmedAt: delivery?.confirmedAt ?? null });
  });

  r.post('/notification-preferences', 'member', async (req, res) => {
    const input = notificationPreferences.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Invalid notification preferences.' });
    const { restaurantId, userId } = req.auth!;
    await db.query(`INSERT INTO planning_notification_preferences (restaurant_id, user_id, settings) VALUES ($1,$2,$3)
      ON CONFLICT (restaurant_id, user_id) DO UPDATE SET settings = excluded.settings`, [restaurantId, userId, JSON.stringify(input.data)]);
    return res.json(input.data);
  });
}
