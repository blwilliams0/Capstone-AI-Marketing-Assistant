import request from 'supertest';
import { expect, it } from 'vitest';
import { createHarness } from '../testing/harness.js';
import { advisorCalendar } from './calendar-context.js';
import { conversationDescription } from './conversation-description.js';
import { createMockAiProvider, type AnswerRequest } from './provider.js';

it('uses Pacific civil weekdays for upcoming and relative dates across the year boundary', () => {
  const calendar = advisorCalendar(new Date('2026-12-01T02:01:00Z'));
  expect(calendar.today).toEqual({ date: '2026-11-30', weekday: 'Monday' });
  expect(calendar.upcomingObservances).toContainEqual({ title: 'Christmas Eve', date: '2026-12-24', weekday: 'Thursday', observed: false });
  expect(advisorCalendar(new Date('2027-01-01T03:00:00Z')).tomorrow).toEqual({ date: '2027-01-01', weekday: 'Friday' });
});

it('uses substantive staff topics without embedding a private name or attachment', async () => {
  expect(conversationDescription(['Hello!', 'Can you write Instagram captions for Private Person?'])).toBe('Social copy and captions');
  const captured: AnswerRequest[] = [];
  const mock = createMockAiProvider();
  const harness = await createHarness({ ai: { ...mock, async answer(input) { captured.push(input); return mock.answer(input); } } });
  try {
    const owner = await harness.addUser('contributor');
    const peer = await harness.addUser('admin');
    const ask = (question: string, conversationId?: string) => request(harness.app).post('/api/assistant/ask')
      .auth(owner.token, { type: 'bearer' }).send({ question, conversationId });
    const hello = await ask('Hi').expect(200);
    const id = hello.body.conversationId;
    await ask('Write three Instagram captions about our holiday marketing.', id).expect(200);
    const list = () => request(harness.app).get('/api/assistant/conversations').auth(owner.token, { type: 'bearer' }).expect(200);
    const edit = (token: string, description: string | null) => request(harness.app).post(`/api/assistant/conversations/${id}/description`)
      .auth(token, { type: 'bearer' }).send({ description });
    expect((await list()).body.conversations[0]).toMatchObject({ id, description: 'Event and calendar planning', customDescription: null });
    await edit(peer.token, 'Other staff member').expect(404);
    await edit(owner.token, 'Private working subtitle').expect(200);
    await ask('What should happen next?', id).expect(200);
    expect((await list()).body.conversations[0].description).toBe('Private working subtitle');
    expect((await request(harness.app).get('/api/assistant/conversations').auth(peer.token, { type: 'bearer' })).body.conversations).toEqual([]);
    await edit(owner.token, null).expect(200);
    expect((await list()).body.conversations[0].description).toBe('Event and calendar planning');
    expect(captured[1]?.supportingContext).toContain('Observances are planning dates only');
  } finally { await harness.db.close(); }
});
