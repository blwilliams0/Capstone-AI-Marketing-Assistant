import { expect, it } from 'vitest';
import request from 'supertest';
import { createHarness } from '../testing/harness.js';
import { createMockAiProvider } from './provider.js';
import { LIVE_RESERVATION_USD, PRICED_MODEL } from './usage.js';
import { createClaudeAiProvider, type ClaudeClient } from './claude.js';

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
      expect(inFlight.body).toMatchObject({ budgetUsd: 1.65, heldUsd: LIVE_RESERVATION_USD,
        unsettled: [{ id: expect.any(String), task: 'answer', heldUsd: LIVE_RESERVATION_USD, startedAt: expect.any(String), finishedAt: null, failureReason: null }],
      });
      await ask(contributor.token).expect(503);
      expect(calls).toBe(1);
    } finally { release(); }
    expect((await first).status).toBe(200);
    const saved = await report().expect(200);
    expect(saved.body).toMatchObject({ monthToDateUsd: 0.001454, heldUsd: 0 });
    await ask(admin.token).expect(502);
    const timedOut = await report().expect(200);
    expect(timedOut.body).toMatchObject({ monthToDateUsd: 0.001454, heldUsd: LIVE_RESERVATION_USD, uncertainReservations: 1,
      unsettled: [{ finishedAt: expect.any(String), failureReason: 'provider_error' }],
    });
    expect(timedOut.body.groups).toEqual(expect.arrayContaining([
      expect.objectContaining({ provider: 'anthropic', outcome: 'error', cost: null, unknown: 1 }),
      expect.objectContaining({ feature: 'answer', model: PRICED_MODEL, input: 100, output: 50, cacheRead: 20, cacheWrite: 10 }),
    ]));
    await ask(contributor.token).expect(503);
    await api.get('/api/performance?from=2026-11-01&through=2026-11-30').auth(contributor.token, { type: 'bearer' }).expect(200);
    expect(await h.db.query("SELECT 1 FROM audit_events WHERE action='ai.budget_changed'")).toHaveLength(1);
  } finally { release(); await h.db.close(); }
});

