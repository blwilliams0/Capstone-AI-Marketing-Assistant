import request from 'supertest';
import { expect, it } from 'vitest';
import { createHarness } from '../testing/harness.js';
import { buildContext } from './context.js';
import { createMockAiProvider, type AnswerRequest } from './provider.js';

it('revalidates previously supplied sources under competing retrieval and separates excerpts, cutoffs and actual revocation', async () => {
  const calls: AnswerRequest[] = [];
  const mock = createMockAiProvider();
  const h = await createHarness({ ai: { ...mock, async answer(input) {
    calls.push(input);
    return { ...await mock.answer(input), text: calls.length === 1 ? 'Completed orientation. '.repeat(130) : 'Fictional reply.', truncated: calls.length === 2 };
  } } });
  try {
    const employee = await h.addUser('contributor');
    const admin = await h.addUser('admin');
    const api = request(h.app);
    const send = (path: string, token: string, body: object) => api.post('/api' + path).auth(token, { type: 'bearer' }).send(body);
    async function approve(title: string, body: string) {
      const { body: version } = await send('/knowledge', employee.token, { kind: 'fact', title, body }).expect(201);
      await send(`/knowledge/${version.itemId}/brand-core`, admin.token, { inBrandCore: false }).expect(200);
      await send(`/knowledge/versions/${version.versionId}/approve`, admin.token, {}).expect(200);
      return version;
    }
    const address = await approve('Orchard mailing address', 'The fictional orchard address is 44 Lantern Lane.');
    const phone = await approve('Orchard telephone', 'Staff may use the fictional orchard telephone number 555-0104.');
    for (const title of ['Procedure one', 'Procedure two', 'Procedure three']) {
      await approve(title, 'Continue the same earlier summary with an appendix when requested.');
    }
    const first = await send('/assistant/ask', employee.token, { question: 'Explain the orchard address and telephone.' }).expect(200);
    const follow = { conversationId: first.body.conversationId, question: 'Continue with the same earlier information.' };
    expect((await buildContext(h.db, h.restaurantId, follow.question)).some(doc => doc.versionId === address.versionId)).toBe(false);
    const second = await send('/assistant/ask', employee.token, follow).expect(200);
    expect(calls[1]?.documents).toEqual(expect.arrayContaining([expect.objectContaining({ versionId: address.versionId }), expect.objectContaining({ versionId: phone.versionId })]));
    expect(calls[1]?.supportingContext).toContain('"completion":"complete","excerpt":true');
    expect(calls[1]?.supportingContext).not.toContain('Earlier transcript replay is restricted');
    expect(second.body.answer).toContain('response reached its length limit');
    await send('/assistant/ask', employee.token, { ...follow, question: 'Did your previous answer finish?' }).expect(200);
    expect(calls[2]?.supportingContext).toContain('"completion":"truncated","excerpt":false');
    await send(`/knowledge/${address.itemId}/retire`, admin.token, { reason: 'Fictional location changed.' }).expect(200);
    await send('/assistant/ask', employee.token, follow).expect(200);
    expect(calls[3]?.history).toEqual([]);
    expect(calls[3]?.supportingContext).toMatch(/restricted.*earlier-approved knowledge version/);
    expect(calls[3]?.documents.some(doc => doc.versionId === address.versionId)).toBe(false);
    expect(calls[3]?.documents.some(doc => doc.versionId === phone.versionId)).toBe(true);
    expect(calls).toHaveLength(4);
  } finally { await h.db.close(); }
});

it('passes only owned proposal workflow status and suppresses the same offer after dismissing, saving or approving', async () => {
  const calls: AnswerRequest[] = [];
  const candidate = { kind: 'fact', title: 'Fictional event pricing', body: 'Fictional prices vary based on the event date and day of the week.' };
  const mock = createMockAiProvider();
  const h = await createHarness({ ai: { ...mock, async answer(input) {
    calls.push(input);
    return { ...await mock.answer(input), text: `Would you like me to save a proposal?\n<knowledge-proposals>${JSON.stringify([candidate])}</knowledge-proposals>` };
  } } });
  try {
    const employee = await h.addUser('contributor');
    const admin = await h.addUser('admin');
    const api = request(h.app);
    const send = (name: string, token: string, body: object) => api.post('/api' + name).auth(token, { type: 'bearer' }).send(body);
    const first = await send('/assistant/ask', employee.token, { question: 'Our fictional event pricing varies with the day of the week.' }).expect(200);
    const { conversationId, knowledgeSuggestions: [draft] } = first.body;
    const follow = { conversationId, question: 'What about our event pricing proposal?' };
    const unsaved = await send('/assistant/ask', employee.token, follow).expect(200);
    expect(calls.at(-1)?.supportingContext).toContain('suggested, unsaved');
    expect(unsaved.body.knowledgeSuggestions).toBeUndefined();
    const dismissed = await send('/assistant/ask', employee.token, { ...follow, dismissedProposalIds: [draft.submissionId] }).expect(200);
    expect(dismissed.body.answer).toContain('dismissed');
    expect(dismissed.body.knowledgeSuggestions).toBeUndefined();
    await send('/assistant/ask', admin.token, follow).expect(404);
    await send('/assistant/knowledge-proposals', admin.token, { ...draft, conversationId, confirmShare: true }).expect(404);
    const saved = await send('/assistant/knowledge-proposals', employee.token, { ...draft, conversationId, confirmShare: true }).expect(201);
    const pending = await send('/assistant/ask', employee.token, follow).expect(200);
    expect(pending.body.answer).toBe('Your proposal is saved and awaiting management review.');
    expect(pending.body.knowledgeSuggestions).toBeUndefined();
    expect(calls.at(-1)?.supportingContext).toContain('saved, awaiting management review');
    expect(calls.at(-1)?.supportingContext).not.toContain(candidate.body);
    await send(`/knowledge/versions/${saved.body.versionId}/approve`, admin.token, {}).expect(200);
    const approved = await send('/assistant/ask', employee.token, follow).expect(200);
    expect(approved.body.answer).toContain('Management has approved');
    expect(calls.at(-1)?.supportingContext).toContain('approved version');
    const revision = await send('/assistant/ask', employee.token, { ...follow, question: 'Revise the event pricing proposal.' }).expect(200);
    expect(revision.body.knowledgeSuggestions).toHaveLength(1);
    expect(calls).toHaveLength(6);
  } finally { await h.db.close(); }
});
