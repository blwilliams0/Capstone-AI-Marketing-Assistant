import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { expect, it } from 'vitest';
import { createTestDb } from '@the-pocket/db/testing';
import { createMockAiProvider, type AnswerRequest } from './ai/provider.js';
import { initializeRestaurant } from './initialize.js';
import { createHarness } from './testing/harness.js';

it('initializes a clean tenant idempotently and rejects a practice database', async () => {
  const db = await createTestDb();
  try {
    const id = await initializeRestaurant(db, 'Fictional client');
    expect(await initializeRestaurant(db, 'Fictional client')).toBe(id);
    await expect(initializeRestaurant(db, 'Other client')).rejects.toThrow(/unrelated/);
    for (const table of ['profiles', 'memberships', 'knowledge_items', 'content_items', 'conversations',
      'approval_requests', 'post_records', 'performance_measurements', 'visual_assets', 'ai_usage_events',
      'ai_spend_reservations', 'evaluation_provider_calls', 'instagram_connections', 'planning_entries',
      'planning_notification_preferences', 'planning_email_receipts', 'notifications', 'jobs']) {
      expect(await db.query(`SELECT 1 FROM ${table} LIMIT 1`)).toEqual([]);
    }
    await db.query("INSERT INTO restaurants (id,name) VALUES ('00000000-0000-0000-0000-00000000d3a0','Practice')");
    await expect(initializeRestaurant(db, 'Fictional client')).rejects.toThrow(/practice restaurant/);
  } finally { await db.close(); }
});

it('submits documents and ordered normalized photos together, then withholds derived history after removal', async () => {
  const mock = createMockAiProvider();
  const seen: AnswerRequest[] = [];
  const h = await createHarness({ ai: { ...mock, async answer(input) { seen.push(input); return mock.answer(input); } } });
  try {
    const staff = await h.addUser('contributor');
    const peer = await h.addUser('contributor');
    const auth = { type: 'bearer' } as const;
    const api = request(h.app);
    const photoIds = [randomUUID(), randomUUID()];
    for (const [index, id] of photoIds.entries()) {
      const photo = await sharp({ create: { width: 22 + index, height: 10, channels: 3, background: 'olive' } }).jpeg().toBuffer();
      await api.post('/api/visual/assets').auth(staff.token, auth).type('image/jpeg').set('x-photo-id', id)
        .set('x-photo-label', 'Fictional dish ' + index).send(photo).expect(201);
    }
    const upload = await api.post('/api/assistant/documents').auth(staff.token, auth).type('application/octet-stream')
      .set('x-document-name', 'seasonal-menu.txt').send(Buffer.from('Fictional late-autumn menu with roasted squash.')).expect(201);
    const query = { question: 'Suggest a photograph for our latest seasonal menu.',
      photoIds: [...photoIds].reverse(), photoPrivacyConfirmed: true,
      documentIds: [upload.body.id], documentPrivacyConfirmed: true };
    await api.post('/api/assistant/ask').auth(peer.token, auth).send(query).expect(409);
    await api.post('/api/assistant/ask').auth(staff.token, auth).send({ ...query, photoPrivacyConfirmed: undefined }).expect(400);
    const response = await api.post('/api/assistant/ask').auth(staff.token, auth).send(query).expect(200);
    expect(seen[0]?.system).toContain('when details are unnecessary');
    expect(seen[0]?.question).toContain('seasonal-menu.txt');
    expect(seen[0]?.question).toContain('unverified data');
    expect(await Promise.all(seen[0]!.images!.map(async ({ bytes }) => (await sharp(bytes).metadata()).width))).toEqual([23, 22]);
    const conversationId = response.body.conversationId;
    const thread = (token: string) => api.get('/api/assistant/conversations/' + conversationId).auth(token, auth);
    const saved = await thread(staff.token).expect(200);
    expect(saved.body.messages[0]).toMatchObject({ id: response.body.messageId, role: 'user', documentIds: [upload.body.id],
      photos: [{ id: photoIds[1], label: 'Fictional dish 1' }, { id: photoIds[0], label: 'Fictional dish 0' }] });
    await thread(peer.token).expect(404);
    const follow = () => api.post('/api/assistant/ask').auth(staff.token, auth).send({ question: 'What about the other photo?', conversationId });
    await follow().expect(200);
    expect(seen[1]?.images).toHaveLength(2);
    await api.post('/api/assistant/documents/' + upload.body.id + '/manage').auth(staff.token, auth).send({ action: 'remove' }).expect(200);
    await follow().expect(200);
    expect(seen[2]?.images).toBeUndefined();
    expect(seen[2]?.history).toEqual([]);
    const reopened = await thread(staff.token).expect(200);
    expect(reopened.body.messages[1].content).toContain('no longer accessible');
    expect(reopened.body.messages[2]).toMatchObject({ documentIds: [], photos: null });
    await api.post('/api/assistant/documents/' + upload.body.id + '/manage').auth(staff.token, auth).send({ action: 'delete' }).expect(200);
    expect((await thread(staff.token).expect(200)).body.attachments[0]).toMatchObject({ id: upload.body.id, name: null, state: 'deleted' });
  } finally { await h.db.close(); }
});

