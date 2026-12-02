import { createHash, randomUUID } from 'node:crypto';
import { knowledgeSuggestionSchema, type AdvisorKnowledgeSuggestion, type DocumentBlock, type SaveAdvisorKnowledge } from '@the-pocket/shared';
import type { Db } from '@the-pocket/db';
import { z } from 'zod';
import { createItemTx, proposeVersionTx } from '../knowledge/service.js';
import { recordAudit } from '../audit.js';
import { isCasual, topicWords } from './conversation-recall.js';
import type { AuthContext } from '../types.js';

const start = '<knowledge-proposals>';
const wire = z.array(knowledgeSuggestionSchema).min(1).max(3);
const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();
const matches = (blocks: DocumentBlock[], location: string, quote: string) => blocks.some((block) =>
  block.location === location && block.location !== 'Extraction note' && normalize(block.text).includes(normalize(quote)));

export const KNOWLEDGE_SUGGESTION_GUIDANCE = `For a concrete organizational change reported by the employee, offer to prepare a pending Brand Studio proposal. For an explicit request to identify organizational changes in attached documents, propose individual supported additions or corrections. Never suggest saving casual conversation, hypotheticals, personal preferences, or private guest or employee details. Do not treat a working attachment as authority. The employee's explicit Save creates a saved proposal awaiting review. Management approval is a separate action. Use supplied proposal status and do not offer the same update again unless staff ask for a revision or reconsideration. If asked about a specific earlier submission and no matching workflow status is supplied, say you could not verify its status. Do not infer its status from narrative history. Never infer that a suggestion was saved. When offering a proposal, append one ${start} JSON array </knowledge-proposals> after the complete conversational answer, no Markdown fence. Supply at most three objects with title, kind (fact, strategy, brand_rule or reference), and complete body. For document claims include evidence with attachment (number), location and a short exact quote from that document block. Do not include unrelated findings.`;

type ProposalState = { title: string; kind: string; body: string; status: string };
type OwnedProposal = ProposalState & { id: string };
const proposalStatus = `CASE WHEN v.status='rejected' THEN 'rejected'
  WHEN v.status='superseded' THEN 'superseded'
  WHEN i.retired_at IS NOT NULL OR v.expires_at<=now() THEN 'closed'
  WHEN v.status='approved' THEN 'approved version' ELSE 'saved, awaiting management review' END`;
const proposalWords = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu));

export async function advisorProposalState(db: Db, actor: AuthContext, conversationId: string, dismissed: string[]) {
  return db.query<ProposalState>(`
    WITH owned AS (SELECT id FROM conversations WHERE id=$1 AND restaurant_id=$2 AND user_id=$3 AND deleted_at IS NULL),
    drafts AS (
      SELECT candidate->>'submissionId' AS id, candidate->>'title' AS title, candidate->>'kind' AS kind, candidate->>'body' AS body, m.created_at
      FROM (SELECT knowledge_suggestions, created_at FROM conversation_messages WHERE conversation_id=(SELECT id FROM owned)
        AND restaurant_id=$2 AND knowledge_suggestions IS NOT NULL ORDER BY seq DESC LIMIT 8) m
      CROSS JOIN LATERAL jsonb_array_elements(m.knowledge_suggestions) AS candidate
    ), shares AS (
      SELECT a.details->>'submissionId' AS id, i.title, i.kind, v.body, a.created_at,
        ${proposalStatus} AS status
      FROM audit_events a JOIN knowledge_versions v ON v.id::text=a.target_id AND v.restaurant_id=$2
      JOIN knowledge_items i ON i.id=v.item_id AND i.restaurant_id=$2
      WHERE a.restaurant_id=$2 AND a.actor_user_id=$3 AND a.action='knowledge.advisor_shared'
        AND (a.details->>'conversationId'=(SELECT id::text FROM owned) OR a.details->>'submissionId' IN (SELECT id FROM drafts))
      ORDER BY a.created_at DESC LIMIT 8
    ) SELECT left(title, 200) AS title,kind,left(body, 4500) AS body,status FROM (
      SELECT shares.title, shares.kind, shares.body, shares.created_at, shares.status FROM shares
      UNION ALL SELECT title,kind,body,created_at,CASE WHEN id=ANY($4::text[]) THEN 'dismissed' ELSE 'suggested, unsaved' END
        FROM drafts WHERE NOT EXISTS (SELECT 1 FROM shares WHERE shares.id=drafts.id)
    ) states ORDER BY created_at DESC LIMIT 8`, [conversationId, actor.restaurantId, actor.userId, dismissed]);
}

