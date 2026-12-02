import { z } from 'zod';
import { createItemTx } from '../knowledge/service.js';
import { advisorFeedbackSchema, advisorPreferenceSchema, defaultAdvisorPreference, ROUTINE_DOCUMENT_POLICY, routineConsentSchema, type RoutineConsent, type AdvisorPreference } from '@the-pocket/shared';
import type { Db } from '@the-pocket/db';
import type { AuthContext } from '../types.js';
import type { PolicyRouter } from '../policy.js';
import { recordAudit } from '../audit.js';

export async function readAdvisorPreference(db: Db, actor: AuthContext): Promise<AdvisorPreference> {
  const [row] = await db.query<AdvisorPreference>(
    'SELECT enabled, detail, workflow, style, photography, format, approach FROM advisor_preferences WHERE restaurant_id = $1 AND user_id = $2',
    [actor.restaurantId, actor.userId],
  );
  return row ?? defaultAdvisorPreference;
}

export async function readRoutineConsent(db: Db, actor: AuthContext): Promise<RoutineConsent> {
  const [row] = await db.query<{ confirmedAt: string }>(
    'SELECT confirmed_at AS "confirmedAt" FROM advisor_routine_consent WHERE restaurant_id=$1 AND user_id=$2 AND policy_version=$3',
    [actor.restaurantId, actor.userId, ROUTINE_DOCUMENT_POLICY],
  );
  return { enabled: Boolean(row), policyVersion: ROUTINE_DOCUMENT_POLICY, confirmedAt: row?.confirmedAt ?? null };
}

async function readConversationRecall(db: Db, actor: AuthContext) {
  const rows = await db.query('SELECT 1 FROM advisor_conversation_recall WHERE restaurant_id=$1 AND user_id=$2',
    [actor.restaurantId, actor.userId]);
  return { enabled: rows.length > 0 };
}

