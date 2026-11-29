import type { Db } from '@the-pocket/db';
import { METRICS, reportingWindow, type ReportingWindow } from '@the-pocket/shared';
import { MOCK_RESTAURANT_ID } from '../auth/authenticator.js';
import type { AuthContext } from '../types.js';
import { activityReport } from './activity.js';
import { measurements } from './measurements.js';

const sensitive = Object.entries(METRICS).filter(([, definition]) => definition[1] !== 'count').map(([metric]) => metric);

export function pacificDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(date).filter(({ type }) => type !== 'literal').reduce<Record<string, string>>((parts, part) => ({
      ...parts, [part.type]: part.value,
    }), {});
}

export async function performanceContext(db: Db, actor: AuthContext, requested?: ReportingWindow) {
  if (!actor.capabilities.includes('analytics.view')) return null;
  const now = new Date();
  const date = (value: Date) => {
    const { year, month, day } = pacificDate(value);
    return `${year}-${month}-${day}`;
  };
  const window = requested ?? { from: date(new Date(now.getTime() - 29 * 86_400_000)), through: date(now) };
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