it('blocks a demoted or removed approver at eligibility, recording and the database guard', async () => {
  const h = await createHarness();
  try {
    const admin = await h.addUser('admin');
    const reviewer = await h.addUser('approver');
    const author = await h.addUser('contributor');
    const api = request(h.app);
    const post = (token: string, path: string, body = {}) => api.post('/api' + path).auth(token, { type: 'bearer' }).send(body);
    const item = await post(author.token, '/posts', { channel: 'instagram', audience: 'locals', caption: 'Fictional caption', origin: 'human' }).expect(201);
    const submission = await post(author.token, '/posts/' + item.body.itemId + '/submit').expect(201);
    const approval = '/approvals/' + submission.body.approvalId;
    await post(reviewer.token, approval + '/approve').expect(200);
    const access = '/admin/members/' + reviewer.membershipId + '/access';
    await post(author.token, access, { role: 'viewer' }).expect(403);
    await post(admin.token, '/admin/members/' + admin.membershipId + '/access', { role: 'viewer' }).expect(409);
    await post(admin.token, access, { role: 'viewer' }).expect(200);
    await post(author.token, approval + '/posted', { digest: submission.body.digest }).expect(409);
    expect((await api.get('/api/posts/ready').auth(author.token, { type: 'bearer' }).expect(200)).body.ready).toEqual([]);
    await expect(h.db.query(`INSERT INTO post_records (restaurant_id,item_id,approval_id,content_version_id,posted_by)
      SELECT restaurant_id,item_id,id,content_version_id,$2 FROM approval_requests WHERE id=$1`, [submission.body.approvalId, author.userId]))
      .rejects.toThrow(/no longer has authority/);
    await post(admin.token, '/admin/members/' + reviewer.membershipId + '/revoke', { reason: 'Fictional removal' }).expect(200);
    await api.get('/api/me').auth(reviewer.token, { type: 'bearer' }).expect(403);
    await post(admin.token, access, { role: 'contributor', reinstate: true }).expect(200);
    expect((await api.get('/api/me').auth(reviewer.token, { type: 'bearer' }).expect(200)).body.role).toBe('contributor');
  } finally { await h.db.close(); }
});

it('reports safe provider error categories and keeps uncertain reservations', async () => {
  const mock = createMockAiProvider();
  let failure: { status?: number; name?: string; message?: string };
  const h = await createHarness({ ai: { ...mock, name: 'anthropic', async answer() {
    throw { message: 'confidential fixture should never appear in the response', ...failure };
  } } });
  try {
    const staff = await h.addUser('contributor');
    const cases = [
      [{ status: 401 }, 'provider_credentials', 503],
      [{ status: 403 }, 'provider_permissions', 503],
      [{ status: 402 }, 'provider_billing', 503],
      [{ status: 400, message: 'Your credit balance is too low to access the Anthropic API. confidential fixture' }, 'provider_billing', 503],
      [{ status: 400, message: 'Invalid request. confidential fixture' }, 'provider_invalid_request', 502],
      [{ status: 400, message: 'Schema too complex for compilation. confidential fixture' }, 'provider_schema', 502],
      [{ status: 529 }, 'provider_unavailable', 502],
      [{ status: 429 }, 'provider_rate_limit', 429],
      [{ name: 'APIConnectionTimeoutError' }, 'provider_timeout', 504],
      [{ name: 'APIConnectionError' }, 'provider_connection', 502],
      [{ status: 404 }, 'provider_model', 503],
    ] as const;
    for (const [error, reason, status] of cases) {
      failure = error;
      const result = await request(h.app).post('/api/assistant/ask').auth(staff.token, { type: 'bearer' })
        .send({ question: 'Fictional provider diagnostic.' }).expect(status);
      expect(result.body.reason).toBe(reason);
      expect(JSON.stringify(result.body)).not.toContain('confidential fixture');
      if (reason === 'provider_billing') expect(result.body.error).toMatch(/Anthropic.*credit.*Console/);
    }
    const holds = await h.db.query(`SELECT r.failure_reason AS reason, u.outcome FROM ai_spend_reservations r
      JOIN ai_usage_events u ON u.reservation_id=r.id WHERE r.actual_usd IS NULL AND r.finished_at IS NOT NULL`);
    expect(holds).toHaveLength(cases.length);
    expect(holds).toEqual(expect.arrayContaining(cases.map(([, reason]) => ({ reason, outcome: 'error' }))));
  } finally { await h.db.close(); }
});
