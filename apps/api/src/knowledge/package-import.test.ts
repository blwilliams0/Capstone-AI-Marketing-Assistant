import request from 'supertest';
import { expect, it } from 'vitest';
import { createMockAiProvider, type AnswerRequest } from '../ai/provider.js';
import { createHarness } from '../testing/harness.js';
import { brandPackageSchema, importBrandPackage } from './package-import.js';

const evidence = { name: 'fictional-operations.txt', sha256: 'a'.repeat(64) };
const event = { key: 'events', kind: 'fact', title: 'Terrace event spaces', classification: 'owner-confirmed',
  body: 'The fictional restaurant has a terrace room for private gatherings. Verify capacity per inquiry.',
  source: 'Fictional staff confirmation, dated 2026-11-30.', sourceFiles: [evidence] };
const strategy = { key: 'strategy', kind: 'strategy', title: 'Terrace campaign', classification: 'proposed-strategy',
  body: 'Internal working recommendation: test a fictional terrace campaign.', source: 'Synthetic team proposal.' };
const manifest = { packageId: 'test-package', revision: 'first', entries: [event, strategy] };

it('rejects ambiguous keys and private binary attachments before import', () => {
  expect(brandPackageSchema.safeParse({ ...manifest, entries: [event, { ...strategy, key: event.key }] }).success).toBe(false);
  expect(brandPackageSchema.safeParse({ ...manifest, entries: [{ ...event, assetBytes: 'binary' }] }).success).toBe(false);
  expect(brandPackageSchema.safeParse({ ...manifest, entries: [{ ...strategy, suggestBrandCore: true }] }).success).toBe(false);
});

it('records provenance, enforces workspace authority and preserves management versions on reimport', async () => {
  const calls: AnswerRequest[] = [];
  const mock = createMockAiProvider();
  const h = await createHarness({ ai: { ...mock, async answer(input) {
    calls.push(input);
    return mock.answer(input);
  } } });
  try {
    const admin = await h.addUser('admin');
    const secondAdmin = await h.addUser('admin');
    const contributor = await h.addUser('contributor');
    const viewer = await h.addUser('viewer');
    const foreignId = await h.addRestaurant('Separate workspace');
    const foreignAdmin = await h.addUser('admin', { restaurantId: foreignId });
    const options = { restaurantId: h.restaurantId, email: admin.email, apply: false };
    const api = request(h.app);
    const ask = (token: string) => api.post('/api/assistant/ask').auth(token, { type: 'bearer' })
      .send({ question: 'Describe the terrace event rooms and terrace campaign.' }).expect(200);
    const list = (token: string) => api.get('/api/knowledge').auth(token, { type: 'bearer' }).expect(200);

    for (const email of [contributor.email, foreignAdmin.email]) {
      await expect(importBrandPackage(h.db, manifest, { ...options, email, apply: true })).rejects.toThrow(/active administrator/);
    }
    expect((await importBrandPackage(h.db, manifest, options)).map(row => row.outcome)).toEqual(['would-propose', 'would-propose']);
    expect((await list(admin.token)).body.items).toEqual([]);
    const applied = { ...options, apply: true };
    expect((await importBrandPackage(h.db, manifest, applied)).map(row => row.outcome)).toEqual(['proposed', 'proposed']);
    expect((await importBrandPackage(h.db, manifest, applied)).map(row => row.outcome)).toEqual(['already-imported', 'already-imported']);
    const { body: { items } } = await list(admin.token);
    const proposed = items.find((item: { title: string }) => item.title === event.title);
    expect(proposed).toMatchObject({ current: null, inBrandCore: false, pending: [{ sourceNote: expect.stringContaining(event.source) }] });
    expect(await h.db.query("SELECT details->'sources' AS sources FROM audit_events WHERE action='knowledge.package_imported' AND details->>'entry'='events'"))
      .toEqual([{ sources: [evidence] }]);
    expect((await list(viewer.token)).body.items).toEqual([]);
    await api.get('/api/knowledge/' + proposed.id).auth(viewer.token, { type: 'bearer' }).expect(404);
    await api.get('/api/knowledge/' + proposed.id).auth(foreignAdmin.token, { type: 'bearer' }).expect(404);
    await ask(contributor.token);
    expect(calls.at(-1)?.documents).toEqual([]);

    const approve = (id: string) => api.post('/api/knowledge/versions/' + id + '/approve').auth(secondAdmin.token, { type: 'bearer' }).send({}).expect(200);
    await api.post('/api/knowledge/versions/' + proposed.pending[0].id + '/approve')
      .auth(contributor.token, { type: 'bearer' }).send({}).expect(403);
    await approve(proposed.pending[0].id);
    await ask(contributor.token);
    expect(calls.at(-1)?.documents).toEqual([expect.objectContaining({ text: expect.stringContaining(event.source), core: false })]);
    await ask(foreignAdmin.token);
    expect(calls.at(-1)?.documents).toEqual([]);
    const latest = await api.post('/api/knowledge/' + proposed.id + '/versions').auth(admin.token, { type: 'bearer' })
      .send({ body: 'Management revision for terrace events. Verify workspace-specific details.', sourceNote: 'Management review.' }).expect(201);
    await approve(latest.body.versionId);
    expect(await importBrandPackage(h.db, { ...manifest, revision: 'second', entries: [{ ...event, body: 'A different update from the package.' }] }, applied))
      .toEqual([{ key: 'events', outcome: 'changed-review-needed' }]);
    expect((await list(admin.token)).body.items.find((item: { id: string }) => item.id === proposed.id).current.id).toBe(latest.body.versionId);
    expect(await importBrandPackage(h.db, { ...manifest, packageId: 'unregistered-package', entries: [event] }, applied))
      .toEqual([{ key: 'events', outcome: 'title-review-needed' }]);
    const beforeRetirement = await api.get('/api/knowledge/' + proposed.id).auth(admin.token, { type: 'bearer' }).expect(200);
    expect(beforeRetirement.body.versions.map((version: { status: string }) => version.status)).toEqual(['approved', 'superseded']);
    await api.post('/api/knowledge/' + proposed.id + '/retire').auth(admin.token, { type: 'bearer' }).send({ reason: 'Fixture retired.' }).expect(200);
    await ask(contributor.token);
    expect(calls.at(-1)?.documents).toEqual([]);
    expect(await h.db.query('SELECT 1 FROM knowledge_versions WHERE item_id=$1', [proposed.id])).toHaveLength(2);
  } finally { await h.db.close(); }
});
