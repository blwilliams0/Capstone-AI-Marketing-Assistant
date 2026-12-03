import request from 'supertest';
import { createMockAiProvider, type AnswerRequest } from '../ai/provider.js';
import { recentPacificWindow } from './context.js';
import { csvCell } from './exports.js';
import { expect, it } from 'vitest';
import { createHarness } from '../testing/harness.js';

it('selects 30 Pacific calendar dates near midnight on either side of a DST change', () => {
  expect(recentPacificWindow(new Date('2026-03-09T07:30:00Z'))).toEqual({ from: '2026-02-08', through: '2026-03-09' });
  expect(recentPacificWindow(new Date('2026-11-02T07:30:00Z'))).toEqual({ from: '2026-10-03', through: '2026-11-01' });
});

it('reports complete Pacific-day activity and preserves private revisioned zero and unknown measurements', async () => {
  const h = await createHarness();
  try {
    const admin = await h.addUser('admin');
    const contributor = await h.addUser('contributor');
    const viewer = await h.addUser('viewer');
    const outside = await h.addUser('admin', { restaurantId: await h.addRestaurant('Other test restaurant') });
    const api = request(h.app);
    const post = (token: string, path: string, body: object) => api.post('/api' + path).auth(token, { type: 'bearer' }).send(body);
    const get = (token: string, path: string) => api.get('/api' + path).auth(token, { type: 'bearer' });
    const report = '/performance?from=2026-03-08&through=2026-03-08';
    await h.db.query(`INSERT INTO content_items (restaurant_id,title,created_by,created_at)
      SELECT restaurant_id, 'Fictional item ' || n, user_id, '2026-03-08T08:00Z'
      FROM memberships CROSS JOIN generate_series(1,350) n WHERE user_id=$1`, [contributor.userId]);
    await h.db.query(`INSERT INTO content_items (restaurant_id,title,created_by,created_at)
      SELECT restaurant_id, seed.title, user_id, seed.at::timestamptz FROM memberships CROSS JOIN
      (VALUES ('DEMO historic','2026-03-08T10:00Z'),('Next Pacific day','2026-03-09T07:00Z')) seed(title,at) WHERE user_id=$1`, [contributor.userId]);
    expect((await get(admin.token, report).expect(200)).body.activity).toMatchObject({ created: 350, published: 0, averageDecisionHours: null });
    const input = { metric: 'event_inquiries', kind: 'actual', value: 0, from: '2026-03-08', through: '2026-03-08',
      collectedOn: '2026-03-09', source: 'event_summary', evidenceOwner: 'events', coverage: 'complete', channel: 'all', audience: 'all' };
    const saved = await post(contributor.token, '/performance/measurements', input).expect(201);
    const path = '/performance/measurements/' + saved.body.id;
    await post(contributor.token, '/performance/measurements', input).expect(409);
    await post(viewer.token, '/performance/measurements', input).expect(403);
    await post(contributor.token, '/performance/measurements', { ...input, metric: 'event_revenue' }).expect(403);
    await post(admin.token, '/performance/measurements', { ...input, metric: 'event_revenue', value: 400 }).expect(201);
    await post(outside.token, path + '/decision', { revision: 1, decision: 'verified' }).expect(404);
    expect((await get(viewer.token, report)).body.outcomes).toEqual([]);
    await post(admin.token, path + '/decision', { revision: 1, decision: 'verified' }).expect(200);
    expect((await get(viewer.token, report)).body.outcomes).toMatchObject([{ value: 0, verification: 'verified' }]);
    await post(contributor.token, path + '/correct', { revision: 1, value: null, collectedOn: '2026-03-09',
      source: 'event_summary', evidenceOwner: 'events', coverage: 'partial' }).expect(201);
    expect((await get(viewer.token, report)).body.outcomes).toEqual([]);
    const history = await get(admin.token, path).expect(200);
    expect(history.body.versions).toMatchObject([{ value: null, verification: 'pending' }, { value: 0, verification: 'verified' }]);
    await post(admin.token, path + '/decision', { revision: 2, decision: 'verified' }).expect(200);
    expect((await get(viewer.token, report)).body.outcomes).toMatchObject([{ value: null, coverage: 'partial' }]);
    expect((await get(outside.token, report)).body).toMatchObject({ activity: { created: 0 }, outcomes: [] });
  } finally { await h.db.close(); }
});

