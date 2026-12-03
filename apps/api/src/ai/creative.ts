import { canReplayPerformance } from '../performance/context.js';
import { ownedFeedEvaluations } from '../media/feed-access.js';
import type { AuthContext } from '../types.js';
import type { Db } from '@the-pocket/db';
import { canReplayDocumentHistory } from '../documents/routes.js';
import { visibleAsset } from '../media/collections.js';
import { canReplayPersonalHistory } from './conversation-recall.js';
import { authorizedReferenceVersions } from '../media/standards.js';

type EventKind = 'review' | 'recommendation' | 'derivative';

export async function ownsConversation(db: Db, actor: AuthContext, id: string) {
  return Boolean((await db.query('SELECT 1 FROM conversations WHERE id = $1 AND restaurant_id = $2 AND user_id = $3 AND deleted_at IS NULL',
    [id, actor.restaurantId, actor.userId])).length);
}

export async function recordCreativeEvent(db: Db, actor: AuthContext, id: string, kind: EventKind,
  assetIds: string[], payload: object, referenceVersions: string[] = [], liveReferences = false, knowledgeDependencies: string[] = []) {
  const [event] = await db.query<{ id: string }>(`INSERT INTO conversation_creative_events
    (conversation_id, restaurant_id, user_id, kind, asset_ids, payload, reference_versions, live_references, knowledge_dependencies)
    VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9) RETURNING id`,
  [id, actor.restaurantId, actor.userId, kind, assetIds, JSON.stringify(payload), referenceVersions, liveReferences, knowledgeDependencies]);
  return event!.id;
}

export async function canReplayKnowledge(db: Db, actor: AuthContext, conversationId: string) {
  const [result] = await db.query<{ allowed: boolean }>(`
    SELECT NOT EXISTS (
      SELECT 1 FROM (
        SELECT unnest(knowledge_dependencies) AS id FROM conversation_messages
        WHERE conversation_id = $1 AND restaurant_id = $2
        UNION
        SELECT unnest(knowledge_dependencies) AS id FROM conversation_creative_events
        WHERE conversation_id = $1 AND restaurant_id = $2 AND user_id = $3
      ) AS dependency
      WHERE NOT EXISTS (
        SELECT 1 FROM knowledge_versions v JOIN knowledge_items i ON i.id = v.item_id AND i.restaurant_id = v.restaurant_id
        WHERE v.id = dependency.id AND v.restaurant_id = $2 AND v.status = 'approved' AND i.retired_at IS NULL
          AND (v.expires_at IS NULL OR v.expires_at > now())
      )
    ) AS allowed`, [conversationId, actor.restaurantId, actor.userId]);
  return result?.allowed === true;
}

