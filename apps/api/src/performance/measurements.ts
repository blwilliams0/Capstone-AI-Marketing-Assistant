import type { Db } from '@the-pocket/db';
import { METRICS, type KpiRecord, type ReportingWindow } from '@the-pocket/shared';
import type { AuthContext } from '../types.js';

export async function measurements(db: Db, actor: AuthContext, window: ReportingWindow, verified: boolean, limit = 500) {
  return db.query<KpiRecord & { editable: boolean }>(`
    SELECT m.id, m.metric, m.kind, m.period_start::text AS "from", m.period_end::text AS "through",
      m.channel, m.audience, v.revision, v.value::float8 AS value, v.collected_on::text AS "collectedOn",
      v.evidence_source AS source, v.evidence_owner AS "evidenceOwner", v.coverage,
      CASE WHEN $4::boolean OR first.recorded_by=$8 THEN v.notes ELSE '' END AS notes,
      ($4::boolean OR first.recorded_by=$8) AS editable,
      v.recorded_at AS "recordedAt", d.decided_at AS "decidedAt", coalesce(d.decision,'pending') AS verification
    FROM performance_measurements m
    JOIN LATERAL (SELECT * FROM performance_measurement_versions WHERE measurement_id = m.id ORDER BY revision DESC LIMIT 1) v ON true
    JOIN performance_measurement_versions first ON first.measurement_id=m.id AND first.revision=1
    LEFT JOIN performance_measurement_decisions d ON d.measurement_id = m.id AND d.revision = v.revision
    WHERE m.restaurant_id = $1 AND m.period_start <= $3::date AND m.period_end >= $2::date
      AND ($4::boolean OR m.metric <> ALL($6::text[]))
      AND (d.decision = 'verified' OR (NOT $5::boolean AND ($4::boolean OR first.recorded_by=$8)))
    ORDER BY m.period_end DESC, m.id LIMIT $7`, [
    actor.restaurantId, window.from, window.through, actor.capabilities.includes('analytics.view_sensitive'),
    verified, Object.entries(METRICS).filter(([, definition]) => definition[1] !== 'count').map(([metric]) => metric), limit, actor.userId,
  ]);
}

export const canInspectMetric = (actor: AuthContext, metric: keyof typeof METRICS) =>
  METRICS[metric]?.[1] === 'count' || actor.capabilities.includes('analytics.view_sensitive');

export const validValue = (metric: keyof typeof METRICS, value: number | null) =>
  value === null || (METRICS[metric][1] === 'count' ? Number.isInteger(value) : Number(value.toFixed(4)) === value);