it('counts resubmission and revisions separately from distinct content and formal publications', async () => {
  const h = await createHarness();
  try {
    const writer = await h.addUser('contributor');
    const reviewer = await h.addUser('approver');
    const post = (token: string, path: string, body = {}) =>
      request(h.app).post('/api' + path).auth(token, { type: 'bearer' }).send(body);
    const created = await post(writer.token, '/posts', {
      channel: 'instagram', audience: 'locals', angle: 'Fictional event', caption: 'Fictional original', origin: 'human',
    }).expect(201);
    const path = '/posts/' + created.body.itemId;
    const first = await post(writer.token, path + '/submit').expect(201);
    await post(reviewer.token, '/approvals/' + first.body.approvalId + '/reject', { note: 'Revise the copy' }).expect(200);
    await post(writer.token, path + '/versions', { caption: 'Revised fictional copy' }).expect(201);
    const second = await post(writer.token, path + '/submit').expect(201);
    await post(reviewer.token, '/approvals/' + second.body.approvalId + '/approve').expect(200);
    await post(writer.token, '/approvals/' + second.body.approvalId + '/posted', { digest: second.body.digest }).expect(200);
    const from = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const through = new Date().toISOString().slice(0, 10);
    const out = await request(h.app).get('/api/performance').query({ from, through }).auth(writer.token, { type: 'bearer' }).expect(200);
    expect(out.body.activity).toMatchObject({ created: 1, revisions: 1, submitted: 1, requests: 2,
      rejected: 1, approved: 1, pending: 0, decidedRequests: 2, published: 1,
      distribution: [{ channel: 'instagram', audience: 'locals', count: 1 }] });
    expect(out.body.activity.averageDecisionHours).toBeGreaterThanOrEqual(0);
  } finally { await h.db.close(); }
});

