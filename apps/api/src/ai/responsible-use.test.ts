import request from 'supertest';
import { expect, it } from 'vitest';
import { ROUTINE_DOCUMENT_POLICY } from '@the-pocket/shared';
import { createHarness } from '../testing/harness.js';
import { createMockAiProvider } from './provider.js';

it('scopes remembered confirmation to eligible private documents, and audits opt-in and revocation', async () => {
  const mock = createMockAiProvider();
  let dispatches = 0;
  const h = await createHarness({ ai: { ...mock, name: 'anthropic', async answer(input) {
    dispatches++;
    return mock.answer(input);
  } } });
  try {
    const owner = await h.addUser('contributor');
    const peer = await h.addUser('contributor');
    const separate = await h.addUser('contributor', { restaurantId: await h.addRestaurant('Fictional separate workspace') });
    const use = '/api/assistant/responsible-use';
    const auth = { type: 'bearer' } as const;
    const inspect = (token: string) => request(h.app).get(use).auth(token, auth);
    const set = (token: string, enabled: boolean) => request(h.app).post(use).auth(token, auth)
      .send({ enabled, policyVersion: ROUTINE_DOCUMENT_POLICY });
    const send = (token: string, body: object) => request(h.app).post('/api/assistant/ask').auth(token, auth)
      .send({ question: 'Summarize this internal planning note.', routineDocumentPolicy: ROUTINE_DOCUMENT_POLICY, ...body });
    const upload = (token: string, text: string) => request(h.app).post('/api/assistant/documents').auth(token, auth)
      .type('application/octet-stream').set('x-document-name', 'fictional-planning.txt').send(Buffer.from(text)).expect(201);

    const ordinary = await upload(owner.token, 'Review ideas for the fictional early spring campaign.');
    const restricted = await upload(owner.token, 'Fictional guest details, guest@example.test.');
    expect((await inspect(owner.token).expect(200)).body.enabled).toBe(false);
    await send(owner.token, { documentIds: [ordinary.body.id] }).expect(409);
    expect(dispatches).toBe(0);
    const saved = await set(owner.token, true).expect(200);
    expect(saved.body).toMatchObject({ enabled: true, policyVersion: ROUTINE_DOCUMENT_POLICY, confirmedAt: expect.any(String) });
    expect((await set(owner.token, true).expect(200)).body.confirmedAt).toEqual(saved.body.confirmedAt);
    for (const caller of [peer, separate]) {
      expect((await inspect(caller.token).expect(200)).body.enabled).toBe(false);
      await set(caller.token, true).expect(200);
      await send(caller.token, { documentIds: [ordinary.body.id] }).expect(409);
    }
    await send(owner.token, { documentIds: [ordinary.body.id], mode: 'strategy' }).expect(400);
    await send(owner.token, { documentIds: [ordinary.body.id], photoIds: ['00000000-0000-4000-8000-000000000001'] }).expect(400);
    await send(owner.token, { documentIds: [restricted.body.id] }).expect(422);
    expect(dispatches).toBe(0);
    await send(owner.token, { documentIds: [ordinary.body.id] }).expect(200);
    expect(dispatches).toBe(1);
    await set(owner.token, false).expect(200);
    const third = await upload(owner.token, 'This note is available only to its owner.');
    await send(owner.token, { documentIds: [third.body.id] }).expect(409);
    expect(dispatches).toBe(1);
    expect(await h.db.query('SELECT action FROM audit_events WHERE actor_user_id=$1 AND action LIKE $2 ORDER BY action',
      [owner.userId, 'advisor.routine_consent_%'])).toEqual([{ action: 'advisor.routine_consent_enabled' }, { action: 'advisor.routine_consent_revoked' }]);
  } finally { await h.db.close(); }
});

it('pages all owned conversations, including tied timestamps, without accepting a peer cursor', async () => {
  const h = await createHarness();
  try {
    const owner = await h.addUser('contributor');
    const peer = await h.addUser('contributor');
    const seed = (userId: string, count: number) => h.db.query(`
      INSERT INTO conversations (restaurant_id,user_id,title,created_at)
      SELECT $1,$2,'Fictional title','2026-11-30 00:18:00Z' FROM generate_series(1,$3::int)`, [h.restaurantId, userId, count]);
    await seed(owner.userId, 55);
    await seed(peer.userId, 1);
    const list = (token: string, before?: string) => request(h.app).get('/api/assistant/conversations')
      .query(before ? { before } : {}).auth(token, { type: 'bearer' }).expect(200);
    const first = (await list(owner.token)).body;
    const second = (await list(owner.token, first.next)).body;
    expect(first.conversations).toHaveLength(50);
    expect(second.conversations).toHaveLength(5);
    expect(second.next).toBeUndefined();
    expect(new Set([...first.conversations, ...second.conversations].map(({ id }) => id)).size).toBe(55);
    const other = (await list(peer.token)).body.conversations[0].id;
    expect((await list(owner.token, other)).body.conversations).toEqual([]);
    const detail = await request(h.app).get('/api/assistant/conversations/' + first.conversations[0].id)
      .auth(owner.token, { type: 'bearer' }).expect(200);
    expect(detail.body.conversation.created_at).toBe(first.conversations[0].created_at);
  } finally { await h.db.close(); }
});