export async function creativeContext(db: Db, actor: AuthContext, id: string) {
  if (!await ownsConversation(db, actor, id)) return { events: [], replay: false, withheld: ['conversation access'] };
  const [feed] = await db.query<{ id: string | null }>(
    'SELECT feed_evaluation_id AS id FROM conversations WHERE restaurant_id=$1 AND user_id=$2 AND id=$3', [actor.restaurantId, actor.userId, id]);
  const feedAllowed = feed && (!feed.id || (await ownedFeedEvaluations(db, actor, feed.id)).length > 0);
  const [documentsAllowed, knowledgeAllowed, performanceAllowed, photosAllowed, personalHistoryAllowed] = await Promise.all([
    canReplayDocumentHistory(db, actor.restaurantId, actor.userId, id),
    canReplayKnowledge(db, actor, id),
    canReplayPerformance(db, actor, id),
    db.query<{ allowed: boolean }>(`SELECT NOT EXISTS (
      SELECT 1 FROM conversation_messages m CROSS JOIN LATERAL unnest(m.photo_dependencies) AS subject(id)
      WHERE m.conversation_id=$4 AND m.restaurant_id=$1
        AND (NOT $5::boolean OR NOT EXISTS (SELECT 1 FROM visual_assets a WHERE a.id=subject.id AND ${visibleAsset}))
    ) AS allowed`, [actor.restaurantId, actor.userId, actor.role === 'admin', id, actor.capabilities.includes('content.draft')]),
    canReplayPersonalHistory(db, actor, id),
  ]);
  const events = await db.query<{ id: string; kind: EventKind; assetIds: string[]; payload: unknown;
    references: string[]; live: boolean; visible: boolean; createdAt: string }>(`
    SELECT e.id, e.kind, e.asset_ids AS "assetIds",
      CASE WHEN row_number() OVER (ORDER BY e.created_at DESC, e.id DESC) <= 30 THEN e.payload END AS payload,
      e.reference_versions AS "references",
      e.live_references AS live, e.created_at AS "createdAt",
      NOT EXISTS (SELECT 1 FROM unnest(e.asset_ids) subject(id) WHERE NOT EXISTS (
        SELECT 1 FROM visual_assets a WHERE a.id = subject.id AND ${visibleAsset}
      )) AS visible
    FROM conversation_creative_events e WHERE e.restaurant_id=$1 AND e.user_id=$2 AND e.conversation_id=$4
    ORDER BY e.created_at DESC, e.id DESC`, [actor.restaurantId, actor.userId, actor.role === 'admin', id]);
  const versions = [...new Set(events.flatMap((event) => event.references))];
  const [eligible, consented] = versions.length
    ? await Promise.all([authorizedReferenceVersions(db, actor, versions, false), authorizedReferenceVersions(db, actor, versions, true)])
    : [new Set<string>(), new Set<string>()];
  const authorized = events.filter((event) => actor.capabilities.includes('content.draft') && event.visible
    && event.references.every((version) => (event.live ? consented : eligible).has(version)));
  const withheld = [!feedAllowed && 'linked feed evaluation', !documentsAllowed && 'private document evidence',
    !knowledgeAllowed && 'an earlier-approved knowledge version', !performanceAllowed && 'performance evidence',
    !personalHistoryAllowed && 'an earlier private conversation',
    (photosAllowed[0]?.allowed !== true || authorized.length !== events.length) && 'private photo evidence or creative findings'].filter(Boolean);
  const replay = withheld.length === 0;
  return {
    replay,
    withheld,
    events: authorized.filter((event) => event.payload && (event.kind === 'derivative' || replay))
      .map(({ id: eventId, kind, assetIds, payload, createdAt }) => ({ id: eventId, kind, assetIds, payload, createdAt })),
  };
}

const terms = (value: string) => new Set(value.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);

export function relevantCreativeEvents(events: Awaited<ReturnType<typeof creativeContext>>['events'],
  question: string, assetIds: string[] = [], limit = 5) {
  const query = terms(question);
  return events.map((event, index) => {
    const excerpt = JSON.stringify(event).slice(0, 1200);
    const overlap = [...terms(excerpt)].filter((word) => query.has(word)).length;
    const sameAsset = event.assetIds.some((id) => assetIds.includes(id));
    return { excerpt, index, score: overlap + (sameAsset ? 10 : 0) };
  }).sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit).sort((a, b) => b.index - a.index).map(({ excerpt }) => excerpt);
}

export async function relevantTurns(db: Db, id: string, question: string, withEvidence = false) {
  const messages = await db.query<{ role: string; content: string; response_completion?: 'complete' | 'truncated' | 'refused' | null;
    knowledge_dependencies?: string[]; sources?: { versionId: string }[] }>(
    `SELECT role, content${withEvidence ? ', response_completion, knowledge_dependencies, sources' : ''}
      FROM conversation_messages WHERE conversation_id = $1 ORDER BY seq DESC LIMIT 60`, [id]);
  const ordered = messages.reverse();
  const turns = ordered.flatMap((message, index) => message.role === 'user' && ordered[index + 1]?.role === 'assistant'
    ? [{ question: message.content.slice(0, 1600), answer: ordered[index + 1]!.content.slice(0, 2000),
      ...(withEvidence && { evidence: {
        completion: ordered[index + 1]!.response_completion ?? 'unknown', excerpt: ordered[index + 1]!.content.length > 2000,
        cited: (ordered[index + 1]!.sources ?? []).map(source => source.versionId),
        consulted: ordered[index + 1]!.knowledge_dependencies ?? [],
      } }) }] : []);
  const query = terms(question);
  const older = turns.slice(0, -3).map((turn, index) => ({
    turn, index, score: [...terms(turn.question)].filter((word) => query.has(word)).length,
  })).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score || b.index - a.index)
    .slice(0, 2).sort((a, b) => a.index - b.index).map(({ turn }) => turn);
  return [...older, ...turns.slice(-3)];
}
