import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { deliverPlanningInApp } from '@the-pocket/db';
import { nextPlanningDay, pacificDay, pacificInstant } from '@the-pocket/shared';
import { createHarness, type Harness } from './testing/harness.js';

type User = Awaited<ReturnType<Harness['addUser']>>;
let h: Harness;
let admin: User, staff: User, viewer: User, outsider: User;
const get = (user: User, path: string) => request(h.app).get(`/api${path}`).set('Authorization', `Bearer ${user.token}`);
const post = (user: User, path: string, body: object) =>
  request(h.app).post(`/api${path}`).set('Authorization', `Bearer ${user.token}`).send(body);
const calendar = (user: User, day: string) => get(user, `/calendar?from=${day}&to=${day}`);
const event = { kind: 'event', title: 'Fictional photography', day: '2027-03-13', endDay: '2027-03-15', time: null };
const reminder = { kind: 'reminder', title: 'Fictional shoot reminder', day: '2027-01-31', time: '10:00' };

beforeAll(async () => {
  h = await createHarness();
  admin = await h.addUser('admin');
  staff = await h.addUser('contributor');
  viewer = await h.addUser('viewer');
  outsider = await h.addUser('admin', { restaurantId: await h.addRestaurant('Other workspace') });
});

describe('Pacific planning', () => {
  it('resolves Pacific dates across UTC midnight and both daylight-saving transitions', () => {
    expect(pacificDay(new Date('2027-01-02T07:59:59Z'))).toBe('2027-01-01');
    expect(pacificInstant('2027-03-14', '02:15')).toBeUndefined();
    expect(pacificInstant('2027-03-14', '03:15')?.toISOString()).toBe('2027-03-14T10:15:00.000Z');
    expect(pacificInstant('2027-11-07', '01:15')?.toISOString()).toBe('2027-11-07T09:15:00.000Z');
    expect(nextPlanningDay('2027-02-28', 'monthly', 31)).toBe('2027-03-31');
  });

  it('creates a private all-day event that spans three dates and supports audited editing and cancellation', async () => {
    const created = await post(staff, '/planning', event);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(created.headers['cache-control']).toBe('private, no-store');
    const { id } = created.body;
    expect((await calendar(staff, '2027-03-15')).body.entries).toEqual(expect.arrayContaining([expect.objectContaining({ id, time: null })]));
    expect((await calendar(staff, '2027-03-16')).body.entries).not.toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
    expect((await get(admin, `/planning/${id}`)).status).toBe(404);
    expect((await get(outsider, `/planning/${id}`)).status).toBe(404);
    expect((await post(staff, `/planning?id=${id}&revision=1`, { ...event, title: 'Fictional photography revised' })).status).toBe(200);
    expect((await post(staff, `/planning/${id}/action`, { action: 'cancel', revision: 1 })).status).toBe(409);
    expect((await post(staff, `/planning/${id}/action`, { action: 'cancel', revision: 2 })).status).toBe(200);
    expect((await calendar(staff, event.day)).body.entries).not.toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
  });

  it('rejects invalid day/time and lets only management assign events', async () => {
    expect((await post(viewer, '/planning', event)).status).toBe(403);
    expect((await post(staff, '/planning', { ...event, visibility: 'team' })).status).toBe(403);
    expect((await post(admin, '/planning', { ...event, day: '2027-03-14', time: '02:30' })).status).toBe(400);
    expect((await post(admin, '/planning', { ...event, day: '2027-02-30' })).status).toBe(400);
    expect((await post(admin, '/planning', { ...event, visibility: 'assigned', assigneeId: outsider.userId })).status).toBe(400);
    const assigned = await post(admin, '/planning', { ...event, visibility: 'assigned', assigneeId: staff.userId });
    expect(assigned.status).toBe(201);
    expect((await get(viewer, `/planning/${assigned.body.id}`)).status).toBe(404);
    expect((await get(staff, `/planning/${assigned.body.id}`)).body.editable).toBe(false);
  });

  it('snoozes and completes a standalone recurring reminder, advancing once and preserving month-end anchor', async () => {
    const created = await post(viewer, '/planning', { ...reminder, recurrence: 'monthly', repeatUntil: '2027-03-31' });
    expect(created.status).toBe(201);
    const path = `/planning/${created.body.id}`;
    expect((await post(staff, `${path}/action`, { action: 'complete', revision: 1 })).status).toBe(404);
    expect((await post(viewer, `${path}/action`, { action: 'snooze', revision: 1 })).status).toBe(200);
    expect((await get(viewer, path)).body.snoozedUntil).toEqual(expect.any(String));
    expect((await post(viewer, `${path}/action`, { action: 'complete', revision: 2 })).status).toBe(200);
    expect((await post(viewer, `${path}/action`, { action: 'complete', revision: 2 })).status).toBe(409);
    const [feb] = (await calendar(viewer, '2027-02-28')).body.entries;
    expect(feb).toMatchObject({ day: '2027-02-28', title: reminder.title, postId: null, eventId: null });
    expect((await post(viewer, `/planning/${feb.id}/action`, { action: 'complete', revision: 1 })).status).toBe(200);
    expect((await calendar(viewer, '2027-03-31')).body.entries[0]).toMatchObject({ day: '2027-03-31', status: 'open' });
  });

  it('omits a private related event for the assignee and retires links when the event is cancelled', async () => {
    const { body: related } = await post(admin, '/planning', event);
    const { body: item } = await post(admin, '/planning', { ...reminder, visibility: 'assigned', assigneeId: staff.userId, eventId: related.id });
    expect((await get(admin, `/planning/${item.id}`)).body.eventId).toBe(related.id);
    expect((await get(staff, `/planning/${item.id}`)).body.eventId).toBeNull();
    await post(admin, `/planning/${related.id}/action`, { action: 'cancel', revision: 1 });
    expect((await get(admin, `/planning/${item.id}`)).body.eventId).toBeNull();
  });

  it('links existing content, rejects cross-tenant IDs and removes an archived link', async () => {
    const postId = '00000000-0000-0000-0000-00000000f331';
    await h.db.query(`INSERT INTO content_items (id, restaurant_id, title, created_by)
      VALUES ($1,$2,'Fictional linked draft',$3)`, [postId, h.restaurantId, staff.userId]);
    await h.db.query(`INSERT INTO content_versions (item_id, restaurant_id, version, channel, audience, caption, origin, created_by)
      VALUES ($1,$2,1,'instagram','both','Fictional caption','human',$3)`, [postId, h.restaurantId, staff.userId]);
    expect((await get(staff, `/posts/${postId}`)).status).toBe(200);
    expect((await post(outsider, '/planning', { ...reminder, postId })).status).toBe(400);
    const linked = await post(staff, '/planning', { ...reminder, postId });
    expect(linked.status).toBe(201);
    const path = `/planning/${linked.body.id}`;
    expect((await get(staff, path)).body.postId).toBe(postId);
    expect((await post(staff, `/posts/${postId}/archive`, {})).status).toBe(200);
    expect((await get(staff, path)).body.postId).toBeNull();
  });

  it('deduplicates due in-app reminders and hides notifications after preferences change or cancellation', async () => {
    const today = pacificDay(new Date());
    const created = await post(viewer, '/planning', { ...reminder, day: today, time: null, notifyMinutes: 60 });
    expect(created.status).toBe(201);
    const clock = pacificInstant(today, '10:00')!;
    await deliverPlanningInApp(h.db, h.restaurantId, clock);
    await deliverPlanningInApp(h.db, h.restaurantId, clock);
    const filter = async () => (await get(viewer, '/notifications')).body.notifications.filter((item: { kind: string }) => item.kind === 'manual_reminder');
    expect(await filter()).toHaveLength(1);
    const { body: prefs } = await get(viewer, '/notification-preferences');
    await post(viewer, '/notification-preferences', { ...prefs, reminders: false });
    expect(await filter()).toHaveLength(0);
    await post(viewer, '/notification-preferences', prefs);
    await post(viewer, `/planning/${created.body.id}/action`, { action: 'cancel', revision: 1 });
    expect(await filter()).toHaveLength(0);
  });
});