export async function ownedProposalHistory(db: Db, actor: AuthContext) {
  return db.query<OwnedProposal>(`
    SELECT a.details->>'submissionId' AS id, i.title, i.kind, left(v.body, 4500) AS body, ${proposalStatus} AS status
    FROM (
      SELECT details,target_id,created_at FROM audit_events WHERE restaurant_id=$1 AND actor_user_id=$2
        AND action='knowledge.advisor_shared' ORDER BY created_at DESC LIMIT 60
    ) a
    JOIN knowledge_versions v ON v.id::text=a.target_id AND v.restaurant_id=$1
    JOIN knowledge_items i ON i.id=v.item_id AND i.restaurant_id=$1
    ORDER BY a.created_at DESC, v.id`, [actor.restaurantId, actor.userId]);
}

export function relevantOwnedProposals(states: ProposalState[], question: string) {
  const statusIntent = /\b(?:status|submitted|awaiting|pending|did (?:you|i)|what happened|how is|is (?:my|the|that))\b/i.test(question);
  const proposalTopic = /\b(?:proposal|proposals|(?:pricing|brand|knowledge) update|(?:i|we) submitted)\b/i.test(question);
  const generic = statusIntent && proposalTopic && /\b(?:my|i|our|we|earlier|previous|that)\b/i.test(question);
  const terms = topicWords(question);
  const scored = states.map(state => {
    const title = topicWords(state.title);
    const body = topicWords(state.body);
    return { state, titleOverlap: [...terms].filter(term => title.has(term)).length, overlap: [...terms].filter(term => title.has(term) || body.has(term)).length };
  }).sort((a, b) => b.titleOverlap - a.titleOverlap || b.overlap - a.overlap);
  const named = scored.filter(row => row.titleOverlap >= 2 || (row.overlap >= 2 && (statusIntent || proposalTopic)));
  const genericTerms = topicWords('status proposals submitted submission awaiting pending saved save approved approve rejected closed superseded management review update knowledge brand pricing earlier previous happened how did about change check find look latest recent tell');
  if (named.length) return named.slice(0, 3).map(({ state }) => state);
  return generic && ![...terms].some(term => !genericTerms.has(term)) ? states.slice(0, 3) : [];
}

export function narrowProposalState(states: ProposalState[], question: string) {
  if (!states.length || isCasual(question)) return [];
  const generic = /\b(?:proposal|save[ds]?|approv(?:e|ed|al)|review|dismissed|same update|that change)\b/i.test(question);
  const terms = proposalWords(question);
  return states.filter(state => generic || [...proposalWords(state.title)].some(word => terms.has(word))).slice(0, 3);
}

export function avoidRepeatedSuggestions(drafts: AdvisorKnowledgeSuggestion[], states: ProposalState[], question: string) {
  if (/\b(?:revise|reconsider|replacement|new version|correct|amend|instead)\b/i.test(question)) return { drafts };
  const normalizeTitle = (title: string) => [...proposalWords(title)].join(' ');
  const matchesEarlier = (draft: AdvisorKnowledgeSuggestion) => states.find(state => {
    if (state.kind !== draft.kind) return false;
    if (normalize(state.body).toLowerCase() === normalize(draft.body).toLowerCase()) return true;
    const quantity = (body: string) => (body.match(/\d+(?:[.,:]\d+)?/g) ?? []).join('|');
    const polarity = (body: string) => /\b(?:no|not|never|without|unavailable|prohibited|cannot|forbidden)\b/i.test(body);
    // Wording overlap is unsafe when times, amounts or permission statements differ.
    if (quantity(state.body) !== quantity(draft.body) || polarity(state.body) !== polarity(draft.body)) return false;
    const earlier = proposalWords(state.body);
    const next = proposalWords(draft.body);
    const sameTitle = normalizeTitle(draft.title) && normalizeTitle(state.title) === normalizeTitle(draft.title);
    const overlap = [...next].filter(word => earlier.has(word)).length;
    return overlap >= 4 && overlap / Math.max(earlier.size, next.size) >= (sameTitle ? .65 : .8);
  });
  const distinct = drafts.filter(draft => !matchesEarlier(draft));
  return { drafts: distinct, duplicate: drafts.length && !distinct.length ? matchesEarlier(drafts[0]!) : undefined };
}

