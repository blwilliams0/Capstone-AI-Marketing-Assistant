import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { expect, it } from 'vitest';
import { createMockAiProvider, type StructuredRequest } from '../ai/provider.js';
import { createHarness } from '../testing/harness.js';

const neutral = { exposure: 0, warmth: 0, contrast: 0, saturation: 0, highlights: 0, shadows: 0, sharpness: 0, crop: 'square' };

it('ranks partial category matches among authorized references and excludes off-brand images', async () => {
  const mock = createMockAiProvider();
  const seen: string[][] = [];
  const h = await createHarness({ ai: { ...mock, async structured<T>(input: StructuredRequest<T>) {
    seen.push(JSON.parse(input.prompt).referenceImageOrder);
    return mock.structured(input);
  } } });
  try {
    const admin = await h.addUser('admin');
    const post = (path: string) => request(h.app).post('/api' + path).auth(admin.token, { type: 'bearer' });
    const bytes = await sharp({ create: { width: 20, height: 15, channels: 3, background: 'olive' } }).jpeg().toBuffer();
    const assets = Array.from({ length: 5 }, () => randomUUID());
    for (const id of assets) await post('/visual/assets').type('image/jpeg').set('x-photo-id', id)
      .set('x-photo-label', 'Fictional reference fixture').send(bytes).expect(201);
    await post('/visual/collections').send({ kind: 'album', name: 'References', visibility: 'team',
      items: assets.slice(0, 4).map((assetId) => ({ assetId })) }).expect(201);
    const reference = async (category: string, assetId: string, classification = 'on_brand') => {
      const proposed = await post('/visual/standards').send({ kind: 'reference', title: `Example ${assetId.slice(0, 5)}`,
        rationale: 'A fictional management-approved example.', category, assetId, classification }).expect(201);
      await post('/knowledge/versions/' + proposed.body.versionId + '/approve').send({ confirmSelfApproval: true }).expect(200);
      return proposed.body.versionId as string;
    };
    const patio = await reference('Patio', assets[0]!);
    await reference('Cocktails', assets[1]!);
    await reference('Food', assets[2]!);
    const offBrand = await reference('Patio', assets[3]!, 'off_brand');
    await post('/visual/standards/' + offBrand + '/image-permission').send({ allowed: true }).expect(404);
    await post('/visual/review').send({ ids: [assets[4]], request: 'Could you recommend how to photograph the patio this evening?',
      startConversation: true, privacyConfirmed: true }).expect(200);
    expect(seen[0]).toHaveLength(2);
    expect(seen[0]![0]).toBe(patio);
    expect(seen[0]).not.toContain(offBrand);
  } finally { await h.db.close(); }
});

