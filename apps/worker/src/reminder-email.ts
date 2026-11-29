import { createHash } from 'node:crypto';
import { enqueueJob, type Db, type Job } from '@the-pocket/db';

export type ReminderEmail = { to: string; subject: string; text: string; idempotencyKey: string };
export type ReminderEmailProvider = { send: (message: ReminderEmail) => Promise<void> };
export type EmailDelivery = { provider: ReminderEmailProvider; origin: string };

const eligible = `WITH candidates AS (
  SELECT e.restaurant_id, m.user_id, 'planning:' || e.id || ':' || e.revision AS key,
    CASE WHEN e.kind = 'event' THEN 'events' ELSE 'reminders' END AS category
  FROM planning_entries e
  JOIN memberships m ON m.restaurant_id = e.restaurant_id AND m.status = 'active'
    AND (e.visibility = 'team' OR (e.visibility = 'assigned' AND e.assignee_id = m.user_id)
      OR (e.visibility = 'personal' AND e.owner_id = m.user_id))
  WHERE e.restaurant_id = $1 AND e.status = 'open' AND e.payload->>'notifyMinutes' IS NOT NULL
    AND COALESCE(e.snoozed_until, e.due_at - make_interval(mins => (e.payload->>'notifyMinutes')::integer))
        BETWEEN now() - interval '24 hours' AND now()
  UNION ALL
  SELECT n.restaurant_id, n.recipient_user_id, n.dedupe_key, 'automatic'
  FROM notifications n
  JOIN memberships m ON m.restaurant_id = n.restaurant_id AND m.user_id = n.recipient_user_id AND m.status = 'active'
  WHERE n.restaurant_id = $1 AND n.created_at > now() - interval '24 hours'
    AND CASE
      WHEN n.kind IN ('post_due','post_overdue') THEN m.role <> 'viewer' AND EXISTS (
        SELECT 1 FROM approval_requests a JOIN content_items i ON i.id = a.item_id AND i.restaurant_id = n.restaurant_id
        WHERE n.dedupe_key = n.kind || ':' || a.id AND a.status = 'approved' AND i.archived_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM post_records r WHERE r.approval_id = a.id))
      WHEN n.kind = 'post_not_submitted' THEN m.role <> 'viewer' AND EXISTS (
        SELECT 1 FROM content_versions v JOIN content_items i ON i.id = v.item_id AND i.restaurant_id = n.restaurant_id
        WHERE n.dedupe_key = n.kind || ':' || v.id AND i.archived_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM content_versions newer WHERE newer.item_id = i.id AND newer.version > v.version)
          AND NOT EXISTS (SELECT 1 FROM approval_requests a WHERE a.content_version_id = v.id AND a.status IN ('pending','approved')))
      WHEN n.kind = 'approval_waiting' THEN m.role IN ('admin','approver') AND EXISTS (
        SELECT 1 FROM approval_requests a JOIN content_items i ON i.id = a.item_id AND i.restaurant_id = n.restaurant_id
        WHERE n.dedupe_key = n.kind || ':' || a.id AND a.status = 'pending' AND i.archived_at IS NULL)
      WHEN n.kind IN ('fact_expiring','fact_expired') THEN m.role = 'admin' AND EXISTS (
        SELECT 1 FROM knowledge_versions v JOIN knowledge_items i ON i.id = v.item_id AND i.restaurant_id = n.restaurant_id
        WHERE n.dedupe_key = n.kind || ':' || v.id AND v.status = 'approved' AND i.retired_at IS NULL)
      ELSE false END
)
SELECT c.user_id, c.key, u.email
  FROM candidates c
  JOIN planning_notification_preferences p ON p.restaurant_id = c.restaurant_id AND p.user_id = c.user_id
  JOIN auth.users u ON u.id = c.user_id
  JOIN profiles f ON f.user_id = u.id AND lower(f.email) = lower(u.email)
 WHERE p.settings->>'email' = 'true' AND p.settings->>c.category = 'true'
   AND u.email_confirmed_at IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM planning_email_receipts d
     WHERE d.restaurant_id = c.restaurant_id AND d.user_id = c.user_id AND d.dedupe_key = c.key)
   AND (SELECT count(*) FROM planning_email_receipts d
     WHERE d.restaurant_id = c.restaurant_id AND d.user_id = c.user_id AND d.sent_at > now() - interval '24 hours') < 20`;

