// Fixed vocabulary prevents private names, filenames and revoked evidence from
// entering automatically generated descriptions. The employee request selects topics.
const topics: [RegExp, string][] = [
  [/\b(metrics|performance|reservations|measurements|reporting|kpis?)\b/i, 'Performance and business measurements'],
  [/\b(photo(?:graph)?s?|crop|presets?|exposure|lighting|color adjustments)\b/i, 'Photo editing and visual direction'],
  [/\b(feed|grid|arrangement)\b/i, 'Feed planning and arrangement'],
  [/\b(calendar|schedule|reminders?|holiday|events?)\b/i, 'Event and calendar planning'],
  [/\b(menu|dish|dishes|ingredients?)\b/i, 'Menu-based marketing and copy'],
  [/\b(captions?|instagram|facebook|copy|write)\b/i, 'Social copy and captions'],
  [/\b(plan|campaign|strategy|priorities|marketing)\b/i, 'Marketing plans and priorities'],
  [/\b(approved|brand|knowledge|guidance|standards?)\b/i, 'Brand guidance and questions'],
];

export function conversationDescription(questions: string[]) {
  for (const question of questions) {
    const match = topics.find(([pattern]) => pattern.test(question));
    if (match) return match[1];
  }
  return 'General Advisor conversation';
}