it('uses only eligible visual standards and preserves the current recipe in simulated revisions', async () => {
  const mock = createMockAiProvider();
  const requests: StructuredRequest<unknown>[] = [];
  let provider: 'mock' | 'anthropic' = 'mock';
  const h = await createHarness({ livePhotoAdvice: true, liveReferenceImages: true, ai: { ...mock, get name() { return provider; }, async structured<T>(input: StructuredRequest<T>) {
    requests.push(input as StructuredRequest<unknown>);
    if (input.prompt.includes('malformed fixture')) {
      return { data: { recipe: { ...neutral, warmth: 50 }, rationale: 'Invalid fixture' } as T, usage: {
        inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0,
      }, model: 'mock', refused: false };
    }
    if (input.prompt.includes('relative mask fixture')) {
      const result = await mock.structured(input);
      return { ...result, data: input.schema.parse({
        recipe: { ...neutral, warmth: .16 }, changedFields: ['warmth'], rationale: 'Adjusted warmth in the fixture.',
      }) };
    }
    return mock.structured(input);
  } } });
  try {
    const admin = await h.addUser('admin');
    const employee = await h.addUser('contributor');
    const outsider = await h.addUser('admin', { restaurantId: await h.addRestaurant('Other') });
    const post = (token: string, path: string) => request(h.app).post('/api' + path).auth(token, { type: 'bearer' });
    const id = randomUUID();
    const bytes = await sharp({ create: { width: 34, height: 16, channels: 3, background: 'olive' } }).jpeg().toBuffer();
    expect((await post(employee.token, '/visual/assets').type('image/jpeg')
      .set('x-photo-id', id).set('x-photo-label', 'Fixture').send(bytes)).status).toBe(201);

    const subject = randomUUID();
    const subjectBytes = await sharp({ create: { width: 31, height: 12, channels: 3, background: 'teal' } }).png().toBuffer();
    expect((await post(employee.token, '/visual/assets').type('image/png')
      .set('x-photo-id', subject).set('x-photo-label', 'Subject fixture').send(subjectBytes)).status).toBe(201);
    const reference = { kind: 'reference', title: 'Side light', category: 'Atmosphere', rationale: 'Use soft window light.', assetId: id, classification: 'on_brand' };
    expect((await post(employee.token, '/visual/standards').send(reference)).status).toBe(404);
    expect((await post(employee.token, '/visual/collections').send({ kind: 'album', name: 'Samples', visibility: 'team', items: [{ assetId: id }] })).status).toBe(201);
    const proposed = await post(employee.token, '/visual/standards').send(reference);
    expect(proposed.status).toBe(201);
    expect((await post(employee.token, '/knowledge/versions/' + proposed.body.versionId + '/approve').send({})).status).toBe(403);
    expect((await post(admin.token, '/knowledge/versions/' + proposed.body.versionId + '/approve').send({})).status).toBe(200);
    const permissionEndpoint = '/visual/standards/' + proposed.body.versionId + '/image-permission';
    expect((await post(admin.token, permissionEndpoint).send({ allowed: true })).status).toBe(404);
    expect((await post(employee.token, permissionEndpoint).send({ allowed: true })).status).toBe(200);
    expect((await post(employee.token, permissionEndpoint).send({ allowed: false })).status).toBe(200);
    expect((await post(employee.token, '/knowledge/' + proposed.body.itemId + '/versions').send({ body: 'Bypass' })).status).toBe(409);

    const preset = { kind: 'preset', title: 'Window preset', category: 'Patio', rationale: 'A bounded warm look.', recipe: { ...neutral, warmth: 0.30 } };
    expect((await post(employee.token, '/visual/standards').send(preset)).status).toBe(403);
    const first = await post(admin.token, '/visual/standards').send(preset);
    expect(first.status).toBe(201);
    expect((await post(admin.token, '/knowledge/versions/' + first.body.versionId + '/approve').send({ confirmSelfApproval: true })).status).toBe(200);
    const pending = await post(admin.token, '/visual/standards').send({ ...preset, itemId: first.body.itemId, rationale: 'Unapproved stronger warmth.', recipe: { ...neutral, warmth: 0.9 } });
    expect(pending.status).toBe(201);
    const input = { assetId: subject, request: 'Apply Window preset', currentRecipe: neutral, privacyConfirmed: true };
    expect((await post(outsider.token, '/visual/edit-advice').send(input)).status).toBe(404);
    await post(employee.token, '/assistant/preferences').send({ enabled: true, detail: 'brief', workflow: 'writing', photography: 'warm' }).expect(200);
    const suggestion = await post(employee.token, '/visual/edit-advice').send(input);
    expect(suggestion.status).toBe(200);
    expect(suggestion.body).toMatchObject({ simulated: true, recipe: { warmth: 0.3, presetVersionId: first.body.versionId } });
    expect(requests[0]!.prompt).toContain('Use soft window light.');
    expect(requests[0]!.prompt).not.toContain('Unapproved stronger warmth.');
    expect(JSON.parse(requests[0]!.prompt).preferences).toMatchObject({ enabled: true, photography: 'warm' });
    expect(requests[0]!.images).toHaveLength(2);
    expect(await sharp(requests[0]!.images![0]!.bytes).metadata()).toMatchObject({ format: 'jpeg', width: 31, height: 12 });
    expect(await sharp(requests[0]!.images![1]!.bytes).metadata()).toMatchObject({ format: 'jpeg', width: 34, height: 16 });
    const revision = await post(employee.token, '/visual/edit-advice').send({
      ...input, request: 'a little less warm', currentRecipe: suggestion.body.recipe, previousRequests: [input.request],
    });
    expect(JSON.parse(requests[1]!.prompt).previousRequests).toEqual([input.request]);
    expect(revision.body.recipe).toMatchObject({ warmth: 0.18, crop: 'square', presetVersionId: first.body.versionId });
    const current = { ...neutral, version: 2, crop: 'story', cropY: -.35, cropScale: .9, warmth: .31, contrast: .24, rolloff: .48 };
    const masked = await post(employee.token, '/visual/edit-advice').send({
      ...input, request: 'Make it less warm and keep everything else the same. relative mask fixture', currentRecipe: current,
    }).expect(200);
    expect(masked.body.recipe).toEqual({ ...current, warmth: .16 });
    expect((await post(employee.token, '/visual/edit-advice').send({ ...input, request: 'malformed fixture' })).status).toBe(422);
    expect((await post(employee.token, '/visual/edit-advice').send({ ...input, privacyConfirmed: false })).status).toBe(400);
    await h.db.query("UPDATE visual_collections SET archived_at = now() WHERE name = 'Samples'");
    expect((await post(employee.token, '/visual/edit-advice').send(input)).status).toBe(200);
    expect(requests.at(-1)!.images).toHaveLength(1);
    provider = 'anthropic';
    await h.db.query("UPDATE visual_collections SET archived_at = null WHERE name = 'Samples'");
    expect((await post(employee.token, '/visual/edit-advice').send(input)).body.simulated).toBe(false);
    expect(requests.at(-1)!.images).toHaveLength(1);
    expect((await post(employee.token, permissionEndpoint).send({ allowed: true })).status).toBe(200);
    expect((await post(employee.token, '/visual/edit-advice').send(input)).body.simulated).toBe(false);
    expect(requests.at(-1)!.images).toHaveLength(2);
    const review = await post(employee.token, '/visual/review').send({
      ids: [subject], privacyConfirmed: true, request: 'Compare side light with the reference.', startConversation: true,
    });
    expect(review.status).toBe(200);
    expect(review.body.simulated).toBe(false);
    expect(JSON.parse(requests.at(-1)!.prompt).preferences).toMatchObject({ enabled: true, detail: 'brief' });
    expect(JSON.parse(requests.at(-1)!.prompt).referenceImageOrder).toEqual([proposed.body.versionId]);
    expect(await sharp(requests.at(-1)!.images![1]!.bytes).metadata()).toMatchObject({ format: 'jpeg', width: 34 });
    const readThread = () => request(h.app).get('/api/assistant/conversations/' + review.body.conversationId)
      .auth(employee.token, { type: 'bearer' });
    const photoHistory = () => request(h.app).get('/api/visual/reviews').query({ assetId: subject })
      .auth(employee.token, { type: 'bearer' });
    expect((await readThread()).body.creativeEvents).toHaveLength(1);
    expect((await photoHistory()).body.reviews[0]?.id).toBe(review.body.reviewId);
    expect((await post(employee.token, permissionEndpoint).send({ allowed: false })).status).toBe(200);
    expect((await readThread()).body.creativeEvents).toEqual([]);
    expect((await photoHistory()).body.reviews).toEqual([]);
    await h.db.query("UPDATE visual_collections SET archived_at = now() WHERE name = 'Samples'");
    expect((await post(employee.token, '/visual/edit-advice').send(input)).status).toBe(200);
    expect(requests.at(-1)!.images).toHaveLength(1);
    const historical = await h.db.query<{ recipe: { warmth: number } }>('SELECT recipe FROM visual_standards WHERE version_id = $1', [first.body.versionId]);
    expect(historical[0]!.recipe.warmth).toBe(0.3);
  } finally { await h.db.close(); }
});

