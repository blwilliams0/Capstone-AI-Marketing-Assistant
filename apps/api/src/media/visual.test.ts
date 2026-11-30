import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { expect, it } from 'vitest';
import { createMockAiProvider, type StructuredRequest } from '../ai/provider.js';
import { createHarness } from '../testing/harness.js';
import { creativeDimensions, visualRecipeSchema, visualReviewResultSchema } from '@the-pocket/shared';
import { sha256Hex } from './store.js';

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
  const h = await createHarness({ ai: { ...mock, async structured<T>(input: StructuredRequest<T>) {
    seen.push(input);
    return mock.structured(input);
  } } });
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
    expect(await h.db.query('SELECT id FROM visual_assets')).toEqual([{ id: sourceId }]);
  } finally { await h.db.close(); }
});

it('finalizes private photos idempotently, preserves edits and supplies actual normalized image bytes to review', async () => {
  const mock = createMockAiProvider();
  const reviewed: Uint8Array[] = [];
  let truncated = false;
  const h = await createHarness({ ai: { ...mock, async structured<T>(input: StructuredRequest<T>) {
    expect(input.maxTokens).toBe(1150);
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
