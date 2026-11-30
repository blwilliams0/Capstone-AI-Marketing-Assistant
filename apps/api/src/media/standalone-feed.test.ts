import { randomUUID } from 'node:crypto';
import request from 'supertest';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { createMockAiProvider, type StructuredRequest } from '../ai/provider.js';
import { createHarness, type Harness } from '../testing/harness.js';
import type { MediaStore } from './store.js';

const as = (h: Harness, token: string) => ({
  get: (path: string) => request(h.app).get('/api' + path).auth(token, { type: 'bearer' }),
  post: (path: string) => request(h.app).post('/api' + path).auth(token, { type: 'bearer' }),
});
const photo = (background: string) => sharp({ create: { width: 36, height: 27, channels: 3, background } }).png().toBuffer();
async function asset(h: Harness, token: string, background: string) {
  const id = randomUUID();
  await as(h, token).post('/visual/assets').set('x-photo-id', id).set('x-photo-label', background)
    .type('image/png').send(await photo(background)).expect(201);
  return id;
}

it('keeps a revisioned restaurant baseline separate from layouts and formal publication history', async () => {
  const h = await createHarness();
  try {
    const admin = as(h, (await h.addUser('admin')).token);
    const contributor = as(h, (await h.addUser('contributor')).token);
    const outsider = as(h, (await h.addUser('admin', { restaurantId: await h.addRestaurant('Other restaurant') })).token);
    const owner = await h.addUser('admin');
    const manager = as(h, owner.token);
    const assets = await Promise.all(Array.from({ length: 12 }, () => asset(h, owner.token, 'red')));
    const items = assets.map((assetId) => ({ assetId }));
    await contributor.post('/visual/feed-baseline').send({ action: 'save', revision: 0, items }).expect(403);
    await manager.post('/visual/feed-baseline').send({ action: 'save', revision: 0, items }).expect(400);
    const album = await manager.post('/visual/collections').send({ kind: 'album', name: 'Authorized photo set', visibility: 'team', items }).expect(201);
    await manager.post('/visual/feed-baseline').send({ action: 'save', revision: 0, items }).expect(200, { revision: 1, items });
    await admin.get('/visual/feed-baseline').expect(200, { revision: 1, items });
    await outsider.get('/visual/feed-baseline').expect(200, { revision: 0, items: [] });
    const layout = await manager.post('/visual/collections').send({ kind: 'feed', name: 'Independent arrangement', visibility: 'team',
      items: [items[10], items[11]], baselineRevision: 1 }).expect(201);
    await manager.post('/visual/feed-baseline').send({ action: 'publish', revision: 0, item: items[11] }).expect(409);
    const promoted = { assetId: assets[11], publishedOn: '2026-11-25', postUrl: 'https://www.instagram.com/p/fictional/' };
    const publication = await manager.post('/visual/feed-baseline').send({ action: 'publish', revision: 1, item: promoted }).expect(200);
    expect(publication.body.items[0]).toEqual(promoted);
    expect(await h.db.query('SELECT id FROM post_records')).toEqual([]);
    const shared = (await contributor.get('/visual/collections?kind=feed').expect(200)).body.collections.find((item: { id: string }) => item.id === layout.body.id);
    expect(shared).toMatchObject({ baselineRevision: 1, items: [{ assetId: assets[10] }, { assetId: assets[11] }] });
    await manager.post('/visual/collections/' + album.body.id + '/archive').send({ revision: 1 }).expect(200);
    expect((await contributor.get('/visual/feed-baseline').expect(200)).body.items).toEqual(Array(12).fill(null));
    const concealed = (await contributor.get('/visual/collections?kind=feed').expect(200)).body.collections.find((item: { id: string }) => item.id === layout.body.id);
    expect(concealed.feedSlots).toEqual([null, null]);
  } finally { await h.db.close(); }
});

