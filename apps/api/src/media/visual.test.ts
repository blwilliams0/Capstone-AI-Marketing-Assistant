import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { expect, it } from 'vitest';
import { createMockAiProvider, type AnswerRequest, type StructuredRequest } from '../ai/provider.js';
import { CLAUDE_MODEL, createClaudeAiProvider, type ClaudeClient } from '../ai/claude.js';
import { createHarness } from '../testing/harness.js';
import { creativeDimensions, visualRecipeSchema, visualReviewResultSchema } from '@the-pocket/shared';
import { sha256Hex } from './store.js';

it('saves a validated conversational review, reuses its authorized pixels, and charges each response only once', async () => {
  type Outbound = { max_tokens: number; output_config: { format?: object }; messages: { content: { type: string; title?: string }[] }[] };
  const calls: Outbound[] = [];
  let invalidSubject = false;
  const client = { beta: { messages: { async create(input: Outbound) {
    calls.push(input);
    const structured = Boolean(input.output_config.format);
    const text = structured ? JSON.stringify({
      recommendation: 'minor_edits', visualReason: 'Shadow helps frame the brighter center.',
      observation: 'The subject edge stays legible.', nextStep: 'Raise the deepest shadows slightly.',
      brandFit: 'The restrained framing fits the supplied rule.', approvedKnowledgeKeys: ['D1', 'D999'],
      placement: { placement: 'instagram_grid', suitability: 'possible', evidence: 'The subject reads at thumbnail size.' },
      ...(invalidSubject && { recommendedSubject: 2 }),
    }) : 'Start with a small shadow adjustment and compare the edge detail.';
    return { model: CLAUDE_MODEL, stop_reason: 'end_turn', content: [{ type: 'text', text }],
      usage: { input_tokens: 100, output_tokens: 90 } };
  } } } } as unknown as ClaudeClient;
  const h = await createHarness({ ai: createClaudeAiProvider(client, true), aiBudgetUsd: 10, evaluationMaxCalls: 100, livePhotoAdvice: true });
  try {
    const staff = await h.addUser('contributor');
    const admin = await h.addUser('admin');
    const api = request(h.app);
    const post = (path: string, body: object, token = staff.token) => api.post('/api' + path).auth(token, { type: 'bearer' }).send(body);
    const rule = await post('/knowledge', { kind: 'brand_rule', title: 'Fictional visual standard',
      body: 'Editorial photography uses restrained framing and keeps the subject legible.' }).expect(201);
    await post('/knowledge/versions/' + rule.body.versionId + '/approve', {}, admin.token).expect(200);
    await post('/knowledge/' + rule.body.itemId + '/brand-core', { inBrandCore: false }, admin.token).expect(200);
    await post('/knowledge', { kind: 'brand_rule', title: 'Unapproved photography rule', body: 'Editorial photography requires neon.' }).expect(201);
    const id = randomUUID();
    const bytes = await sharp({ create: { width: 24, height: 18, channels: 3, background: '#625240' } }).jpeg().toBuffer();
    await api.post('/api/visual/assets').auth(staff.token, { type: 'bearer' }).type('image/jpeg')
      .set('x-photo-id', id).set('x-photo-label', 'Fictional shadow study').send(bytes).expect(201);
    const body = { ids: [id], request: 'Would this work for us?', startConversation: true, privacyConfirmed: true };
    const reviewed = await post('/visual/review', body).expect(200);
    expect(reviewed.body.review).toMatchObject({ recommendations: ['Raise the deepest shadows slightly.'],
      approvedKnowledge: [{ versionId: rule.body.versionId }], creative: { grounding: 'approved_guidance' } });
    expect(reviewed.body.review.creative.dimensions).toBeUndefined();
    expect(calls[0]?.messages[0]?.content).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'document', title: expect.stringContaining('Fictional visual standard') })]));
    expect(JSON.stringify(calls[0])).not.toContain('Unapproved photography rule');
    const follow = { conversationId: reviewed.body.conversationId, question: 'What would you do about the shadows in that photograph?' };
    await post('/assistant/ask', follow, admin.token).expect(404);
    await post('/assistant/ask', follow).expect(200);
    expect(calls[1]?.messages.at(-1)?.content.filter(block => block.type === 'image')).toHaveLength(1);
    expect(JSON.stringify(calls[1])).toContain('These photos are from an earlier turn');
    invalidSubject = true;
    expect((await post('/visual/review', body).expect(422)).body.reason).toBe('provider_invalid_review');
    expect(await h.db.query('SELECT id FROM visual_reviews')).toHaveLength(1);
    expect(await h.db.query('SELECT 1 FROM evaluation_provider_calls')).toHaveLength(3);
    expect(await h.db.query('SELECT 1 FROM ai_spend_reservations WHERE actual_usd = 0.0022')).toHaveLength(3);
    expect(await h.db.query('SELECT outcome, output_tokens FROM ai_usage_events WHERE task = \'photo_review\' ORDER BY created_at')).toEqual([
      { outcome: 'ok', output_tokens: 90 }, { outcome: 'error', output_tokens: 90 },
    ]);
  } finally { await h.db.close(); }
});

