export function answerAllocation(question: string, options: { strategy: boolean; mixed: boolean; performance: boolean }) {
  const request = question.toLowerCase().replace(/[–—-]/g, ' ');
  const multiCount = /\b(?:[2-9]|\d{2,}|two|three|four|five|six|seven|eight|nine|ten|several|multiple)\s+(?:(?:distinct|different|related|short|instagram|social|marketing)\s+){0,4}(?:captions?|recommendations?|questions?|options?|drafts?|versions?|ideas?|weeks?)\b/;
  const workPlan = /\b(?:strategy|campaign|plan|assessment|audit)\b/.test(request)
    && /\b(?:develop|build|design|create|draft|detailed|comprehensive|include|recommend)\b/.test(request)
    && /\b(?:weeks?|channels?|actions?|content|measure|deliverables?|brand|audiences?)\b/.test(request);
  const topics = [/\b(?:brand|positioning|distinctive|identity)\b/, /\b(?:audience|guests|reach|visitors)\b/,
    /\b(?:events?|bookings?|reservations?)\b/, /\b(?:measure|metrics|success)\b/, /\b(?:caption|copy|post)\w*\b/,
    /\b(?:verif\w*|confirm\w*|prices?|capacity|seating|menu)\b/];
  const combinesTopics = /\b(?:and|including|include|cover(?:ing)?|with)\b/.test(request)
    && topics.filter((pattern) => pattern.test(request)).length >= 3;
  const numbered = (question.match(/(?:^|\n)\s*\d+[.)]\s+/g)?.length ?? 0) >= 2;
  const evidenceTier = options.mixed || options.performance || numbered;
  const complex = !evidenceTier && (multiCount.test(request) || workPlan || combinesTopics);
  const evaluationMaxTokens = complex ? 5200 : evidenceTier ? 3600
    : options.strategy ? 2400 : undefined;
  const trivial = /^(?:hi|hello|hey|ok(?:ay)?|thanks|thank you|no)[!.?,]*$/i.test(question);
  return { evaluationMaxTokens, productionMaxTokens: complex ? 6500 : undefined,
    effort: (trivial || options.performance ? 'low' : 'medium') as 'low' | 'medium' } as const;
}