export function unpackKnowledgeSuggestions(text: string, allowed: boolean, files: { id?: string; name: string; excerpts: DocumentBlock[] }[], requireEvidence: boolean) {
  const at = text.indexOf(start);
  if (at < 0) return { text, suggestions: [] as AdvisorKnowledgeSuggestion[] };
  const visible = text.slice(0, at).trimEnd();
  const end = text.indexOf('</knowledge-proposals>', at + start.length);
  if (!allowed || end < 0 || end - at > 18_000) return { text: visible, suggestions: [] };
  let out: unknown;
  try { out = JSON.parse(text.slice(at + start.length, end)); } catch { return { text: visible, suggestions: [] }; }
  const parsed = wire.safeParse(out);
  if (!parsed.success) return { text: visible, suggestions: [] };
  const suggestions = parsed.data.flatMap(({ evidence, ...draft }): AdvisorKnowledgeSuggestion[] => {
    if (!evidence) return requireEvidence ? [] : [{ ...draft, submissionId: randomUUID() }];
    const file = files[evidence.attachment - 1];
    if (!file?.id || !matches(file.excerpts, evidence.location, evidence.quote)) return [];
    return [{ ...draft, submissionId: randomUUID(), evidence: { documentId: file.id, name: file.name, location: evidence.location, quote: evidence.quote } }];
  });
  return { text: visible, suggestions };
}

export async function saveAdvisorKnowledge(db: Db, actor: AuthContext, input: SaveAdvisorKnowledge, requestId?: string) {
  return db.transaction(async (tx) => {
    const [membership] = await tx.query(`SELECT id FROM memberships WHERE user_id=$1 AND restaurant_id=$2 AND status='active'
      AND role IN ('admin','approver','contributor') FOR UPDATE`, [actor.userId, actor.restaurantId]);
    if (!membership) return 'not_found' as const;
    const [previous] = await tx.query<{ itemId: string; versionId: string }>(`SELECT details->>'itemId' AS "itemId", target_id AS "versionId"
      FROM audit_events WHERE restaurant_id=$1 AND actor_user_id=$2 AND action='knowledge.advisor_shared' AND details->>'submissionId'=$3`,
    [actor.restaurantId, actor.userId, input.submissionId]);
    if (previous) return previous;
    if (input.conversationId && !(await tx.query('SELECT 1 FROM conversations WHERE id=$1 AND restaurant_id=$2 AND user_id=$3 AND deleted_at IS NULL',
      [input.conversationId, actor.restaurantId, actor.userId])).length) return 'not_found' as const;
    let sourceNote = input.sourceNote;
    let evidence: { documentId: string; location: string; extractSha256: string } | undefined;
    if (input.evidence) {
      const { documentId, location, quote } = input.evidence;
      const [document] = await tx.query<{ name: string; blocks: DocumentBlock[]; createdAt: string }>(`SELECT d.name,d.blocks,d.created_at::text AS "createdAt"
        FROM advisor_documents d JOIN conversations c ON c.id=d.conversation_id AND c.restaurant_id=d.restaurant_id AND c.user_id=d.owner_id
        WHERE d.id=$1 AND d.restaurant_id=$2 AND d.owner_id=$3 AND d.expires_at>now() AND d.deleted_at IS NULL AND d.removed_at IS NULL
          AND c.deleted_at IS NULL AND ($4::uuid IS NULL OR d.conversation_id=$4)
        FOR UPDATE OF d`, [documentId, actor.restaurantId, actor.userId, input.conversationId ?? null]);
      if (!document?.blocks || !matches(document.blocks, location, quote)) return 'evidence_unavailable' as const;
      evidence = { documentId, location, extractSha256: createHash('sha256').update(JSON.stringify(document.blocks)).digest('hex') };
      sourceNote = [`Staff shared from ${document.name}, ${location} (uploaded ${document.createdAt.slice(0, 10)})`, sourceNote].filter(Boolean).join('. ').slice(0, 500);
    }
    const content = { body: input.body, expiresAt: input.expiresAt, sourceNote: sourceNote || 'Shared explicitly by staff in AI Advisor.' };
    let saved: { itemId: string; versionId: string };
    if (input.target) {
      const { itemId, approvedVersionId } = input.target;
      const [item] = await tx.query<{ kind: string }>('SELECT kind FROM knowledge_items WHERE id=$1 AND restaurant_id=$2 FOR UPDATE', [itemId, actor.restaurantId]);
      if (!item || item.kind !== input.kind) return 'not_found' as const;
      const [current] = await tx.query<{ id: string }>("SELECT id FROM knowledge_versions WHERE item_id=$1 AND status='approved'", [itemId]);
      if ((current?.id ?? null) !== approvedVersionId) return 'version_changed' as const;
      const revision = await proposeVersionTx(tx, actor, itemId, content, requestId);
      if (typeof revision === 'string') return revision;
      saved = { itemId, versionId: revision.versionId };
    } else {
      saved = await createItemTx(tx, actor, { ...content, kind: input.kind, title: input.title, inBrandCore: false }, requestId);
    }
    await recordAudit(tx, { restaurantId: actor.restaurantId, actorUserId: actor.userId, action: 'knowledge.advisor_shared',
      targetType: 'knowledge_version', targetId: saved.versionId, requestId,
      details: { itemId: saved.itemId, submissionId: input.submissionId, conversationId: input.conversationId, evidence } });
    return saved;
  });
}
