import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { expect, it } from 'vitest';
import { createMockAiProvider, type AnswerRequest, type StructuredRequest } from '../ai/provider.js';
import { callProvider } from '../ai/assistant.js';
import { createHarness } from '../testing/harness.js';

it('retains selective older context and links ordered photo evidence, recommendations and exact derivatives', async () => {
  const mock = createMockAiProvider();
  const answers: AnswerRequest[] = [];
  const structured: StructuredRequest<unknown>[] = [];
  const h = await createHarness({ ai: { ...mock, answer(input) {
    answers.push(input);
    return mock.answer(input);
  }, structured<T>(input: StructuredRequest<T>) {
    structured.push(input as StructuredRequest<unknown>);
    const invalid = input.prompt.includes('invalid fixture') && input.mock;
    if (!invalid) return mock.structured(input);
    return mock.structured({ ...input, mock: () => ({ ...invalid(), recommendedSubject: 3 } as T) });
  } } });
  try {
    const author = await h.addUser('contributor');
    const colleague = await h.addUser('contributor');
    const otherTenant = await h.addUser('admin', { restaurantId: await h.addRestaurant('Other') });
    const api = request(h.app);
    const post = (path: string, token = author.token) => api.post('/api' + path).auth(token, { type: 'bearer' });
    const thread = (id: string, token = author.token) => api.get('/api/assistant/conversations/' + id).auth(token, { type: 'bearer' });
    const ask = (question: string, conversationId?: string) => post('/assistant/ask').send({ question, conversationId });
    const hello = await ask('How are you today?');
    expect(hello.status).toBe(200);
    expect(answers[0]?.displayQuestion).toBe('How are you today?');
    const id = hello.body.conversationId;
    expect((await ask('Use candlelight as the winter campaign objective.', id)).status).toBe(200);
    for (const question of ['Should we use wine?', 'Let us discuss bookings.', 'What is an audience?', 'Thank you for your help.']) {
      expect((await ask(question, id)).status).toBe(200);
    }
    expect((await ask('Back to candlelight, can we continue?', id)).status).toBe(200);
    expect(answers.at(-1)?.history?.map(({ question }) => question)).toEqual([
      'Use candlelight as the winter campaign objective.', 'Let us discuss bookings.', 'What is an audience?', 'Thank you for your help.',
    ]);
    const upload = async (width: number, extra: Record<string, string> = {}) => {
      const photo = randomUUID();
      const bytes = await sharp({ create: { width, height: 20, channels: 3, background: 'olive' } }).png().toBuffer();
      const result = await post('/visual/assets').type('image/png').set({
        'x-photo-id': photo, 'x-photo-label': 'Fixture ' + width, ...extra,
      }).send(bytes);
      expect(result.status).toBe(201);
      return photo;
    };
    const first = await upload(33);
    const second = await upload(49);
    const input = { ids: [second, first], conversationId: id, privacyConfirmed: true, request: 'Compare candlelight options.', mode: 'brand_consistency' };
    expect((await post('/visual/review', colleague.token).send(input)).status).toBe(404);
    expect((await post('/visual/review').send({ ...input, request: 'invalid fixture' })).status).toBe(422);
    const review = await post('/visual/review').send(input);
    expect(review.status).toBe(200);
    expect(review.body).toMatchObject({ conversationId: id, simulated: true, review: { recommendedSubject: 1 } });
    const images = structured.at(-1)?.images ?? [];
    expect(await Promise.all(images.map(async ({ bytes }) => (await sharp(bytes).metadata()).width))).toEqual([49, 33]);
    expect(structured.at(-1)?.prompt).toContain('winter campaign objective');
    expect(structured.at(-1)?.system).toContain('Perform a brand consistency review');
    const advice = await post('/visual/edit-advice').send({
      request: 'A little less warm', conversationId: id, assetId: second, privacyConfirmed: true, currentRecipe: review.body.review.suggestedRecipe,
    });
    expect(advice.status).toBe(200);
    expect(advice.body.recipe).toMatchObject({ warmth: -0.02, exposure: 0.08 });
    const derivative = await upload(48, { 'x-photo-parent': second, 'x-photo-edits': JSON.stringify(advice.body.recipe), 'x-photo-conversation': id });
    const saved = await thread(id);
    expect(saved.body.creativeEvents.map((event: { kind: string }) => event.kind)).toEqual(['derivative', 'recommendation', 'review']);
    expect(saved.body.creativeEvents[0]).toMatchObject({ assetIds: [second, derivative], payload: { recipe: advice.body.recipe } });
    expect(saved.body.creativeEvents[1].payload.previousRecipe).toEqual(review.body.review.suggestedRecipe);
    expect((await thread(id, colleague.token)).status).toBe(404);
    expect((await thread(id, otherTenant.token)).status).toBe(404);
    expect((await ask('Can we refine that same objective?', id)).status).toBe(200);
    expect(answers.at(-1)?.question).toContain('Compare candlelight options.');
    const doc = await post('/assistant/documents').type('application/octet-stream')
      .set('x-document-name', 'fictional.txt').send(Buffer.from('Fictional confidential objective: moonstone.')).expect(201);
    await post('/assistant/ask').send({ question: 'Read the attached objective.', conversationId: id,
      documentIds: [doc.body.id], documentPrivacyConfirmed: true }).expect(200);
    await ask('How could we reflect that objective?', id);
    await post('/assistant/documents/' + doc.body.id + '/manage').send({ action: 'remove' }).expect(200);
    await ask('What were we doing earlier?', id);
    expect(answers.at(-1)?.history).toEqual([]);
    expect(answers.at(-1)?.question).not.toContain('Compare candlelight options.');
    expect((await thread(id)).body.creativeEvents.map((event: { kind: string }) => event.kind)).toEqual(['derivative']);
    await post('/visual/edit-advice').send({
      request: 'A little warmer', conversationId: id, assetId: second, privacyConfirmed: true,
      currentRecipe: advice.body.recipe, previousRequests: ['Do not replay moonstone.'],
    }).expect(200);
    expect(JSON.parse(structured.at(-1)!.prompt)).toMatchObject({ conversation: [], creativeHistory: [], previousRequests: [] });
    expect((await h.db.query('SELECT count(*)::int AS count FROM visual_assets')).at(0)).toEqual({ count: 3 });
  } finally { await h.db.close(); }
});