it('accepts legacy recipes and validates versioned crop and grading ranges', () => {
  const legacy = { exposure: 0, warmth: 0, contrast: 0, saturation: 0, highlights: 0, shadows: 0, sharpness: 0, crop: 'portrait' };
  expect(visualRecipeSchema.parse(legacy)).toEqual(legacy);
  const advanced = { ...legacy, version: 2, crop: 'custom', customRatio: 1.73, cropScale: .65, cropY: -.68, straighten: 4.5, grain: .2 };
  expect(visualRecipeSchema.parse(advanced)).toEqual(advanced);
  for (const changes of [{ version: undefined }, { customRatio: undefined }, { cropX: 5 }, { straighten: 20 }, { grain: -.2 }, { inventedEnhancement: 1 }]) {
    expect(visualRecipeSchema.safeParse({ ...advanced, ...changes }).success).toBe(false);
  }
});

it('returns a grounded Studio verdict, anchored rubric and placement evidence without disclosing unapproved references', async () => {
  const mock = createMockAiProvider();
  const seen: StructuredRequest<unknown>[] = [];
  const h = await createHarness({ ai: { ...mock, async structured<T>(input: StructuredRequest<T>) {
    seen.push(input);
    const simulated = await mock.structured(input);
    return { ...simulated, data: input.schema.parse({
      ...simulated.data, creative: {
        recommendation: 'reshoot', rationale: 'Subject detail is not legible at grid size.', priorities: ['Reshoot with side light.'],
        dimensions: Object.keys(creativeDimensions).map((dimension) => ({
          dimension, rating: dimension === 'references' ? 'not_applicable' : 'needs_attention', evidence: 'Fixture observation.',
        })),
        placements: [{ placement: 'instagram_grid', suitability: 'avoid', evidence: 'The subject lacks definition.' }],
        grounding: 'approved_images',
      },
    }) };
  } } });
  try {
    const actor = await h.addUser('contributor');
    const id = randomUUID();
    const photo = await sharp({ create: { width: 36, height: 24, channels: 3, background: '#321911' } }).jpeg().toBuffer();
    await request(h.app).post('/api/visual/assets').auth(actor.token, { type: 'bearer' }).type('image/jpeg')
      .set('x-photo-id', id).set('x-photo-label', 'Fictional low-light photo').send(photo).expect(201);
    const review = () => request(h.app).post('/api/visual/review').auth(actor.token, { type: 'bearer' });
    await review().send({ ids: [id], detail: 'studio' }).expect(400);
    expect(seen).toHaveLength(0);
    const sent = await review().send({ ids: [id], detail: 'studio', startConversation: true, privacyConfirmed: true }).expect(200);
    expect(seen[0]?.images).toHaveLength(1);
    expect(seen[0]?.maxTokens).toBe(2350);
    expect(seen[0]?.system).toMatch(/meaning|Strong means/);
    expect(JSON.parse(seen[0]!.prompt)).toMatchObject({ detail: 'studio', referenceImageOrder: [] });
    expect(sent.body.review.creative).toMatchObject({ recommendation: 'reshoot', grounding: 'provisional',
      placements: [{ placement: 'instagram_grid', suitability: 'avoid' }] });
    expect(sent.body.review.creative.dimensions).toHaveLength(12);
    const dimensions = sent.body.review.creative.dimensions.slice(1);
    expect(visualReviewResultSchema.safeParse({ ...sent.body.review, creative: { ...sent.body.review.creative, dimensions } }).success).toBe(false);
    await request(h.app).get('/api/assistant/conversations/' + sent.body.conversationId).auth(actor.token, { type: 'bearer' }).expect(200);
  } finally { await h.db.close(); }
});