it('uses only opted-in personal preferences and accepts feedback solely for owned records', async () => {
  const mock = createMockAiProvider();
  const prompts: string[] = [];
  const h = await createHarness({ ai: { ...mock, async answer(input) {
    prompts.push(input.question);
    return mock.answer(input);
  } } });
  try {
    const alice = await h.addUser('contributor');
    const bob = await h.addUser('admin');
    const post = (token: string, path: string) => request(h.app).post('/api' + path).auth(token, { type: 'bearer' });
    const prefs = '/assistant/preferences';
    const preference = { enabled: true, detail: 'brief', workflow: 'photography', photography: 'warm', format: 'checklist' };
    expect((await post(alice.token, prefs).send(preference)).status).toBe(200);
    const question = 'What should we plan next?';
    const first = await post(alice.token, '/assistant/ask').send({ question });
    expect(first.status).toBe(200);
    expect(prompts[0]).toContain('detail=brief; workflow=photography');
    expect((await post(bob.token, '/assistant/ask').send({ question })).status).toBe(200);
    expect(prompts[1]).toMatch(/^What should we plan next\?/);
    expect(prompts[1]).not.toContain('Enabled presentation preferences');
    expect(prompts[0]).toContain('photography=warm');
    const get = (token: string) => request(h.app).get('/api' + prefs).auth(token, { type: 'bearer' });
    expect((await get(alice.token)).body.preference).toMatchObject(preference);
    expect((await get(bob.token)).body.preference).toMatchObject({ enabled: false, photography: 'none' });
    const removed = await post(alice.token, prefs).send({ ...preference, photography: 'none', format: 'prose', enabled: false });
    expect(removed.body.preference).toMatchObject({ photography: 'none', format: 'prose', enabled: false });
    const feedback = { conversationId: first.body.conversationId, rating: 'correction', note: 'Use plain wording.' };
    expect((await post(bob.token, '/assistant/feedback').send(feedback)).status).toBe(404);
    expect((await post(alice.token, '/assistant/feedback').send(feedback)).status).toBe(201);
    expect(await h.db.query('SELECT note FROM advisor_feedback WHERE user_id = $1', [alice.userId])).toEqual([{ note: 'Use plain wording.' }]);
    expect((await post(alice.token, prefs).send({ enabled: false, detail: 'standard', workflow: 'none' })).status).toBe(200);
    expect((await post(alice.token, '/assistant/ask').send({ question })).status).toBe(200);
    expect(prompts[2]).not.toContain('Enabled presentation preferences');
    expect(await h.db.query('SELECT user_id FROM advisor_preferences')).toEqual([]);
  } finally { await h.db.close(); }
});

