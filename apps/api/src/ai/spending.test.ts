import { expect, it } from 'vitest';
import request from 'supertest';
import { createHarness } from '../testing/harness.js';
import { createMockAiProvider } from './provider.js';
import { LIVE_RESERVATION_USD, PRICED_MODEL } from './usage.js';

it('reserves across concurrent users, reconciles known usage, and keeps uncertain charges reserved', async () => {
  const mock = createMockAiProvider();
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  let started!: () => void;
  const active = new Promise<void>((resolve) => { started = resolve; });
  const usage = { inputTokens: 100, outputTokens: 50, cacheReadTokens: 20, cacheWriteTokens: 10 };
  let calls = 0;
  const h = await createHarness({ aiBudgetUsd: 5, ai: { ...mock, name: 'anthropic', async answer(input) {
    calls++;
    if (calls === 1) { started(); await held; }
    if (calls === 2) throw new Error('Simulated timeout');
    return { ...await mock.answer(input), usage, model: PRICED_MODEL };
  } } });
  try {
    const admin = await h.addUser('admin');
    const contributor = await h.addUser('contributor');
    const api = request(h.app);
    const post = (token: string, path: string, body: object) => api.post('/api' + path).auth(token, { type: 'bearer' }).send(body);
    const report = () => api.get('/api/ai/usage').auth(admin.token, { type: 'bearer' });
    const ask = (token: string) => post(token, '/assistant/ask', { question: 'A fictional practice prompt.' });
    const budget = { budgetUsd: 1.65 };
    await post(contributor.token, '/ai/budget', budget).expect(403);
    await post(admin.token, '/ai/budget', { budgetUsd: 5.01 }).expect(400);
    await post(admin.token, '/ai/budget', budget).expect(200);
    const first = ask(admin.token).then((result) => result);
    await active;
    try {
      const inFlight = await report().expect(200);
      expect(inFlight.body).toMatchObject({ budgetUsd: 1.65, heldUsd: LIVE_RESERVATION_USD });
      await ask(contributor.token).expect(503);
      expect(calls).toBe(1);
    } finally { release(); }
    expect((await first).status).toBe(200);
    const saved = await report().expect(200);
    expect(saved.body).toMatchObject({ monthToDateUsd: 0.001454, heldUsd: 0 });
    await ask(admin.token).expect(502);
    const timedOut = await report().expect(200);
    expect(timedOut.body).toMatchObject({ monthToDateUsd: 0.001454, heldUsd: LIVE_RESERVATION_USD, uncertainReservations: 1 });
    expect(timedOut.body.groups).toEqual(expect.arrayContaining([
      expect.objectContaining({ provider: 'anthropic', outcome: 'error', cost: null, unknown: 1 }),
      expect.objectContaining({ feature: 'answer', model: PRICED_MODEL, input: 100, output: 50, cacheRead: 20, cacheWrite: 10 }),
    ]));
    await ask(contributor.token).expect(503);
    await api.get('/api/performance?from=2026-11-01&through=2026-11-30').auth(contributor.token, { type: 'bearer' }).expect(200);
    expect(await h.db.query("SELECT 1 FROM audit_events WHERE action='ai.budget_changed'")).toHaveLength(1);
  } finally { release(); await h.db.close(); }
});

it('separates mock consumption and uses the Pacific month boundary for persisted records', async () => {
  const h = await createHarness({ aiBudgetUsd: 5, ai: createMockAiProvider() });
  try {
    const admin = await h.addUser('admin');
    const api = request(h.app);
    const auth = { type: 'bearer' } as const;
    const report = () => api.get('/api/ai/usage').auth(admin.token, auth);
    const edge = `date_trunc('month', now() AT TIME ZONE 'America/Los_Angeles') AT TIME ZONE 'America/Los_Angeles'`;
    await h.db.query(`INSERT INTO ai_usage_events (restaurant_id,user_id,task,provider,model,cost_usd,outcome,created_at)
      SELECT restaurant_id,user_id,'answer','anthropic','claude-opus-5-5', amount, 'ok', (${edge}) + offset_at
      FROM memberships CROSS JOIN (VALUES (2,interval '-1 second'),(1,interval '0 second')) samples(amount,offset_at)
      WHERE user_id=$1`, [admin.userId]);
    await api.post('/api/assistant/ask').auth(admin.token, auth).send({ question: 'Practice AI usage example.' }).expect(200);
    const result = await report().expect(200);
    expect(result.body).toMatchObject({ monthToDateUsd: 1, requestsThisMonth: 2 });
    expect(result.body.groups).toEqual(expect.arrayContaining([
      expect.objectContaining({ provider: 'mock', pricingVersion: 'practice', cost: 0 }),
      expect.objectContaining({ provider: 'anthropic', pricingVersion: 'legacy-fixed', cost: 1 }),
    ]));
    expect(result.body.history.map((row: { knownUsd: number }) => row.knownUsd)).toEqual([1, 2]);
    await api.post('/api/ai/budget').auth(admin.token, auth).send({ budgetUsd: 0 }).expect(200);
    await api.post('/api/assistant/ask').auth(admin.token, auth).send({ question: 'This practice call should stop.' }).expect(503);
    expect((await report().expect(200)).body).toMatchObject({ budgetUsd: 0 });
    await api.get('/api/knowledge').auth(admin.token, auth).expect(200);
  } finally { await h.db.close(); }
});