it('exports approved text and safe general measurements and revokes corrected KPI context', async () => {
  const mock = createMockAiProvider();
  const calls: AnswerRequest[] = [];
  const priorities = '1. Track repeat reservations consistently.\n2. Review how inquiries are captured.\n3. Establish an event booking baseline.';
  const h = await createHarness({ ai: { ...mock, async answer(input) {
    calls.push(input);
    return { ...await mock.answer(input), text: priorities };
  } } });
  try {
    const admin = await h.addUser('admin');
    const contributor = await h.addUser('contributor');
    const api = request(h.app);
    const post = (token: string, path: string, body: object = {}) => api.post('/api' + path).auth(token, { type: 'bearer' }).send(body);
    const get = (token: string, path: string) => api.get('/api' + path).auth(token, { type: 'bearer' });
    const from = '2026-11-01', through = '2026-11-30';
    const window = { from, through };
    const proposed = await post(contributor.token, '/knowledge', { kind: 'fact', title: 'Approved fixture', body: 'Fictional approved fact.' }).expect(201);
    await post(admin.token, '/knowledge/versions/' + proposed.body.versionId + '/approve').expect(200);
    await post(contributor.token, '/knowledge', { kind: 'fact', title: 'Pending fixture', body: 'Fictional pending fact.' }).expect(201);
    expect((await get(admin.token, '/performance/export/brand').expect(200)).text).toContain('Fictional approved fact.');
    expect((await get(admin.token, '/performance/export/brand')).text).not.toContain('Fictional pending fact.');
    await get(contributor.token, '/performance/export/brand').expect(403);
    const evidence = { collectedOn: through, source: 'event_summary', evidenceOwner: 'events', coverage: 'partial', notes: 'Private operational notes' };
    const input = { kind: 'actual', ...window, channel: 'all', audience: 'all', ...evidence };
    const add = (metric: string, value: number | null, coverage = 'complete') =>
      post(admin.token, '/performance/measurements', { ...input, metric, value, coverage }).expect(201);
    const zero = await add('event_inquiries', 0);
    const unknown = await add('event_bookings', null, 'unknown');
    const first = await add('first_reservations', 80);
    const repeat = await add('repeat_reservations', 120);
    const financial = await add('event_revenue', 5319);
    await add('total_reservations', 84);
    for (const item of [zero, unknown, financial, first, repeat]) {
      await post(admin.token, '/performance/measurements/' + item.body.id + '/decision', { revision: 1, decision: 'verified' }).expect(200);
    }
    const report = await get(admin.token, '/performance/export/report').query(window).expect(200);
    expect(report.text).toContain('Qualified private-event inquiries (actual): 0');
    expect(report.text).toContain('Confirmed private-event bookings (actual): Unknown');
    expect(report.text).not.toMatch(/5319|84|Private operational notes/);
    const csv = await get(admin.token, '/performance/export/csv').query(window).expect(200);
    expect(csv.text).toContain('"event_inquiries","actual","0","measured"');
    expect(csv.text).toContain('"event_bookings","actual","","unknown"');
    expect(csvCell('  =2+3')).toBe('"\'  =2+3"');
    const ask = { mode: 'strategy', question: 'Summarize the verified results and give me three priorities, each with one next step.', performanceWindow: window };
    const answer = await post(contributor.token, '/assistant/ask', ask).expect(200);
    expect(answer.body.answer).toBe(priorities);
    expect(calls[0]!.question).toContain('"metric":"event_inquiries"');
    expect(calls[0]!.question).toContain('"value":null');
    expect(calls[0]!.question).toContain('"coverage":"unknown"');
    expect(calls[0]!.supportingContext).toContain('Repeat reservation share is not customer retention');
    expect(calls[0]!.effort).toBe('low');
    expect(calls[0]!.evaluationMaxTokens).toBe(3600);
    expect(calls[0]!.supportingContext).toContain('finish each requested artifact or recommendation');
    expect(calls[0]!.question).toContain('"value":80');
    expect(calls[0]!.question).toContain('"value":120');
    expect(answer.body.performanceEvidence).toEqual(expect.arrayContaining([
      expect.objectContaining({ metric: 'First-time reservations', verification: 'verified', unit: 'count', from, through }),
      expect.objectContaining({ metric: 'Confirmed private-event bookings', coverage: 'unknown', verification: 'verified' }),
    ]));
    expect(JSON.stringify(answer.body.performanceEvidence)).not.toContain('Private-event revenue');
    const historyUrl = '/assistant/conversations/' + answer.body.conversationId;
    const initial = (await get(contributor.token, historyUrl).expect(200)).body.messages;
    expect(initial.at(-1).performanceEvidence).toHaveLength(4);
    expect(initial.at(-1).content).toBe(priorities);
    expect(calls[0]!.question).not.toMatch(/5319|total_reservations|Private operational notes/);
    await post(admin.token, '/performance/measurements/' + zero.body.id + '/correct', { ...evidence, revision: 1, value: 9 }).expect(201);
    await post(contributor.token, '/assistant/ask', { ...ask, conversationId: answer.body.conversationId }).expect(200);
    const revised = (await get(contributor.token, historyUrl).expect(200)).body.messages;
    expect(revised[1].performanceEvidence).toBeUndefined();
    expect(calls[1]?.supportingContext).toMatch(/Earlier transcript replay is restricted.*performance evidence/);
    expect(calls[1]?.history).toEqual([]);
    expect(calls[1]?.question).not.toContain('"metric":"event_inquiries"');
  } finally { await h.db.close(); }
});