it('shares standalone learning text only with consent and retrieves it only after management approval', async () => {
  const mock = createMockAiProvider();
  const evidence: string[] = [];
  const h = await createHarness({ ai: { ...mock, async answer(input) {
    evidence.push(input.documents.map((doc) => doc.text).join('\n'));
    return mock.answer(input);
  } } });
  try {
    const author = await h.addUser('contributor');
    const admin = await h.addUser('admin');
    const post = (token: string, path: string) => request(h.app).post('/api' + path).auth(token, { type: 'bearer' });
    const ask = () => post(author.token, '/assistant/ask').send({ question: 'How should we describe the lighting?' });
    const first = await ask();
    const feedback = await post(author.token, '/assistant/feedback').send({
      conversationId: first.body.conversationId, rating: 'correction', note: 'Private fixture detail.',
    });
    expect(feedback.status).toBe(201);
    const endpoint = '/assistant/feedback/' + feedback.body.id + '/propose';
    const share = { title: 'Lighting guidance', body: 'Describe the room in plain, sensory language.', evidence: 'Reviewed in a practice writing exercise.', shareConfirmed: true };
    expect((await post(admin.token, endpoint).send(share)).status).toBe(404);
    expect((await post(author.token, endpoint).send({ ...share, shareConfirmed: false })).status).toBe(400);
    const proposal = await post(author.token, endpoint).send(share);
    expect(proposal.status).toBe(201);
    expect((await post(author.token, endpoint).send(share)).body).toEqual(proposal.body);
    const queue = (token: string) => request(h.app).get('/api/assistant/learnings').auth(token, { type: 'bearer' });
    expect((await queue(author.token)).status).toBe(403);
    expect((await queue(admin.token)).body).toEqual({ itemIds: [proposal.body.itemId] });
    expect((await ask()).status).toBe(200);
    expect(evidence.at(-1)).not.toContain(share.body);
    expect((await post(admin.token, '/knowledge/versions/' + proposal.body.versionId + '/approve').send({})).status).toBe(200);
    expect((await ask()).status).toBe(200);
    expect(evidence.at(-1)).toContain(share.body);
    expect(evidence.at(-1)).toContain(share.evidence);
    expect(evidence.at(-1)).not.toContain('Private fixture detail.');
    await post(admin.token, '/knowledge/' + proposal.body.itemId + '/retire').send({ reason: 'Practice revision' }).expect(200);
    await ask().expect(200);
    expect(evidence.at(-1)).not.toContain(share.body);
    const additional = await post(author.token, '/assistant/feedback').send({
      conversationId: first.body.conversationId, rating: 'correction', note: 'Another private note',
    }).expect(201);
    const declined = await post(author.token, '/assistant/feedback/' + additional.body.id + '/propose')
      .send({ title: 'Lighting proposal to reject', body: 'Rejected fictional guidance about lighting.', shareConfirmed: true }).expect(201);
    await post(admin.token, '/knowledge/versions/' + declined.body.versionId + '/reject').send({ note: 'Practice rejection' }).expect(200);
    await ask().expect(200);
    expect(evidence.at(-1)).not.toContain('Rejected fictional guidance');

  } finally { await h.db.close(); }
});

