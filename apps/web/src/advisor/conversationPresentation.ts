import { addCalendarDays, marketingOccasions, pacificDay, type AdvisorPreference } from '@the-pocket/shared';

const dateOptions = { timeZone: 'America/Los_Angeles' } as const;
const year = new Intl.DateTimeFormat('en-US', { ...dateOptions, year: 'numeric' });
const monthDay = new Intl.DateTimeFormat('en-US', { ...dateOptions, month: 'short', day: 'numeric' });
const clock = new Intl.DateTimeFormat('en-US', { ...dateOptions, hour: 'numeric', minute: '2-digit', hour12: true });

export function conversationLabel(value: string, now = new Date()) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Conversation';
  const older = year.format(date) !== year.format(now);
  return `${monthDay.format(date)}${older ? `, ${year.format(date)}` : ''} · ${clock.format(date).replace(/\s/g, ' ')}`;
}

const suggestions = {
  photo: { chip: 'Review a photo', prompt: 'What would make my photo more useful for marketing?' },
  wine: { chip: 'Tell a wine story', prompt: 'Give me three ideas for telling a wine story without assuming which bottles are available.' },
  caption: { chip: 'Draft a short caption', prompt: 'Draft a concise social caption using only details I can verify.' },
  planning: { chip: 'Plan the week', prompt: 'What should we promote this week for locals?' },
  patio: { chip: 'Describe the Pergola', prompt: 'How should we describe the Pergola to visitors using approved details?' },
  sources: { chip: 'Check approved sources', prompt: 'Which approved sources should I check before drafting this?' },
};
type SuggestionKey = keyof typeof suggestions;

export function advisorSuggestions(text: string, canDraft: boolean, preference?: AdvisorPreference, today = pacificDay(new Date())) {
  const words = text.toLowerCase();
  const preferred = preference?.enabled ? preference : undefined;
  const contextual: SuggestionKey[] = [];
  if (/\b(wine|cocktail|beverage)/.test(words)) contextual.push('wine');
  if (/\b(photo|image|lighting|feed)/.test(words) || preferred?.workflow === 'photography') contextual.push('photo');
  if (/\b(pergola|patio|courtyard|visitor|tourist)/.test(words)) contextual.push('patio');
  if (/\b(caption|post|instagram|short)/.test(words) || preferred?.detail === 'brief' || preferred?.workflow === 'writing') contextual.push('caption');
  const occasion = marketingOccasions(addCalendarDays(today, 1), addCalendarDays(today, 10)).find(({ observed }) => !observed);
  const ranked = [...new Set<SuggestionKey>([...contextual, 'planning', 'caption', 'patio', 'sources', 'photo'])]
    .filter((kind) => canDraft || kind !== 'photo').slice(0, occasion ? 3 : 4).map((key) => ({ ...suggestions[key], key }));
  return occasion ? [...ranked, { key: 'occasion', chip: `Plan for ${occasion.title}`,
    prompt: `Suggest a marketing idea for ${occasion.title} based on approved restaurant information.` }] : ranked;
}
