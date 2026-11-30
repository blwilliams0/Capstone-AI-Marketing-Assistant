import { z } from 'zod';
import type { Db } from '@the-pocket/db';
import { kpiCorrect, kpiCreate, kpiDecision, reportingWindow, type KpiRecord } from '@the-pocket/shared';
import { recordAudit } from '../audit.js';
import { MOCK_RESTAURANT_ID } from '../auth/authenticator.js';
import type { PolicyRouter } from '../policy.js';
import { activityReport } from './activity.js';
import { canInspectMetric, measurements, validValue } from './measurements.js';

type Evidence = Pick<KpiRecord, 'value' | 'collectedOn' | 'source' | 'evidenceOwner' | 'coverage' | 'notes'>;
const identifier = z.uuid();

async function writeRevision(db: Db, id: string, restaurant: string, user: string, revision: number, value: Evidence) {
  await db.query(`INSERT INTO performance_measurement_versions
    (measurement_id, restaurant_id, revision, value, collected_on, evidence_source, evidence_owner, coverage, notes, recorded_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [
    id, restaurant, revision, value.value, value.collectedOn, value.source, value.evidenceOwner, value.coverage, value.notes, user,
  ]);
}

export function addPerformanceRoutes(router: PolicyRouter, db: Db) {
  router.get('/performance', 'analytics.view', async (req, res) => {
    const window = reportingWindow.safeParse(req.query);
    if (!window.success) return res.status(400).json({ error: 'Choose a valid reporting period.' });
    const actor = req.auth!;
    const [activity, outcomes] = await Promise.all([
      activityReport(db, actor.restaurantId, window.data, actor.restaurantId === MOCK_RESTAURANT_ID),
      measurements(db, actor, window.data, !actor.capabilities.includes('data.import'), 501),
    ]);
    return res.set('Cache-Control', 'no-store').json({ activity, outcomes: outcomes.slice(0, 500), outcomesTruncated: outcomes.length > 500 });
  });

  router.post('/performance/measurements', 'data.import', async (req, res) => {
    const input = kpiCreate.safeParse(req.body);
    if (!input.success || !validValue(input.data.metric, input.data.value)) return res.status(400).json({ error: 'Enter an aggregate measurement with valid dates and units.' });
    const actor = req.auth!;
    const value = input.data;
    if (!canInspectMetric(actor, value.metric)) return res.status(403).json({ error: 'Management access required for this metric.' });
    const id = await db.transaction(async (tx) => {
      const [row] = await tx.query<{ id: string }>(`INSERT INTO performance_measurements
        (restaurant_id, metric, kind, period_start, period_end, channel, audience) VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT DO NOTHING RETURNING id`, [actor.restaurantId, value.metric, value.kind, value.from, value.through, value.channel, value.audience]);
      if (!row) return null;
      await writeRevision(tx, row.id, actor.restaurantId, actor.userId, 1, value);
      await recordAudit(tx, { restaurantId: actor.restaurantId, actorUserId: actor.userId, action: 'performance.submitted',
        targetType: 'performance_measurement', targetId: row.id, requestId: req.requestId, details: { revision: 1 } });
      return row.id;
    });
    return id ? res.status(201).json({ id, revision: 1 }) : res.status(409).json({ error: 'This measurement already exists. Submit a correction.' });
  });

  router.get('/performance/measurements/:id', 'data.import', async (req, res) => {
    const id = identifier.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ error: 'Invalid measurement.' });
    const actor = req.auth!;
    const versions = await db.query(`SELECT m.metric, v.revision, v.value::float8 AS value, v.collected_on::text AS "collectedOn",
      v.evidence_source AS source, v.evidence_owner AS "evidenceOwner", v.coverage, v.notes,
      v.recorded_at AS "recordedAt", d.decided_at AS "decidedAt", coalesce(d.decision,'pending') AS verification
      FROM performance_measurements m JOIN performance_measurement_versions v ON v.measurement_id=m.id
      LEFT JOIN performance_measurement_decisions d ON d.measurement_id=v.measurement_id AND d.revision=v.revision
      WHERE m.id=$1 AND m.restaurant_id=$2 AND ($3::boolean OR EXISTS (
        SELECT 1 FROM performance_measurement_versions first WHERE first.measurement_id=m.id AND first.revision=1 AND first.recorded_by=$4))
      ORDER BY v.revision DESC LIMIT 100`, [id.data, actor.restaurantId, actor.role === 'admin', actor.userId]);
    return versions.length ? res.set('Cache-Control', 'no-store').json({ versions }) : res.status(404).json({ error: 'Measurement unavailable.' });
  });

  router.post('/performance/measurements/:id/correct', 'data.import', async (req, res) => {
    const id = identifier.safeParse(req.params.id);
    const value = kpiCorrect.safeParse(req.body);
    if (!id.success || !value.success) return res.status(400).json({ error: 'Enter a valid correction.' });
    const actor = req.auth!;
    const result = await db.transaction(async (tx) => {
      const [row] = await tx.query<{ metric: KpiRecord['metric']; owner: string }>(`SELECT m.metric, v.recorded_by AS owner
        FROM performance_measurements m JOIN performance_measurement_versions v ON v.measurement_id=m.id AND v.revision=1
        WHERE m.restaurant_id=$1 AND m.id=$2 FOR UPDATE OF m`, [actor.restaurantId, id.data]);
      if (!row || !canInspectMetric(actor, row.metric) || (row.owner !== actor.userId && actor.role !== 'admin')) return 404;
      if (!validValue(row.metric, value.data.value)) return 400;
      const [latest] = await tx.query<{ revision: number }>(`SELECT max(revision)::int AS revision FROM performance_measurement_versions WHERE measurement_id=$1`, [id.data]);
      if (latest?.revision !== value.data.revision) return 409;
      const revision = value.data.revision + 1;
      await writeRevision(tx, id.data, actor.restaurantId, actor.userId, revision, value.data);
      await recordAudit(tx, { restaurantId: actor.restaurantId, actorUserId: actor.userId, action: 'performance.corrected',
        targetType: 'performance_measurement', targetId: id.data, requestId: req.requestId, details: { revision } });
      return 201;
    });
    return result === 201 ? res.status(201).json({ id: id.data, revision: value.data.revision + 1 }) :
      res.status(result).json({ error: result === 409 ? 'This revision has changed. Reload and try again.' : 'Measurement unavailable or value invalid.' });
  });

  router.post('/performance/measurements/:id/decision', 'analytics.view_sensitive', async (req, res) => {
    const id = identifier.safeParse(req.params.id);
    const input = kpiDecision.safeParse(req.body);
    if (!id.success || !input.success) return res.status(400).json({ error: 'Choose a valid revision and decision.' });
    const actor = req.auth!;
    const status = await db.transaction(async (tx) => {
      const [row] = await tx.query('SELECT id FROM performance_measurements WHERE id=$1 AND restaurant_id=$2 FOR UPDATE', [id.data, actor.restaurantId]);
      if (!row) return 404;
      const [latest] = await tx.query<{ revision: number }>('SELECT max(revision)::int AS revision FROM performance_measurement_versions WHERE measurement_id=$1', [id.data]);
      if (latest?.revision !== input.data.revision) return 409;
      const [saved] = await tx.query(`INSERT INTO performance_measurement_decisions (measurement_id, revision, decision, decided_by)
        VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING revision`, [id.data, input.data.revision, input.data.decision, actor.userId]);
      if (!saved) return 409;
      await recordAudit(tx, { restaurantId: actor.restaurantId, actorUserId: actor.userId, action: 'performance.' + input.data.decision,
        targetType: 'performance_measurement', targetId: id.data, requestId: req.requestId, details: { revision: input.data.revision } });
      return 200;
    });
    return status === 200 ? res.json({ verification: input.data.decision }) :
      res.status(status).json({ error: 'This revision is unavailable or already reviewed.' });
  });
}
