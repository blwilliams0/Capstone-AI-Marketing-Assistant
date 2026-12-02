import type { Db } from '@the-pocket/db';
import { getBrandCore, searchSections, toOrQuery } from '../knowledge/service.js';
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

type EarlierEvidence = { cited: string[]; consulted: string[]; question: string };
const followUp = /\b(?:above|earlier|previous|same|recap|summari[sz]e|continue|expand|before|did you|we (?:discussed|covered)|what you|that (?:answer|guidance|detail|strategy)|(?:are|is) (?:those|that|it))\b/i;

async function earlierApprovedSections(db: Db, tenant: string, question: string, turns: EarlierEvidence[]) {
  const versions = [...new Set([...turns].reverse().flatMap(turn => [...turn.cited, ...turn.consulted]))].slice(0, 24);
  if (!versions.length) return [];
  const continuity = followUp.test(question);
  const latest = toOrQuery(question) ?? '';
  const earlier = toOrQuery(turns.at(-1)?.question ?? '') ?? '';
  return db.query<{ sectionId: string; versionId: string; itemId: string; kind: string; title: string; heading: string; body: string; sourceNote: string | null }>(`
    SELECT "sectionId", "versionId", "itemId", kind, title, heading, body, "sourceNote" FROM (
      SELECT s.id AS "sectionId", v.id AS "versionId", i.id AS "itemId", i.kind, i.title, s.heading, s.body, v.source_note AS "sourceNote",
        input.position, ts_rank_cd(s.search, q.latest) AS rank,
        ROW_NUMBER() OVER (PARTITION BY v.id ORDER BY ts_rank_cd(s.search, q.latest) DESC,
          ts_rank_cd(s.search, q.earlier) DESC, s.position) AS best
      FROM unnest($2::uuid[]) WITH ORDINALITY AS input(id, position)
      JOIN knowledge_versions v ON v.id=input.id AND v.restaurant_id=$1 AND v.status='approved'
      JOIN knowledge_items i ON i.id=v.item_id AND i.restaurant_id=$1 AND i.retired_at IS NULL
      JOIN knowledge_sections s ON s.version_id=v.id AND s.restaurant_id=$1
      CROSS JOIN (SELECT to_tsquery('english', $3) AS latest, to_tsquery('english', $4) AS earlier) q
      WHERE (v.expires_at IS NULL OR v.expires_at>now()) AND ($5::boolean OR s.search @@ q.latest)
        AND NOT EXISTS (SELECT 1 FROM visual_standards vs WHERE vs.version_id=v.id)
    ) candidates WHERE best=1 ORDER BY rank DESC, position LIMIT 4`, [tenant, versions, latest, earlier, continuity]);
}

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
  earlierEvidence: EarlierEvidence[] = [],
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
  const earlier = await earlierApprovedSections(db, restaurantId, query, earlierEvidence);
  const present = new Set(hits.slice(0, 2).map(hit => hit.sectionId));
  const continuity = earlier.filter(hit => !included.has(hit.versionId) && !present.has(hit.sectionId)).slice(0, 3);
  const selected = new Set(continuity.map(hit => hit.sectionId));
  const ranked = [...hits.slice(0, 2), ...continuity, ...hits.slice(2).filter(hit => !selected.has(hit.sectionId))];
  let used = 0;
  let added = 0;
  for (const h of ranked) {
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
