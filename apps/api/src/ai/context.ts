import type { Db } from '@the-pocket/db';
import { getBrandCore, searchSections } from '../knowledge/service.js';
import type { AiDocument } from './provider.js';

/** Rough token estimate (about 4 characters per token for English). Used only for budgeting context. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

export interface ContextLimits {
  /** Maximum number of retrieved sections. */
  maxSections: number;
  /** Token budget for retrieved sections (the brand core has its own word cap). */
  sectionTokenBudget: number;
}

export const DEFAULT_LIMITS: ContextLimits = { maxSections: 8, sectionTokenBudget: 6000 };

const brandQueries = {
  creative: 'photography imagery framing lighting composition editorial instagram visual identity',
  copy: 'brand voice tone messaging captions editorial writing copywriting',
};
export type BrandContextPurpose = keyof typeof brandQueries;

/** The brand core only (approved, current brand rules and facts), keyed D1, D2... in a stable order. */
export async function brandCoreDocuments(db: Db, restaurantId: string): Promise<AiDocument[]> {
  const core = await getBrandCore(db, restaurantId);
  return core.entries.map((e, i) => ({
    key: `D${i + 1}`,
    title: e.title,
    itemId: e.itemId,
    text: e.sourceNote ? `${e.body}\n\n(Source: ${e.sourceNote})` : e.body,
    versionId: e.versionId,
    kind: e.kind,
    core: true,
  }));
}

/**
 * Builds the documents for one AI request:
 * 1. the brand core (approved, current brand rules and facts) - always, first, in a stable order;
 * 2. the most relevant approved sections for this question, until the token budget is used.
 * Nothing unapproved, expired, retired or from another restaurant can appear: both sources filter
 * in SQL. Keys D1, D2, ... are assigned here; the model only ever sees keys, never database IDs.
 */
export async function buildContext(
  db: Db,
  restaurantId: string,
  query: string,
  limits: ContextLimits = DEFAULT_LIMITS,
  previousQuestion?: string,
  brandPurpose?: BrandContextPurpose,
): Promise<AiDocument[]> {
  const docs = await brandCoreDocuments(db, restaurantId);
  const included = new Set(docs.map((d) => d.versionId));
  const hits = await searchSections(db, restaurantId, query, limits.maxSections * 2);
  if (hits.length < 3 && previousQuestion) {
    const fallback = await searchSections(db, restaurantId, previousQuestion, 3);
    const primary = new Set(hits.map((hit) => hit.versionId + ':' + hit.heading));
    hits.push(...fallback.filter((hit) => !primary.has(hit.versionId + ':' + hit.heading)));
  }
  if (brandPurpose) {
    // A long instruction or indirect visual request can miss a standing brand rule in free-text search.
    const search = await searchSections(db, restaurantId, brandQueries[brandPurpose], 6, ['brand_rule']);
    const primary = new Set(hits.map(hit => hit.sectionId));
    const guidance = search.filter(hit => !primary.has(hit.sectionId) && !included.has(hit.versionId)).slice(0, 2);
    hits.splice(Math.floor(limits.maxSections / 2), 0, ...guidance);
  }
  let used = 0;
  let added = 0;
  for (const h of hits) {
    if (added >= limits.maxSections) break;
    if (included.has(h.versionId)) continue; // already included in full
    const text = h.sourceNote ? `${h.body}\n\n(Source: ${h.sourceNote})` : h.body;
    const tokens = estimateTokens(text);
    if (used + tokens > limits.sectionTokenBudget) continue;
    used += tokens;
    added += 1;
    docs.push({
      key: `D${docs.length + 1}`,
      title: `${h.title} — ${h.heading}`,
      itemTitle: h.title,
      itemId: h.itemId,
      text,
      versionId: h.versionId,
      kind: h.kind,
      core: false,
    });
  }
  return docs;
}