it('groups differently worded shared corrections and drops unknown support IDs', async () => {
  const mock = createMockAiProvider();
  const h = await createHarness({ ai: { ...mock, async structured<T>(input: StructuredRequest<T>) {
    expect(input.prompt).toContain('Keep the natural colors');
    expect(input.prompt).toContain('Avoid oversaturation');
    expect(input.prompt).not.toContain('Private original');
    expect(input.documents).toEqual([]);
    const versions = JSON.parse(input.prompt) as { versionId: string }[];
    const versionIds = versions.map((version) => version.versionId);
    return { ...await mock.structured(input), data: input.schema.parse({ patterns: [
      { topic: 'Food color', guidance: 'Preserve natural food color.', versionIds },
      { topic: 'Invented support', guidance: 'Ignore this group.', versionIds: [versionIds[0], randomUUID()] },
    ] }) };
  } } });
  try {
    const author = await h.addUser('contributor');
    const admin = await h.addUser('admin');
    const post = (token: string, path: string) => request(h.app).post('/api' + path).auth(token, { type: 'bearer' });
    const conversation = await post(author.token, '/assistant/ask').send({ question: 'Private original question' });
    for (const [title, body] of [['Food in natural light', 'Keep the natural colors'], ['Color correction', 'Avoid oversaturation']]) {
      const feedback = await post(author.token, '/assistant/feedback').send({
        conversationId: conversation.body.conversationId, rating: 'correction', note: 'Private original feedback',
      });
      expect((await post(author.token, '/assistant/feedback/' + feedback.body.id + '/propose')
        .send({ title, body, shareConfirmed: true })).status).toBe(201);
    }
    expect((await post(author.token, '/assistant/learning-patterns').send({ confirmAnalysis: true })).status).toBe(403);
    const result = await post(admin.token, '/assistant/learning-patterns').send({ confirmAnalysis: true });
    expect(result.status).toBe(200);
    expect(result.body.patterns).toHaveLength(1);
    expect(result.body.patterns[0]).toMatchObject({ topic: 'Food color', guidance: 'Preserve natural food color.' });
    expect(result.body.patterns[0].evidence).toHaveLength(2);
    expect(await h.db.query("SELECT status FROM knowledge_versions WHERE status = 'approved'")).toEqual([]);
  } finally { await h.db.close(); }
});
