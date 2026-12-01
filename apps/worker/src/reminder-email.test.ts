import { afterAll, beforeAll, expect, it } from 'vitest';
import { type Db } from '@the-pocket/db';
import { createTestDb } from '@the-pocket/db/testing';
import { queueReminderEmail, type ReminderEmail } from './reminder-email.js';
import { buildHandlers, runOnce } from './worker.js';

const user = '11111111-1111-4111-8111-111111111111';
const unverified = '22222222-2222-4222-8222-222222222222';
let db: Db;
let tenant: string;
const seed = async (visibility = 'personal') => (await db.query<{ id: string }>(`INSERT INTO planning_entries
  (restaurant_id, owner_id, kind, visibility, payload, local_day, end_day, due_at, repeat_anchor)
  VALUES ($1,$2,'reminder',$3,'{"notifyMinutes":0,"title":"Private strategy","notes":"Sensitive facts"}',
    current_date, current_date, now() - interval '1 minute', 1) RETURNING id`, [tenant, user, visibility]))[0]!.id;

beforeAll(async () => {
  db = await createTestDb();
  const [restaurant] = await db.query<{ id: string }>("INSERT INTO restaurants (name) VALUES ('Fictional') RETURNING id");
  tenant = restaurant!.id;
  await db.exec('ALTER TABLE auth.users ADD COLUMN email_confirmed_at timestamptz');
  for (const id of [user, unverified]) {
    const email = `${id.slice(0, 4)}@mail.invalid`;
    await db.query('INSERT INTO auth.users (id,email,email_confirmed_at) VALUES ($1,$2,$3)', [id, email, id === user ? new Date().toISOString() : null]);
    await db.query("INSERT INTO profiles (user_id,email,name) VALUES ($1,$2,'Fictional')", [id, email]);
    await db.query("INSERT INTO memberships (restaurant_id,user_id,role) VALUES ($1,$2,'contributor')", [tenant, id]);
    await db.query(`INSERT INTO planning_notification_preferences VALUES ($1,$2,'{"email":true,"reminders":true}')`, [tenant, id]);
  }
});

afterAll(async () => { await db?.close(); });

it('queues verified recipients and persists idempotency across simulated worker restarts and retries', async () => {
  await seed('team');
  await queueReminderEmail(db, tenant);
  await queueReminderEmail(db, tenant);
  expect(await db.query("SELECT id FROM jobs WHERE type = 'reminders.email'")).toHaveLength(1);
  const calls: ReminderEmail[] = [];
  const provider = { send: async (mail: ReminderEmail) => {
    calls.push(mail);
    if (calls.length === 1) throw new Error('private provider payload');
  } };
  expect(await runOnce(db, 'before-restart', buildHandlers(db, { provider, origin: 'https://studio.example.invalid' }), { backoffSeconds: 0 })).toBe('retry');
  expect(await runOnce(db, 'after-restart', buildHandlers(db, { provider, origin: 'https://studio.example.invalid' }))).toBe('succeeded');
  expect(calls).toHaveLength(2);
  expect(calls[0]).toEqual(calls[1]);
  expect(calls[0]).toMatchObject({ to: '1111@mail.invalid', text: expect.stringContaining('https://studio.example.invalid/reminders') });
  expect(JSON.stringify(calls)).not.toMatch(/Private strategy|Sensitive facts/);
  expect(JSON.stringify(await db.query('SELECT detail FROM job_events'))).not.toContain('private provider payload');
  await queueReminderEmail(db, tenant);
  expect(await runOnce(db, 'after-restart', buildHandlers(db, { provider, origin: 'https://studio.example.invalid' }))).toBe('idle');
  expect(await db.query('SELECT * FROM planning_email_receipts')).toHaveLength(1);
});

it('rechecks cancellation, rescheduling, tenant, preferences and membership at delivery time', async () => {
  const cancelled = await seed();
  const rescheduled = await seed();
  const optedOut = await seed();
  await queueReminderEmail(db, tenant);
  await db.query("UPDATE planning_entries SET status = 'cancelled' WHERE id = $1", [cancelled]);
  await db.query("UPDATE planning_entries SET revision = 2, due_at = now() + interval '3 days' WHERE id = $1", [rescheduled]);
  await db.query(`UPDATE planning_notification_preferences SET settings = '{"email":false,"reminders":true}' WHERE user_id = $1`, [user]);
  const calls: ReminderEmail[] = [];
  const handlers = buildHandlers(db, { origin: 'https://studio.example.invalid', provider: { send: async (mail) => { calls.push(mail); } } });
  for (let count = 0; count < 3; count++) expect(await runOnce(db, 'skip', handlers)).toBe('succeeded');
  await db.query(`UPDATE planning_notification_preferences SET settings = '{"email":true,"reminders":true}' WHERE user_id = $1`, [user]);
  await db.query("UPDATE planning_entries SET status = 'cancelled' WHERE id = $1", [optedOut]);
  await seed();
  const [other] = await db.query<{ id: string }>("INSERT INTO restaurants (name) VALUES ('Other') RETURNING id");
  await queueReminderEmail(db, other!.id);
  expect(await runOnce(db, 'tenant', handlers)).toBe('idle');
  await queueReminderEmail(db, tenant);
  await db.query("UPDATE memberships SET status='revoked', revoked_at=now(), revoked_by=$1 WHERE user_id=$1", [user]);
  expect(await runOnce(db, 'revoked', handlers)).toBe('succeeded');
  expect(calls).toEqual([]);
});
