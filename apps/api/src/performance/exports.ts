import type { Db } from '@the-pocket/db';
import { METRICS, reportingWindow, type KpiRecord } from '@the-pocket/shared';
import { MOCK_RESTAURANT_ID } from '../auth/authenticator.js';
import type { PolicyRouter } from '../policy.js';
import { activityReport } from './activity.js';
import { measurements } from './measurements.js';

export function csvCell(value: unknown) {
  const text = String(value ?? '');
  const safe = /^[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function outcomeText(row: KpiRecord) {
  const [label, unit] = METRICS[row.metric];
  return `${label} (${row.kind}): ${row.value === null ? 'Unknown' : row.value} ${unit}; ${row.from} to ${row.through}; ${row.channel}/${row.audience}; source ${row.source}; owner ${row.evidenceOwner}; collected ${row.collectedOn}; coverage ${row.coverage}; revision ${row.revision}`;
}

export function addPerformanceExports(router: PolicyRouter, db: Db) {
  router.get('/performance/export/brand', 'data.export', async (req, res) => {
    const rows = await db.query<{ title: string; kind: string; body: string; version: number; source: string | null; recipe: object | null }>(`
      SELECT i.title, i.kind, v.body, v.version, v.source_note AS source, s.recipe
      FROM knowledge_items i JOIN knowledge_versions v ON v.item_id=i.id AND v.restaurant_id=i.restaurant_id
      LEFT JOIN visual_standards s ON s.version_id=v.id AND s.restaurant_id=v.restaurant_id
      WHERE i.restaurant_id=$1 AND i.retired_at IS NULL AND v.status='approved'
        AND (v.expires_at IS NULL OR v.expires_at > now()) AND (s.kind IS NULL OR s.kind='preset')
      ORDER BY i.kind, i.title, i.id`, [req.auth!.restaurantId]);
    return res.set('Cache-Control', 'no-store').attachment('approved-brand-reference.txt').type('text/plain').send([
      'Approved brand reference', 'Exported ' + new Date().toISOString(),
      ...rows.map(({ title, kind, body, version, source, recipe }) =>
        `${title} · ${kind} · version ${version}\nSource: ${source ?? 'Management-approved knowledge'}\n${body}${recipe ? '\nPreset: ' + JSON.stringify(recipe) : ''}`),
    ].join('\n\n'));
  });

  router.get('/performance/export/:format', 'data.export', async (req, res) => {
    const window = reportingWindow.safeParse(req.query);
    const { format } = req.params;
    if (!window.success || (format !== 'report' && format !== 'csv')) return res.status(400).json({ error: 'Choose a valid report and date range.' });
    const actor = req.auth!;
    // General-purpose downloads exclude financial and staff-time measures even for management.
    const general = { ...actor, capabilities: actor.capabilities.filter((value) => value !== 'analytics.view_sensitive') };
    const [activity, outcomes] = await Promise.all([
      activityReport(db, actor.restaurantId, window.data, actor.restaurantId === MOCK_RESTAURANT_ID),
      measurements(db, general, window.data, true, 5001),
    ]);
    if (outcomes.length > 5000) return res.status(400).json({ error: 'Choose a shorter reporting period for export.' });
    res.set('Cache-Control', 'no-store');
    if (format === 'csv') {
      const rows = [['metric','kind','value','status','unit','from','through','channel','audience','source','owner','collected_on','coverage','revision'],
        ...outcomes.map((row) => [row.metric, row.kind, row.value, row.value === null ? 'unknown' : 'measured', METRICS[row.metric][1],
          row.from, row.through, row.channel, row.audience, row.source, row.evidenceOwner, row.collectedOn, row.coverage, row.revision])];
      return res.attachment('performance-measurements.csv').type('text/csv').send(rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n');
    }
    return res.attachment('marketing-activity-report.txt').type('text/plain').send([
      'Marketing activity report', `${window.data.from} through ${window.data.through} (Pacific time)`,
      ...(activity.practice ? ['Fictional practice workspace'] : []),
      ...Object.entries(activity.definitions).map(([key, definition]) =>
        `${key}: ${activity[key as keyof typeof activity.definitions] ?? 'Unavailable'} — ${definition}`),
      'Formal publications by channel and audience',
      ...activity.distribution.map(({ channel, audience, count }) => `${channel} / ${audience}: ${count}`),
      'Verified business measurements', ...(outcomes.length ? outcomes.map(outcomeText) : ['No verified general measurements for this period.']),
      'Unlisted values are unavailable. Source periods may overlap the selected window. No totals are inferred from incomplete segments. Financial and staff-time records are excluded.',
    ].join('\n'));
  });
}