type Recipient = { user_id: string; key: string; email: string };

export async function queueReminderEmail(db: Db, restaurantId: string) {
  const rows = await db.query<Recipient>(`${eligible} ORDER BY c.user_id, c.key LIMIT 1000`, [restaurantId]);
  for (const row of rows) {
    await enqueueJob(db, { restaurantId, type: 'reminders.email', idempotencyKey: `reminders.email:${row.user_id}:${row.key}`,
      payload: { userId: row.user_id, key: row.key }, maxAttempts: 4 });
  }
}

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function sendReminderEmail(db: Db, job: Job, delivery: EmailDelivery) {
  const { userId, key } = job.payload;
  if (typeof userId !== 'string' || !uuid.test(userId) || typeof key !== 'string' || !key || key.length > 200) {
    throw new Error('Invalid reminder email job.');
  }
  await db.transaction(async (tx) => {
    if (key.startsWith('planning:')) {
      const entryId = key.split(':')[1];
      if (!entryId || !uuid.test(entryId)) return;
      await tx.query('SELECT id FROM planning_entries WHERE restaurant_id = $1 AND id = $2 FOR SHARE', [job.restaurant_id, entryId]);
    }
    const [member] = await tx.query(`SELECT 1 FROM memberships WHERE restaurant_id = $1 AND user_id = $2 AND status = 'active' FOR UPDATE`,
      [job.restaurant_id, userId]);
    if (!member) return;
    await tx.query('SELECT user_id FROM planning_notification_preferences WHERE restaurant_id = $1 AND user_id = $2 FOR SHARE',
      [job.restaurant_id, userId]);
    const [recipient] = await tx.query<Recipient>(`${eligible} AND c.user_id = $2 AND c.key = $3`,
      [job.restaurant_id, userId, key]);
    if (!recipient) return;
    const idempotencyKey = createHash('sha256').update(JSON.stringify([job.restaurant_id, userId, key])).digest('hex');
    try {
      await delivery.provider.send({ to: recipient.email, subject: 'A Pocket Marketing Studio reminder is ready',
        text: `Open The Pocket Marketing Studio and sign in to review your plans: ${new URL('/reminders', delivery.origin).href}`,
        idempotencyKey });
    } catch {
      throw new Error('The reminder email provider could not confirm delivery.');
    }
    await tx.query(`INSERT INTO planning_email_receipts (restaurant_id, user_id, dedupe_key) VALUES ($1,$2,$3)`,
      [job.restaurant_id, recipient.user_id, recipient.key]);
  });
}

export function configureReminderEmail(env: NodeJS.ProcessEnv): EmailDelivery | undefined {
  const mode = env.REMINDER_EMAIL_MODE ?? 'disabled';
  if (mode === 'disabled') return;
  const origin = new URL(env.REMINDER_APP_ORIGIN ?? (mode === 'mock' ? 'http://localhost:5173' : ''));
  if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
    throw new Error('REMINDER_APP_ORIGIN must be an application origin.');
  }
  if (mode === 'mock') {
    if (env.NODE_ENV !== 'development' && env.NODE_ENV !== 'test') throw new Error('Mock email requires development or test mode.');
    return { origin: origin.origin, provider: { async send() {} } };
  }
  if (mode !== 'resend' || origin.protocol !== 'https:' || !env.RESEND_API_KEY || !env.REMINDER_EMAIL_FROM) {
    throw new Error('Email requires a supported provider, HTTPS app origin, sending identity and server credential.');
  }
  const key = env.RESEND_API_KEY;
  const from = env.REMINDER_EMAIL_FROM;
  return { origin: origin.origin, provider: {
    async send({ to, subject, text, idempotencyKey }) {
      const result = await fetch('https://api.resend.com/emails', { method: 'POST', signal: AbortSignal.timeout(8000),
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({ from, to, subject, text }) });
      if (!result.ok) throw new Error('The reminder email provider rejected delivery.');
    },
  } };
}