it('reviews actual rendered pixels with an authorized source and persists the precise review provenance', async () => {
  const mock = createMockAiProvider();
  const seen: StructuredRequest<unknown>[] = [];
  const followUps: AnswerRequest[] = [];
  const h = await createHarness({ ai: { ...mock,
    async structured<T>(input: StructuredRequest<T>) {
      seen.push(input);
      return mock.structured(input);
    },
    async answer(input) {
      followUps.push(input);
      return mock.answer(input);
    },
  } });
  try {
    const author = await h.addUser('contributor');
    const other = await h.addUser('contributor');
    const sourceId = randomUUID();
    const frame = async (background: string) =>
      sharp({ create: { width: 40, height: 30, channels: 3, background } }).jpeg().toBuffer();
    const source = await request(h.app).post('/api/visual/assets').auth(author.token, { type: 'bearer' }).type('image/jpeg')
      .set('x-photo-id', sourceId).set('x-photo-label', 'Fictional source')
      .send(await frame('crimson')).expect(201);
    const recipe = { version: 2, exposure: .1, warmth: .2, contrast: 0, saturation: 0, highlights: 0, shadows: 0,
      sharpness: 0, crop: 'story', cropY: -.25, rolloff: .3 };
    const preview = await frame('limegreen');
    const query = { ids: [sourceId], privacyConfirmed: true, detail: 'studio',
      renderedPreview: { jpeg: preview.toString('base64'), recipe, compareSource: true } };
    const review = (token: string) => request(h.app).post('/api/visual/review').auth(token, { type: 'bearer' });
    await review(other.token).send(query).expect(404);
    await review(author.token).send({ ...query, privacyConfirmed: false }).expect(400);
    await review(author.token).send({ ...query, renderedPreview: { ...query.renderedPreview, jpeg: 'AAAAAAAAAA==' } }).expect(400);
    expect(seen).toHaveLength(0);
    const result = await review(author.token).send(query).expect(200);
    const call = seen[0]!;
    expect(call.images).toHaveLength(2);
    const [original, rendered] = await Promise.all(call.images!.map(({ bytes }) => sharp(bytes).raw().toBuffer()));
    expect(original![0]).toBeGreaterThan(original![1]!);
    expect(rendered![1]).toBeGreaterThan(rendered![0]!);
    expect(JSON.parse(call.prompt)).toMatchObject({ subjectCount: 2, renderedPreview: { comparedWithSource: true, recipe } });
    const evidence = { sourceAssetId: sourceId, sourceSha256: source.body.sha256, renderedSha256: sha256Hex(call.images![1]!.bytes),
      comparedWithSource: true, recipe };
    expect(result.body.review.renderedEvidence).toEqual(evidence);
    const reopened = await request(h.app).get('/api/assistant/conversations/' + result.body.conversationId).auth(author.token, { type: 'bearer' }).expect(200);
    expect(reopened.body.creativeEvents[0].payload.review.renderedEvidence).toEqual(evidence);
    const photoHistory = await request(h.app).get('/api/visual/reviews').query({ assetId: sourceId })
      .auth(author.token, { type: 'bearer' }).expect(200);
    expect(photoHistory.body.reviews[0]).toMatchObject({ id: result.body.reviewId, conversationId: result.body.conversationId });
    await request(h.app).post('/api/assistant/ask').auth(author.token, { type: 'bearer' })
      .send({ conversationId: result.body.conversationId, question: 'How would you improve that rendered edit?' }).expect(200);
    expect(followUps[0]?.images).toBeUndefined();
    expect(followUps[0]?.supportingContext).toContain('temporary photo edit preview is unavailable as image evidence');
    expect(await h.db.query('SELECT id FROM visual_assets')).toEqual([{ id: sourceId }]);
  } finally { await h.db.close(); }
});