it('evaluates exact authorized publication bytes with ordered planned and baseline photos and persists private provenance', async () => {
  const objects = new Map<string, Uint8Array>();
  const media: MediaStore = {
    async createUploadLink(path) { return { path, token: 'fixture' }; },
    async download(path) { return objects.get(path) ?? null; },
    async viewLink() { return 'https://example.invalid'; },
    async remove(path) { objects.delete(path); },
  };
  const mock = createMockAiProvider();
  const calls: StructuredRequest<unknown>[] = [];
  let invalid = false;
  const h = await createHarness({ media, ai: { ...mock, async structured<T>(input: StructuredRequest<T>) {
    calls.push(input);
    const out = await mock.structured(input);
    return invalid ? { ...out, data: { ...out.data, findings: [{ position: 99, observation: 'Out of bounds' }] } as T } : out;
  } } });
  try {
    const owner = await h.addUser('admin');
    const manager = as(h, owner.token);
    const authorUser = await h.addUser('contributor');
    const author = as(h, authorUser.token);
    const approver = as(h, (await h.addUser('approver')).token);
    const red = await asset(h, owner.token, 'red');
    const blue = await asset(h, owner.token, 'blue');
    const album = await manager.post('/visual/collections').send({ kind: 'album', name: 'Baseline', visibility: 'team', items: [{ assetId: blue }] }).expect(201);
    await manager.post('/visual/feed-baseline').send({ action: 'save', revision: 0, items: [{ assetId: blue }] }).expect(200);
    const { body: { itemId } } = await author.post('/posts').send({ channel: 'instagram', audience: 'both', caption: 'Fictional patio.' }).expect(201);
    const { body: { path } } = await author.post(`/posts/${itemId}/media/upload-link`).send({ contentType: 'image/png' }).expect(201);
    objects.set(path, await photo('lime'));
    await author.post(`/posts/${itemId}/media`).send({ path }).expect(201);
    const { body: sub } = await author.post(`/posts/${itemId}/submit`).send({}).expect(201);
    await approver.post(`/approvals/${sub.approvalId}/approve`).send({}).expect(200);
    await author.post(`/approvals/${sub.approvalId}/posted`).send({ digest: sub.digest, postUrl: 'https://www.instagram.com/p/fictional/' }).expect(200);
    const post = (await manager.get(`/posts/${itemId}`).expect(200)).body;
    const photoAssetId = await asset(h, authorUser.token, 'yellow');
    const { body: pinned } = await author.post('/posts')
      .send({ channel: 'instagram', audience: 'both', caption: 'Fictional library photo.', photoAssetId }).expect(201);
    const { body: pinnedApproval } = await author.post(`/posts/${pinned.itemId}/submit`).send({}).expect(201);
    await approver.post(`/approvals/${pinnedApproval.approvalId}/approve`).send({}).expect(200);
    await author.post(`/approvals/${pinnedApproval.approvalId}/posted`).send({ digest: pinnedApproval.digest }).expect(200);
    const formalPhotos = [{ postId: itemId, versionId: post.post.contentVersionId, position: 4 },
      { postId: pinned.itemId, versionId: pinned.versionId, position: 5 }];
    const photos = [
      { assetId: red, position: 1, source: 'planned', existingFeed: false },
      { assetId: blue, position: 2, source: 'baseline', existingFeed: true },
    ];
    const payload = { photos, formalPhotos, excluded: [{ position: 3, reason: 'unavailable' }],
      instruction: 'How does the patio sequence work?', baselineRevision: 1, privacyConfirmed: true };
    await manager.post('/visual/feed-review').send({ ...payload, metaMedia: [{ position: 5 }] }).expect(400);
    const evaluation = (await manager.post('/visual/feed-review').send(payload).expect(200)).body.evaluation;
    expect(evaluation.formalPhotos).toEqual(formalPhotos);
    const prompt = JSON.parse(calls[0]!.prompt);
    expect(prompt).toMatchObject({ instruction: payload.instruction, excluded: payload.excluded,
      order: [{ position: 1, source: 'planned' }, { position: 2, source: 'baseline' },
        { position: 4, source: 'formal' }, { position: 5, source: 'formal' }] });
    for (const [index, channel] of [0, 2, 1].entries()) {
      const bytes = await sharp(calls[0]!.images![index]!.bytes).raw().toBuffer();
      expect(bytes[channel]).toBeGreaterThan(220);
    }
    const pinnedBytes = await sharp(calls[0]!.images![3]!.bytes).raw().toBuffer();
    expect(pinnedBytes[0]).toBeGreaterThan(220);
    expect(pinnedBytes[1]).toBeGreaterThan(220);
    expect(pinnedBytes[2]).toBeLessThan(20);
    await manager.post('/visual/feed-baseline').send({ action: 'publish', revision: 1,
      item: { assetId: blue, postUrl: 'https://www.instagram.com/p/fictional/' } }).expect(409);
    invalid = true;
    await manager.post('/visual/feed-review').send(payload).expect(422);
    const discussion = { question: 'What should we change?', feedEvaluationId: evaluation.id };
    await author.post('/assistant/ask').send(discussion).expect(404);
    await manager.post('/assistant/ask').send(discussion).expect(200);
    await manager.post('/visual/feed-baseline').send({ action: 'save', revision: 1, items: [] }).expect(200);
    expect((await manager.get('/visual/feed-reviews')).body.evaluations[0].outdated).toBe(true);
    await manager.post('/visual/collections/' + album.body.id + '/archive').send({ revision: 1 }).expect(200);
  } finally { await h.db.close(); }
});

