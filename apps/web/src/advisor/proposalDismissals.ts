const storageKey = (conversationId: string) => `pocket.advisor.dismissed.${conversationId}`;

export function readDismissedProposals(conversationId?: string): string[] {
  if (!conversationId) return [];
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(storageKey(conversationId)) ?? '[]');
    return Array.isArray(saved) ? saved.filter(id => typeof id === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)).slice(-12) : [];
  } catch { return []; }
}

export function rememberDismissedProposal(conversationId: string | undefined, id: string) {
  if (!conversationId) return;
  try {
    const ids = new Set([...readDismissedProposals(conversationId), id]);
    sessionStorage.setItem(storageKey(conversationId), JSON.stringify([...ids].slice(-12)));
  } catch { /* The card can still be dismissed for this view. */ }
}
