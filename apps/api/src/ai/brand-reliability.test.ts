import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { expect, it } from 'vitest';
import { createHarness } from '../testing/harness.js';
import { answerAllocation } from './answer-allocation.js';
import { scrubDocumentKeys } from './history.js';
import { createMockAiProvider, type AnswerRequest } from './provider.js';
import Anthropic from '@anthropic-ai/sdk';
import { CLAUDE_MODEL, createClaudeAiProvider } from './claude.js';

const options = { mixed: false, performance: false, strategy: false };

it('recognizes naturally phrased complex work while ordinary messages and existing evidence retain bounded tiers', () => {
  for (const question of [
    'Help me understand what makes our brand distinctive, which guests we want to reach and what private events we can offer. What needs confirmation?',
    'Please write four distinct Instagram captions about our cooking, local return visits, atmosphere and private events.',
    'Develop a manageable four-week marketing plan with content, channels, staff actions and ways to measure success.',
    'Draft a promotional caption for a proposed holiday dinner, including menu, price, seating capacity and booking details.',
    'Give me multiple recommendations for a winter campaign.',
  ]) expect(answerAllocation(question, options)).toEqual({ evaluationMaxTokens: 5200, productionMaxTokens: 6500, effort: 'medium' });
  expect(answerAllocation('Hi', options)).toEqual({ evaluationMaxTokens: undefined, productionMaxTokens: undefined, effort: 'low' });
  expect(answerAllocation('How should we begin?', { ...options, strategy: true }).evaluationMaxTokens).toBe(2400);
  expect(answerAllocation('Describe the documents and photo', { ...options, mixed: true }).evaluationMaxTokens).toBe(3600);
  expect(answerAllocation('Compare the selected window', { ...options, performance: true })).toMatchObject({ evaluationMaxTokens: 3600, effort: 'low' });
});

it('keeps substantive Markdown while dropping citation-only quotes, bullets and headings', () => {
  expect(scrubDocumentKeys('## Caption\n\n- An original line [D1].\n- Another line.\n\n### Sources\n- "[D1]"\n1. (D2)\n> “(D3)”', []))
    .toBe('## Caption\n\n- An original line.\n- Another line.');
  expect(scrubDocumentKeys('A valid paragraph.\n\n### Sources\n- Official restaurant website', []))
    .toContain('Official restaurant website');
});

