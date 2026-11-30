import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultAdvisorPreference } from '@the-pocket/shared';
import { advisorSuggestions, conversationLabel } from './conversationPresentation.ts';

test('conversation names use Pacific submission time, with a year for older chats', () => {
  const now = new Date('2026-12-10T17:00:00Z');
  assert.equal(conversationLabel('2026-11-30T00:18:00Z', now), 'Nov 29 · 4:18 PM');
  assert.equal(conversationLabel('2026-12-02T18:05:00Z', now), 'Dec 2 · 10:05 AM');
  assert.equal(conversationLabel('2025-12-09T03:42:00Z', now), 'Dec 8, 2025 · 7:42 PM');
});

test('prompt suggestions stay stable within a topic and obey role and preference gates', () => {
  const forDay = (text, canDraft, preference) => advisorSuggestions(text, canDraft, preference, '2026-11-29');
  assert.deepEqual(forDay('wine list', true), forDay('wine list tonight', true));
  assert.equal(forDay('wine list', true)[0].key, 'wine');
  assert.ok(!forDay('photo ideas', false).some(({ key }) => key === 'photo'));
  const preference = { ...defaultAdvisorPreference, workflow: 'photography' };
  assert.deepEqual(forDay('a new idea', true, preference), forDay('a new idea', true));
  assert.equal(forDay('a new idea', true, { ...preference, enabled: true })[0].key, 'photo');
});