it('preserves prior evaluation holds and reserves a bounded request before dispatch using the new configurable ceilings', async () => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  let started!: () => void;
  const active = new Promise<void>((resolve) => { started = resolve; });
  let calls = 0;
  const client = { beta: { messages: { async create(params: { max_tokens: number; fallbacks?: string }) {
    calls++;
    started();
    await held;
    expect(params.max_tokens).toBe(1800);
    expect(params.fallbacks).toBeUndefined();
    return { model: PRICED_MODEL, stop_reason: 'end_turn', content: [{ type: 'text', text: 'A fictional reply.' }],
      usage: { input_tokens: 100, output_tokens: 50 } };
  } } } } as unknown as ClaudeClient;
  const h = await createHarness({ aiBudgetUsd: 10, evaluationMaxCalls: 100, ai: createClaudeAiProvider(client, true) });
  try {
    const admin = await h.addUser('admin');
    const contributor = await h.addUser('contributor');
    const api = request(h.app);
    const post = (token: string, path: string, body: object) => api.post('/api' + path).auth(token, { type: 'bearer' }).send(body);
    const report = () => api.get('/api/ai/usage').auth(admin.token, { type: 'bearer' }).expect(200);
    const edge = `date_trunc('month', now() AT TIME ZONE 'America/Los_Angeles') AT TIME ZONE 'America/Los_Angeles'`;
    const legacy = await h.db.query(`INSERT INTO ai_spend_reservations (restaurant_id,task,reserved_usd,started_at,finished_at)
      SELECT restaurant_id,'answer',1.64,(${edge}) + offset_at, now() FROM memberships
      CROSS JOIN (VALUES (interval '-1 day'), (interval '0')) times(offset_at) WHERE user_id=$1
      RETURNING id, reserved_usd, actual_usd, started_at, finished_at`, [admin.userId]);
    await h.db.query(`INSERT INTO evaluation_provider_calls (restaurant_id)
      SELECT restaurant_id FROM memberships CROSS JOIN generate_series(1,50) WHERE user_id=$1`, [admin.userId]);
    await h.db.query(`INSERT INTO ai_usage_events (restaurant_id,user_id,task,provider,model,cost_usd,outcome)
      SELECT restaurant_id,user_id,'answer','anthropic',$2,0.2465,'ok' FROM memberships WHERE user_id=$1`, [admin.userId, PRICED_MODEL]);
    const initial = (await report()).body;
    expect(initial).toMatchObject({ budgetUsd: 10, ceilingUsd: 10, monthToDateUsd: 0.2465, heldUsd: 3.28,
      uncertainReservations: 2, evaluation: { recordedCalls: 50, maxCalls: 100 }, requestSpecificReservations: true });
    expect(initial.remainingUsd).toBeCloseTo(6.4735, 6);
    const first = post(admin.token, '/assistant/ask', { question: 'Hi' }).then((result) => result);
    try {
      await Promise.race([active, first.then((res) => { throw new Error(`Dispatch ended early: ${res.status}`); })]);
      const [pending] = await h.db.query<{ usd: number; input: number; output: number }>(`SELECT reserved_usd::float8 AS usd,
        input_token_bound AS input, output_token_limit AS output FROM ai_spend_reservations WHERE finished_at IS NULL`);
      expect(pending!.input).toBeGreaterThan(4096);
      expect(pending!.output).toBe(1800);
      expect(pending!.usd).toBeCloseTo((pending!.input * 5 + pending!.output * 20) / 1_000_000, 6);
      expect(pending!.usd).toBeLessThan(LIVE_RESERVATION_USD);
      const availableWithFirst = Math.ceil((0.2465 + 3.28 + pending!.usd) * 100) / 100;
      await post(admin.token, '/ai/budget', { budgetUsd: availableWithFirst }).expect(200);
      const blocked = await post(contributor.token, '/assistant/ask', { question: 'Hi' }).expect(503);
      expect(blocked.body).toMatchObject({ reason: 'budget', error: expect.stringMatching(/app.*allowance.*held reservations/) });
      expect(calls).toBe(1);
    } finally { release(); }
    expect((await first).status).toBe(200);
    const saved = (await report()).body;
    expect(saved).toMatchObject({ heldUsd: 3.28, uncertainReservations: 2, evaluation: { recordedCalls: 51, maxCalls: 100 } });
    expect(saved.monthToDateUsd).toBeCloseTo(0.2479, 6);
    const prior = await h.db.query(`SELECT id, reserved_usd, actual_usd, started_at, finished_at
      FROM ai_spend_reservations WHERE input_token_bound IS NULL ORDER BY id`);
    expect(prior).toEqual(expect.arrayContaining(legacy));
    expect(prior).toHaveLength(2);
    await post(admin.token, '/ai/budget', { budgetUsd: 10 }).expect(200);
    await h.db.query(`INSERT INTO evaluation_provider_calls (restaurant_id)
      SELECT restaurant_id FROM memberships CROSS JOIN generate_series(1,49) WHERE user_id=$1`, [admin.userId]);
    expect((await post(contributor.token, '/assistant/ask', { question: 'Hi again' }).expect(503)).body.reason).toBe('evaluation_limit');
    expect((await report()).body.evaluation).toEqual({ recordedCalls: 100, maxCalls: 100 });
    expect(calls).toBe(1);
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

it('reports independent hosted photo and feed readiness without exposing financial controls to employees', async () => {
  const mock = createMockAiProvider();
  const h = await createHarness({ ai: { ...mock, name: 'anthropic' }, aiBudgetUsd: 100, liveFeedReview: true });
  try {
    const admin = await h.addUser('admin');
    const contributor = await h.addUser('contributor');
    const api = request(h.app);
    const get = (path: string, token = contributor.token) => api.get('/api' + path).auth(token, { type: 'bearer' });
    const budget = (budgetUsd: number) => api.post('/api/ai/budget').auth(admin.token, { type: 'bearer' }).send({ budgetUsd });
    await get('/assistant/status').expect(200, {
      available: true, provider: 'anthropic', writingState: 'available', photoAdviceState: 'disabled',
    });
    await get('/visual/feed-review-status').expect(200, { available: true, state: 'available' });
    await get('/ai/usage').expect(403);
    const usage = await get('/ai/usage', admin.token).expect(200);
    expect(usage.body).toMatchObject({
      ceilingUsd: 100, timezone: 'America/Los_Angeles',
      readiness: { writing: 'available', photos: 'disabled', feed: 'available', externalReferences: 'disabled' },
    });
    expect(usage.body.evaluation).toBeUndefined();
    await budget(100.01).expect(400);
    await budget(0).expect(200);
    await get('/visual/feed-review-status').expect(200, { available: false, state: 'paused' });
    expect((await get('/assistant/status').expect(200)).body.writingState).toBe('paused');
    await get('/visual/assets').expect(200);
    await get('/visual/collections?kind=feed').expect(200);
  } finally { await h.db.close(); }

  const practice = await createHarness({ ai: mock });
  try {
    const user = await practice.addUser('contributor');
    const api = request(practice.app);
    await api.get('/api/visual/feed-review-status').auth(user.token, { type: 'bearer' }).expect(200, { available: true, state: 'simulated' });
    expect((await api.get('/api/assistant/status').auth(user.token, { type: 'bearer' }).expect(200)).body.photoAdviceState).toBe('simulated');
  } finally { await practice.db.close(); }
});
