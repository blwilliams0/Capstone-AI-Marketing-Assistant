import type { Db } from '@the-pocket/db';
import { METRICS, reportingWindow, type ReportingWindow, type PerformanceEvidence } from '@the-pocket/shared';
import { MOCK_RESTAURANT_ID } from '../auth/authenticator.js';
import type { AuthContext } from '../types.js';
import { activityReport } from './activity.js';
import { measurements } from './measurements.js';

const sensitive = Object.entries(METRICS).filter(([, definition]) => definition[1] !== 'count').map(([metric]) => metric);

export function recentPacificWindow(now = new Date()): ReportingWindow {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  const through = `${get('year')}-${get('month')}-${get('day')}`;
  const from = new Date(Date.parse(through) - 29 * 86_400_000).toISOString().slice(0, 10);
  return { from, through };
}

export async function performanceContext(db: Db, actor: AuthContext, requested?: ReportingWindow) {
  if (!actor.capabilities.includes('analytics.view')) return null;
  const window = requested ?? recentPacificWindow();
  if (!reportingWindow.safeParse(window).success) return null;
  const [report, fetched] = await Promise.all([
    activityReport(db, actor.restaurantId, window, actor.restaurantId === MOCK_RESTAURANT_ID),
    measurements(db, actor, window, true, 25),
  ]);
  const rows = fetched.slice(0, 24);
  return {
    dependencies: rows.map(({ id, revision }) => ({ id, revision })),
    workflow: report,
    outcomes: rows.map(({ metric, kind, value, from, through, channel, audience, source, evidenceOwner, coverage, collectedOn }) => ({
      metric, definition: METRICS[metric][0], unit: METRICS[metric][1], kind, value, from, through, channel, audience, source, evidenceOwner, coverage, collectedOn,
    })),
    truncated: fetched.length > rows.length,
    missing: rows.length === 0 ? 'No eligible verified measurements in this window.' :
      'Any unlisted values are unavailable in this sample. A null value means the source did not report a value. Do not infer totals or trends from partial coverage.',
  };
}

export async function canReplayPerformance(db: Db, actor: AuthContext, conversation: string) {
  const [row] = await db.query<{ allowed: boolean }>(`
    SELECT NOT EXISTS (
      SELECT 1 FROM conversation_messages msg CROSS JOIN LATERAL jsonb_to_recordset(msg.performance_dependencies) dep(id uuid, revision integer)
      WHERE msg.conversation_id=$1 AND msg.restaurant_id=$2 AND NOT EXISTS (
        SELECT 1 FROM performance_measurements m JOIN performance_measurement_decisions d ON d.measurement_id=m.id AND d.revision=dep.revision
        WHERE m.id=dep.id AND m.restaurant_id=$2 AND d.decision='verified' AND ($3::boolean OR m.metric <> ALL($4::text[]))
          AND NOT EXISTS (SELECT 1 FROM performance_measurement_versions v WHERE v.measurement_id=m.id AND v.revision>dep.revision)
      )
    ) AS allowed`, [conversation, actor.restaurantId, actor.capabilities.includes('analytics.view_sensitive'), sensitive]);
  return row?.allowed === true;
}

/** Exact verified revisions for the authorized history view. */
export async function historyPerformanceEvidence(db: Db, actor: AuthContext, conversationId: string) {
  if (!actor.capabilities.includes('analytics.view')) return new Map<string, PerformanceEvidence[]>();
  const rows = await db.query<Omit<PerformanceEvidence, 'unit' | 'verification'> & { message: string; metric: keyof typeof METRICS }>(
    `SELECT msg.id AS message, m.metric, m.period_start::text AS "from", m.period_end::text AS "through",
       v.evidence_source AS source, v.evidence_owner AS "evidenceOwner", v.coverage
     FROM conversation_messages msg
     CROSS JOIN LATERAL jsonb_to_recordset(msg.performance_dependencies) AS dep(id uuid, revision integer)
     JOIN performance_measurements m ON m.id=dep.id AND m.restaurant_id=$2
     JOIN performance_measurement_versions v ON v.measurement_id=m.id AND v.revision=dep.revision
     JOIN performance_measurement_decisions d ON d.measurement_id=m.id AND d.revision=v.revision AND d.decision='verified'
     WHERE msg.conversation_id=$1 AND msg.restaurant_id=$2 AND ($3::boolean OR m.metric <> ALL($4::text[]))
       AND NOT EXISTS (SELECT 1 FROM performance_measurement_versions later WHERE later.measurement_id=m.id AND later.revision>v.revision)
     ORDER BY msg.seq,m.period_end DESC,m.id`,
    [conversationId, actor.restaurantId, actor.capabilities.includes('analytics.view_sensitive'), sensitive]);
  const byMessage = new Map<string, PerformanceEvidence[]>();
  for (const { message, ...row } of rows) {
    const entry = { ...row, metric: METRICS[row.metric][0], unit: METRICS[row.metric][1], verification: 'verified' as const };
    const list = byMessage.get(message) ?? [];
    list.push(entry);
    byMessage.set(message, list);
  }
  return byMessage;
}