export function addMemoryRoutes(router: PolicyRouter, db: Db) {
  router.get('/assistant/conversation-recall', 'assistant.use', async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await readConversationRecall(db, req.auth!));
  });

  router.post('/assistant/conversation-recall', 'assistant.use', async (req, res) => {
    const parsed = z.object({ enabled: z.boolean() }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Choose whether Advisor can remember your previous conversations.' });
    const actor = req.auth!;
    const { enabled } = parsed.data;
    const state = await db.transaction(async tx => {
      const keys = [actor.restaurantId, actor.userId];
      const changed = enabled
        ? await tx.query(`INSERT INTO advisor_conversation_recall (restaurant_id,user_id) VALUES ($1,$2)
            ON CONFLICT DO NOTHING RETURNING user_id`, keys)
        : await tx.query('DELETE FROM advisor_conversation_recall WHERE restaurant_id=$1 AND user_id=$2 RETURNING user_id', keys);
      if (changed.length) await recordAudit(tx, { restaurantId: actor.restaurantId, actorUserId: actor.userId, requestId: req.requestId,
        action: enabled ? 'advisor.conversation_recall_enabled' : 'advisor.conversation_recall_disabled',
        targetType: 'advisor_conversation_recall', targetId: actor.userId });
      return readConversationRecall(tx, actor);
    });
    return res.set('Cache-Control', 'no-store').json(state);
  });

  router.get('/assistant/responsible-use', 'assistant.use', async (req, res) => {
    res.json(await readRoutineConsent(db, req.auth!));
  });

  router.post('/assistant/responsible-use', 'assistant.use', async (req, res) => {
    const parsed = routineConsentSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Confirm the current responsible-use preference.' });
    const actor = req.auth!;
    const { enabled, policyVersion } = parsed.data;
    const consent = await db.transaction(async (tx) => {
      const keys = [actor.restaurantId, actor.userId];
      const changed = enabled ? await tx.query(`
        INSERT INTO advisor_routine_consent (restaurant_id,user_id,policy_version) VALUES ($1,$2,$3)
        ON CONFLICT (restaurant_id,user_id) DO UPDATE SET policy_version=EXCLUDED.policy_version, confirmed_at=now()
        WHERE advisor_routine_consent.policy_version <> EXCLUDED.policy_version RETURNING user_id`, [...keys, policyVersion])
        : await tx.query('DELETE FROM advisor_routine_consent WHERE restaurant_id=$1 AND user_id=$2 RETURNING user_id', keys);
      if (changed.length) await recordAudit(tx, { restaurantId: actor.restaurantId, actorUserId: actor.userId, requestId: req.requestId,
        action: enabled ? 'advisor.routine_consent_enabled' : 'advisor.routine_consent_revoked',
        targetType: 'advisor_routine_consent', targetId: actor.userId, details: { policyVersion, scope: 'private_advisor_documents' } });
      return readRoutineConsent(tx, actor);
    });
    return res.json(consent);
  });

  router.get('/assistant/preferences', 'assistant.use', async (req, res) => {
    return res.json({ preference: await readAdvisorPreference(db, req.auth!) });
  });

  router.post('/assistant/preferences', 'assistant.use', async (req, res) => {
    const checked = advisorPreferenceSchema.safeParse(req.body);
    if (!checked.success) return res.status(400).json({ error: 'Invalid working preferences.' });
    const actor = req.auth!;
    const preference = checked.data;
    // A disabled, default preference removes the row entirely.
    if (Object.entries(defaultAdvisorPreference).every(([key, value]) => preference[key as keyof AdvisorPreference] === value)) {
      await db.query('DELETE FROM advisor_preferences WHERE restaurant_id = $1 AND user_id = $2', [actor.restaurantId, actor.userId]);
    } else {
      await db.query(`INSERT INTO advisor_preferences (restaurant_id, user_id, enabled, detail, workflow, style, photography, format, approach)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT (restaurant_id, user_id) DO UPDATE SET enabled = EXCLUDED.enabled, detail = EXCLUDED.detail, workflow = EXCLUDED.workflow,
          style = EXCLUDED.style, photography = EXCLUDED.photography, format = EXCLUDED.format, approach = EXCLUDED.approach`,
      [actor.restaurantId, actor.userId, preference.enabled, preference.detail, preference.workflow, preference.style, preference.photography, preference.format, preference.approach]);
    }
    return res.json({ preference });
  });

  router.post('/assistant/feedback', 'assistant.use', async (req, res) => {
    const checked = advisorFeedbackSchema.safeParse(req.body);
    if (!checked.success) return res.status(400).json({ error: 'Invalid feedback.' });
    const actor = req.auth!;
    const value = checked.data;
    const result = await db.transaction(async (tx) => {
      const relation = value.conversationId ? 'conversations' : 'visual_reviews';
      if (!(await tx.query(`SELECT id FROM ${relation} WHERE id = $1 AND restaurant_id = $2 AND user_id = $3${value.conversationId ? ' AND deleted_at IS NULL' : ''}`,
        [value.conversationId ?? value.reviewId, actor.restaurantId, actor.userId])).length) return null;
      const [saved] = await tx.query<{ id: string }>(
        `INSERT INTO advisor_feedback (restaurant_id, user_id, conversation_id, visual_review_id, rating, note)
        VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [actor.restaurantId, actor.userId, value.conversationId ?? null, value.reviewId ?? null, value.rating, value.note ?? null],
      );
      await recordAudit(tx, { action: 'advisor.feedback_saved', restaurantId: actor.restaurantId, actorUserId: actor.userId,
        targetType: 'advisor_feedback', targetId: saved!.id, requestId: req.requestId });
      return saved;
    });
    if (!result) return res.status(404).json({ error: 'Conversation or review unavailable.' });
    return res.status(201).json(result);
  });

  router.post('/assistant/feedback/:id/propose', 'knowledge.propose', async (req, res) => {
    const validated = z.object({
      id: z.uuid(), title: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(2000),
      evidence: z.string().trim().max(400).optional(), shareConfirmed: z.literal(true),
    }).safeParse({ ...req.body, id: req.params.id });
    if (!validated.success) return res.status(400).json({ error: 'Enter standalone guidance and explicitly confirm sharing.' });
    const actor = req.auth!;
    const { id, title, body, evidence } = validated.data;
    const result = await db.transaction(async (tx) => {
      // Lock the source so retrying the same submission cannot create duplicate proposals.
      const [source] = await tx.query(`SELECT id FROM advisor_feedback WHERE id = $1
        AND restaurant_id = $2 AND user_id = $3 FOR UPDATE`, [id, actor.restaurantId, actor.userId]);
      if (!source) return 'missing';
      const [prior] = await tx.query<{ itemId: string; versionId: string }>(`SELECT details->>'itemId' AS "itemId", target_id AS "versionId"
        FROM audit_events WHERE restaurant_id = $1 AND actor_user_id = $2 AND action = 'advisor.learning_proposed'
          AND details->>'feedbackId' = $3`, [actor.restaurantId, actor.userId, id]);
      if (prior) return prior;
      const item = await createItemTx(tx, actor, { kind: 'brand_rule', title, body,
        sourceNote: evidence ? `Staff-submitted evidence: ${evidence}` : 'Staff-submitted learning proposal' }, req.requestId);
      await recordAudit(tx, { action: 'advisor.learning_proposed', restaurantId: actor.restaurantId, actorUserId: actor.userId,
        targetType: 'knowledge_version', targetId: item.versionId, details: { itemId: item.itemId, feedbackId: id }, requestId: req.requestId });
      return item;
    });
    if (result === 'missing') return res.status(404).json({ error: 'Feedback unavailable.' });
    return res.status(201).json(result);
  });

  router.get('/assistant/learnings', 'brand.approve', async (req, res) => {
    const { restaurantId } = req.auth!;
    const entries = await db.query<{ itemId: string }>(`SELECT details->>'itemId' AS "itemId" FROM audit_events
      WHERE restaurant_id = $1 AND action = 'advisor.learning_proposed'
      ORDER BY created_at DESC LIMIT 100`, [restaurantId]);
    return res.json({ itemIds: entries.map((item) => item.itemId) });
  });

}
