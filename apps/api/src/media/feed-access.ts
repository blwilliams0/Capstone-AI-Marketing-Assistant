import type { Db } from '@the-pocket/db';
import type { SavedFeedEvaluation } from '@the-pocket/shared';
import type { AuthContext } from '../types.js';
import { visibleAsset } from './collections.js';
import { authorizedReferenceVersions } from './standards.js';
import { readFeedBaseline } from './feed-baseline.js';

export async function ownedFeedEvaluations(db: Db, actor: AuthContext, id?: string) {
  if (!actor.capabilities.includes('content.draft')) return [];
  const rows = await db.query<SavedFeedEvaluation & { references: string[]; standards: string[]; currentRevision: number | null }>(`
    SELECT e.id, e.layout_id AS "layoutId", e.layout_revision AS "layoutRevision",
      e.baseline_revision AS "baselineRevision", e.photos, e.result, e.provider,
      e.excluded_positions AS excluded, e.formal_photos AS "formalPhotos", e.reference_versions AS "references", e.visual_standards AS standards,
      c.revision AS "currentRevision", e.created_at AS "createdAt"
    FROM feed_evaluations e LEFT JOIN visual_collections c ON c.id=e.layout_id
    WHERE e.restaurant_id=$1 AND e.user_id=$2 AND ($4::uuid IS NULL OR e.id=$4)
      AND (e.layout_id IS NULL OR (c.archived_at IS NULL AND
        (c.owner_id=$2 OR c.visibility='team' OR (c.visibility='management' AND $3::boolean))))
      AND NOT EXISTS (SELECT 1 FROM unnest(e.knowledge_dependencies) AS source(id) WHERE NOT EXISTS (
        SELECT 1 FROM knowledge_versions v JOIN knowledge_items i ON i.id = v.item_id AND i.restaurant_id = v.restaurant_id
        WHERE v.id = source.id AND v.restaurant_id = e.restaurant_id AND v.status = 'approved' AND i.retired_at IS NULL
          AND (v.expires_at IS NULL OR v.expires_at > now())
      ))
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(e.formal_photos) item
        WHERE NOT $5::boolean OR NOT EXISTS (SELECT 1 FROM post_records r
          WHERE r.restaurant_id=$1 AND r.item_id=(item->>'postId')::uuid AND r.content_version_id=(item->>'versionId')::uuid))
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(e.photos) item
        WHERE NOT EXISTS (SELECT 1 FROM visual_assets a WHERE a.id=(item->>'assetId')::uuid AND ${visibleAsset}))
    ORDER BY e.created_at DESC,e.id LIMIT 25`, [actor.restaurantId, actor.userId, actor.role === 'admin', id ?? null, actor.capabilities.includes('content.view')]);
  if (!rows.length) return [];
  const baseline = await readFeedBaseline(db, actor.restaurantId);
  const versions = [...new Set(rows.flatMap((row) => [...row.references, ...row.standards]))];
  const [practice, live] = versions.length ? await Promise.all([
    authorizedReferenceVersions(db, actor, versions, false),
    authorizedReferenceVersions(db, actor, versions, true),
  ]) : [new Set<string>(), new Set<string>()];
  const presets = versions.length ? new Set((await db.query<{ id: string }>(`SELECT v.id
    FROM visual_standards s JOIN knowledge_versions v ON v.id=s.version_id JOIN knowledge_items i ON i.id=v.item_id
    WHERE s.restaurant_id=$1 AND s.kind='preset' AND v.id=ANY($2::uuid[]) AND v.status='approved'
      AND i.retired_at IS NULL AND (v.expires_at IS NULL OR v.expires_at>now())`, [actor.restaurantId, versions])).map(({ id }) => id)) : new Set<string>();
  return rows.filter((row) => row.standards.every((version) => presets.has(version) || practice.has(version))
    && row.references.every((version) => (row.provider === 'mock' ? practice : live).has(version))
    && row.photos.every((photo) => photo.source !== 'baseline' || row.baselineRevision !== baseline.revision
      || baseline.items.some((item) => item?.assetId === photo.assetId)))
    .map(({ currentRevision, references: _references, standards: _standards, ...row }) => ({
      ...row, outdated: row.layoutId !== null && currentRevision !== row.layoutRevision
        || row.baselineRevision != null && row.baselineRevision !== baseline.revision,
    }));
}