it('enforces live photo gates and releases provider capacity when calls finish', async () => {
  const mock = createMockAiProvider();
  const h = await createHarness({ ai: { ...mock, name: 'anthropic', structured() {
    throw new Error('The photo gate must run before invoking the provider.');
  } } });
  try {
    const actor = await h.addUser('contributor');
    const photo = randomUUID();
    const api = request(h.app);
    const auth = { type: 'bearer' as const };
    await api.get('/api/assistant/status').auth(actor.token, auth).expect(200, { available: true, provider: 'anthropic', writingState: 'available', photoAdviceState: 'disabled' });
    await api.post('/api/visual/review').auth(actor.token, auth).send({ ids: [photo], privacyConfirmed: true }).expect(503);
    await api.post('/api/visual/edit-advice').auth(actor.token, auth).send({
      assetId: photo, request: 'Can we retain the candlelight?', privacyConfirmed: true,
      currentRecipe: { exposure: 0, warmth: 0, contrast: 0, saturation: 0, highlights: 0, shadows: 0, sharpness: 0, crop: 'original' },
    }).expect(503);
    const context = { userId: actor.userId, restaurantId: 'fixture', email: '', name: '', membershipId: '',
      role: 'contributor' as const, capabilities: [] };
    const deps = { db: h.db, ai: mock, budgetUsd: 1 };
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    const first = callProvider(deps, context, 'photo_review', mock, () => held);
    const second = callProvider(deps, context, 'answer', mock, () => held);
    try {
      await expect(callProvider(deps, context, 'photo_review', mock, async () => 'unexpected')).rejects.toMatchObject({ reason: 'busy' });
      await expect(callProvider(deps, { ...context, userId: 'second staff' }, 'photo_review', mock, async () => 'ok')).resolves.toBe('ok');
    } finally {
      release();
      await Promise.all([first, second]);
    }
    await expect(callProvider(deps, context, 'photo_review', mock, async () => 'ok')).resolves.toBe('ok');
  } finally { await h.db.close(); }
});