it('finalizes private photos idempotently, preserves edits and supplies actual normalized image bytes to review', async () => {
  const mock = createMockAiProvider();
  const reviewed: Uint8Array[] = [];
  let truncated = false;
  const h = await createHarness({ ai: { ...mock, async structured<T>(input: StructuredRequest<T>) {
    expect(input.maxTokens).toBe(2400);
    expect(input.system).toContain('Pocket Intelligence and Planning Assistant');
    reviewed.push(...(input.images ?? []).map(({ bytes }) => bytes));
    const response = await mock.structured(input);
    return truncated ? { ...response, truncated: true, data: null } : response;
  } } });
  try {
    const member = await h.addUser('contributor');
    const colleague = await h.addUser('contributor');
    const outsider = await h.addUser('admin', { restaurantId: await h.addRestaurant('Other') });
    const viewer = await h.addUser('viewer');
    const photo = await sharp({ create: { width: 20, height: 10, channels: 3, background: 'olive' } })
      .withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const id = randomUUID();
    const upload = (assetId: string, label: string, token: string, parent?: string) => {
      const req = request(h.app).post('/api/visual/assets').auth(token, { type: 'bearer' })
        .type('image/jpeg').set('x-photo-id', assetId).set('x-photo-label', label);
      if (parent) req.set('x-photo-parent', parent).set('x-photo-edits', JSON.stringify({
        exposure: 0.1, warmth: 0, contrast: 0, saturation: 0, highlights: 0, shadows: 0, sharpness: 0, crop: 'original',
      }));
      return req.send(photo);
    };
    expect((await upload(id, 'Source', viewer.token)).status).toBe(403);
    expect((await upload(id, 'Source', member.token)).status).toBe(201);
    expect((await upload(id, 'Source', member.token)).status).toBe(200);
    expect((await upload(id, 'Other label', member.token)).status).toBe(409);
    expect((await upload(randomUUID(), 'Unauthorized edit', colleague.token, id)).status).toBe(404);
    const copy = await upload(randomUUID(), 'Edited copy', member.token, id);
    expect(copy.status).toBe(201);
    expect(copy.body).toMatchObject({ parentId: id, edits: { exposure: 0.1 } });
    const image = `/api/visual/assets/${id}/image`;
    const get = (token: string) => request(h.app).get(image).auth(token, { type: 'bearer' });
    expect((await get(outsider.token)).status).toBe(404);
    expect((await get(colleague.token)).status).toBe(404);
    const owned = await get(member.token);
    expect(owned.headers['cache-control']).toBe('private, no-store');
    expect(await sharp(owned.body).metadata()).toMatchObject({ width: 10, height: 20, format: 'jpeg' });
    expect((await sharp(owned.body).metadata()).exif).toBeUndefined();
    const review = await request(h.app).post('/api/visual/review').auth(member.token, { type: 'bearer' })
      .send({ ids: [id, copy.body.id], privacyConfirmed: true });
    expect(review.status).toBe(200);
    expect(review.body.simulated).toBe(true);
    const reviewPath = '/api/visual/reviews?assetId=' + id;
    const history = await request(h.app).get(reviewPath).auth(member.token, { type: 'bearer' });
    expect(history.body.reviews).toMatchObject([{ id: review.body.reviewId, assetCount: 2, simulated: true }]);
    const denied = await request(h.app).get(reviewPath).auth(colleague.token, { type: 'bearer' });
    expect(denied.body.reviews).toEqual([]);
    expect(reviewed).toHaveLength(2);
    expect(await sharp(reviewed[0]!).metadata()).toMatchObject({ width: 10, height: 20, format: 'jpeg' });
    const [usage] = await h.db.query<{ task: string; provider: string; outcome: string }>(
      'SELECT task, provider, outcome FROM ai_usage_events WHERE user_id = $1', [member.userId],
    );
    expect(usage).toEqual({ task: 'photo_review', provider: 'mock', outcome: 'ok' });
    truncated = true;
    const rejected = await request(h.app).post('/api/visual/review').auth(member.token, { type: 'bearer' })
      .send({ ids: [id], privacyConfirmed: true, startConversation: true }).expect(422);
    expect(rejected.body.reason).toBe('provider_truncated');
    expect(reviewed).toHaveLength(3);
    expect(await h.db.query('SELECT id FROM visual_reviews')).toHaveLength(1);
  } finally { await h.db.close(); }
});