it('requires consent from the reference owner for live visual input and withholds history after revocation', async () => {
  const mock = createMockAiProvider();
  const calls: StructuredRequest<unknown>[] = [];
  const h = await createHarness({ liveFeedReview: true, liveReferenceImages: true,
    ai: { ...mock, name: 'anthropic', async structured<T>(input: StructuredRequest<T>) {
      calls.push(input);
      return mock.structured(input);
    } },
  });
  try {
    const admin = await h.addUser('admin');
    const user = await h.addUser('contributor');
    const manager = as(h, admin.token);
    const editor = as(h, user.token);
    const first = await asset(h, user.token, 'red');
    const second = await asset(h, user.token, 'blue');
    const reference = await asset(h, user.token, 'lime');
    await editor.post('/visual/collections').send({ kind: 'album', name: 'Shared reference', visibility: 'team',
      items: [{ assetId: reference }] }).expect(201);
    const version = (await editor.post('/visual/standards').send({ kind: 'reference', title: 'Reference light',
      category: 'Patio', rationale: 'Fictional on-brand reference', classification: 'on_brand', assetId: reference }).expect(201)).body;
    await manager.post('/knowledge/versions/' + version.versionId + '/approve').send({}).expect(200);
    const permission = '/visual/standards/' + version.versionId + '/image-permission';
    const review = { baselineRevision: 0, photos: [first, second].map((assetId, index) => ({
      assetId, position: index + 1, source: 'planned', existingFeed: false,
    })), privacyConfirmed: true, instruction: 'Compare the reference light.' };
    await editor.post('/visual/feed-review').send(review).expect(200);
    expect(calls[0]!.images).toHaveLength(2);
    await editor.post(permission).send({ allowed: true }).expect(200);
    const evaluated = (await editor.post('/visual/feed-review').send(review).expect(200)).body.evaluation;
    expect(calls[1]!.images).toHaveLength(3);
    expect(JSON.parse(calls[1]!.prompt).referenceIds).toEqual([version.versionId]);
    await editor.post(permission).send({ allowed: false }).expect(200);
    const history = (await editor.get('/visual/feed-reviews').expect(200)).body.evaluations as { id: string }[];
    expect(history.some((item) => item.id === evaluated.id)).toBe(false);
    await editor.post('/assistant/ask').send({ question: 'Discuss my older feed evaluation.', feedEvaluationId: evaluated.id }).expect(404);
  } finally { await h.db.close(); }
});