it('reserves the natural-language delivery bound before dispatch and settles provider usage once', async () => {
  const wire: { max_tokens: number; thinking?: unknown; output_config?: unknown }[] = [];
  const client = new Anthropic({ apiKey: 'fixture-only', baseURL: 'https://fixture.invalid', maxRetries: 0,
    fetch: async (_url, options) => {
      wire.push(JSON.parse(String(options?.body)));
      return new Response(JSON.stringify({ id: 'msg_fixture', type: 'message', role: 'assistant', model: CLAUDE_MODEL,
        stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 220, output_tokens: 2750 },
        content: [{ type: 'text', text: 'Week 1: listen.\nWeek 2: draft.\nWeek 3: review.\nWeek 4: evaluate.' }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    } });
  const h = await createHarness({ ai: createClaudeAiProvider(client, true), evaluationMaxCalls: 100, aiBudgetUsd: 10 });
  try {
    const author = await h.addUser('contributor');
    const result = await request(h.app).post('/api/assistant/ask').auth(author.token, { type: 'bearer' })
      .send({ question: 'Build a four-week marketing plan with content, channels and measurement.' }).expect(200);
    expect(result.body.answer).toContain('Week 4: evaluate.');
    expect(wire).toEqual([expect.objectContaining({ max_tokens: 5200, output_config: { effort: 'medium' } })]);
    expect(wire[0]).not.toHaveProperty('thinking');
    expect(JSON.stringify(wire[0])).toContain('Approval labels in this request establish status within that workspace.');
    const [hold] = await h.db.query<{ input: number; output: number; reserved: number; actual: number }>(`SELECT input_token_bound AS input,
      output_token_limit AS output,reserved_usd::float8 AS reserved,actual_usd::float8 AS actual FROM ai_spend_reservations`);
    expect(hold).toMatchObject({ output: 5200, actual: 0.05588 });
    expect(hold!.reserved).toBeCloseTo((hold!.input * 5 + 5200 * 20) / 1_000_000, 6);
    expect(await h.db.query('SELECT 1 FROM evaluation_provider_calls')).toHaveLength(1);
  } finally { await h.db.close(); }
});

it('offers private previews, saves only confirmed revisions, and verifies the exact owned document evidence', async () => {
  const mock = createMockAiProvider();
  const calls: AnswerRequest[] = [];
  const h = await createHarness({ ai: { ...mock, async answer(req) {
    calls.push(req);
    const result = await mock.answer(req);
    const isFile = req.displayQuestion?.includes('document');
    const evidence = { attachment: 1, location: 'Line 1', quote: 'Fictional service begins at 5 pm.' };
    const candidate = isFile ? { title: 'Fictional service hours', kind: 'fact', body: evidence.quote, evidence }
      : { title: 'Fictional outreach plan', kind: 'strategy', body: 'Invite locals to a fictional spring open house.' };
    return { ...result, text: 'Would you like to propose an update?\n<knowledge-proposals>' + JSON.stringify([candidate,
      ...(isFile ? [{ ...candidate, evidence: { ...evidence, quote: 'fabricated quote' } }] : [])]) + '</knowledge-proposals>' };
  } } });
  try {
    const admin = await h.addUser('admin');
    const staff = await h.addUser('contributor');
    const viewer = await h.addUser('viewer');
    const otherWorkspace = await h.addRestaurant('Separate fixture');
    const other = await h.addUser('contributor', { restaurantId: otherWorkspace });
    const api = request(h.app);
    const ask = (body: object) => api.post('/api/assistant/ask').auth(staff.token, { type: 'bearer' }).send(body).expect(200);
    const save = (token: string, body: object) => api.post('/api/assistant/knowledge-proposals').auth(token, { type: 'bearer' }).send(body);
    const privateReply = await ask({ question: 'Our marketing priority has changed to a fictional open house.' });
    expect(privateReply.body.answer).not.toContain('knowledge-proposals');
    const proposal = privateReply.body.knowledgeSuggestions[0];
    expect(await h.db.query('SELECT 1 FROM knowledge_items')).toHaveLength(0);
    const replay = await api.get(`/api/assistant/conversations/${privateReply.body.conversationId}`).auth(staff.token, { type: 'bearer' }).expect(200);
    expect(replay.body.messages[1].knowledgeSuggestions[0].submissionId).toBe(proposal.submissionId);
    await api.get(`/api/assistant/conversations/${privateReply.body.conversationId}`).auth(other.token, { type: 'bearer' }).expect(404);
    await save(viewer.token, { ...proposal, confirmShare: true }).expect(403);
    await save(staff.token, proposal).expect(400);
    const saved = await save(staff.token, { ...proposal, confirmShare: true }).expect(201);
    const repeated = await save(staff.token, { ...proposal, confirmShare: true }).expect(201);
    expect(repeated.body).toEqual(saved.body);
    await api.post(`/api/knowledge/versions/${saved.body.versionId}/approve`).auth(admin.token, { type: 'bearer' }).send({}).expect(200);
    const correction = { ...proposal, body: 'Revised fictional outreach.', submissionId: randomUUID(), confirmShare: true,
      target: { itemId: saved.body.itemId, approvedVersionId: saved.body.versionId } };
    await save(other.token, correction).expect(404);
    await save(staff.token, { ...correction, target: { ...correction.target, approvedVersionId: null } }).expect(409);
    await save(staff.token, correction).expect(201);
    expect(await h.db.query('SELECT 1 FROM knowledge_items')).toHaveLength(1);
    expect(await h.db.query('SELECT status FROM knowledge_versions ORDER BY version')).toEqual([{ status: 'approved' }, { status: 'proposed' }]);
    expect(calls).toHaveLength(1);

    const uploaded = await api.post('/api/assistant/documents').auth(staff.token, { type: 'bearer' })
      .set('x-document-name', 'fictional-hours.txt').type('application/octet-stream')
      .send(Buffer.from('Fictional service begins at 5 pm.')).expect(201);
    const result = await ask({ question: 'Identify each change supported by this document.', documentIds: [uploaded.body.id], documentPrivacyConfirmed: true });
    expect(result.body.knowledgeSuggestions).toHaveLength(1);
    const documentDraft = result.body.knowledgeSuggestions[0];
    expect(documentDraft.evidence).toMatchObject({ documentId: uploaded.body.id, name: 'fictional-hours.txt', location: 'Line 1' });
    const documentSave = { ...documentDraft, confirmShare: true, evidence: {
      documentId: documentDraft.evidence.documentId, location: documentDraft.evidence.location, quote: documentDraft.evidence.quote,
    } };
    await save(other.token, documentSave).expect(409);
    await save(staff.token, { ...documentSave, evidence: { ...documentSave.evidence, quote: 'Fabricated opening hours.' } }).expect(409);
    const imported = await save(staff.token, documentSave).expect(201);
    const history = await api.get(`/api/knowledge/${imported.body.itemId}`).auth(staff.token, { type: 'bearer' }).expect(200);
    expect(history.body.versions[0]).toMatchObject({ status: 'proposed', sourceNote: expect.stringContaining('fictional-hours.txt, Line 1') });
    expect(await h.db.query("SELECT 1 FROM conversation_messages WHERE knowledge_suggestions::text LIKE '%fictional-hours.txt%' ")).toHaveLength(0);
    await api.post(`/api/assistant/documents/${uploaded.body.id}/manage`).auth(staff.token, { type: 'bearer' }).send({ action: 'remove' }).expect(200);
    await save(staff.token, { ...documentSave, submissionId: randomUUID() }).expect(409);
    expect(calls).toHaveLength(2);
  } finally { await h.db.close(); }
});
