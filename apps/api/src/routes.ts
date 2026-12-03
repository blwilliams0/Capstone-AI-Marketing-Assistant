import { addFeedBaselineRoutes } from './media/feed-baseline.js';
import { addInstagramRoutes, type InstagramSettings } from './instagram/connection.js';
import { addDocumentRoutes } from './documents/routes.js';
import type { RequestHandler, Response } from 'express';
import { z } from 'zod';
import type { Db } from '@the-pocket/db';
import { ROLES, inviteRequestSchema, revokeRequestSchema, type MeResponse } from '@the-pocket/shared';
import { recordAudit } from './audit.js';
import type { AuthAdmin } from './auth/auth-admin.js';
import { PolicyRouter } from './policy.js';
import { addKnowledgeRoutes } from './knowledge/routes.js';
import { addPracticeInstagramRoutes } from './instagram/practice.js';
import type { AiDeps } from './ai/assistant.js';
import { addAssistantRoutes } from './ai/routes.js';
import { addContentRoutes } from './content/routes.js';
import { addInterviewRoutes } from './interview/routes.js';
import { addCalendarRoutes } from './calendar/routes.js';
import type { AiProvider } from './ai/provider.js';
import type { MediaStore } from './media/store.js';
import { addMediaRoutes } from './media/routes.js';
import { addCollectionRoutes } from './media/collections.js';
import { addVisualRoutes } from './media/visual.js';
import { addFeedReviewRoute } from './media/feed-review.js';
import { addEditAdviceRoute } from './media/edit-advice.js';
import { addVisualStandardRoutes } from './media/standards.js';
import { addMemoryRoutes } from './ai/memory.js';
import { addPerformanceRoutes } from './performance/routes.js';
import { addPerformanceExports } from './performance/exports.js';

export interface RouteDeps {
  db: Db;
  /** Absent when SUPABASE_SECRET_KEY is not configured; invitations then answer 503. */
  authAdmin?: AuthAdmin;
  /** null: AI routes answer 503 (no provider configured). */
  ai: AiProvider | null;
  aiBudgetUsd: number;
  practiceInstagram?: boolean;
  instagram?: InstagramSettings;
  livePhotoAdvice?: boolean;
  liveFeedReview?: boolean;
  liveReferenceImages?: boolean;
  evaluationMaxCalls?: number;
  media?: MediaStore;
  /** Extra per-user limit for routes that call the AI (they cost money). */
  aiLimit: RequestHandler;
}

const idParam = z.object({ id: z.string().uuid() });
const auditQuery = z.object({ limit: z.coerce.number().int().min(1).max(200).default(50) });
const tourStep = z.string().regex(/^[a-z][a-z-]{0,39}$/);
const savedTour = z.discriminatedUnion('state', [
  z.object({ state: z.literal('paused'), step: tourStep }).strict(),
  z.object({ state: z.literal('done') }).strict(),
]);
const tourAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('enter'), previous: savedTour.optional() }).strict(),
  z.object({ action: z.literal('save'), progress: savedTour }).strict(),
]);

function badRequest(res: Response, error: z.ZodError) {
  res.status(400).json({
    error: 'Some details are missing or invalid.',
    problems: error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
  });
}

export function buildRoutes(deps: RouteDeps): PolicyRouter {
  const { db, authAdmin } = deps;
  const r = new PolicyRouter();

  r.get('/me', 'member', (req, res) => {
    const a = req.auth!;
    const me: MeResponse = {
      userId: a.userId,
      email: a.email,
      name: a.name,
      restaurantId: a.restaurantId,
      role: a.role,
      capabilities: [...a.capabilities],
    };
    res.json(me);
  });

  r.post('/onboarding', 'member', async (req, res) => {
    const parsed = tourAction.safeParse(req.body);
    if (!parsed.success) return badRequest(res, parsed.error);
    const { restaurantId, userId } = req.auth!;
    const action = parsed.data;
    const prior = action.action === 'enter' ? action.previous : action.progress;
    const initial = prior ?? { state: 'paused', step: 'today' };
    const step = initial.state === 'paused' ? initial.step : null;
    const progress = await db.transaction(async (tx) => {
      const [created] = await tx.query(`
        INSERT INTO studio_onboarding (restaurant_id,user_id,state,step) VALUES ($1,$2,$3,$4)
        ON CONFLICT DO NOTHING RETURNING state`, [restaurantId, userId, initial.state, step]);
      if (created && action.action === 'enter' && !prior) return { state: 'welcome' };
      if (!created && (action.action === 'save' || initial.state === 'done')) {
        await tx.query(`UPDATE studio_onboarding SET state=$3, step=$4
          WHERE restaurant_id=$1 AND user_id=$2 AND state='paused'`, [restaurantId, userId, initial.state, step]);
      }
      const [row] = await tx.query<{ state: 'done' | 'paused'; step: string | null }>(
        'SELECT state,step FROM studio_onboarding WHERE restaurant_id=$1 AND user_id=$2', [restaurantId, userId]);
      return row!.state === 'done' ? { state: 'done' } : { state: 'paused', step: row!.step };
    });
    res.json(progress);
  });

  r.get('/admin/members', 'users.manage', async (req, res) => {
    const members = await db.query(
      `SELECT m.id, p.email, p.name, m.role, m.status, m.created_at
         FROM memberships m JOIN profiles p ON p.user_id = m.user_id
        WHERE m.restaurant_id = $1 ORDER BY m.created_at`,
      [req.auth!.restaurantId],
    );
    res.json({ members });
  });

  r.post('/admin/invitations', 'users.invite', async (req, res) => {
    const parsed = inviteRequestSchema.safeParse(req.body);
    if (!parsed.success) return badRequest(res, parsed.error);
    if (!authAdmin) {
      res.status(503).json({ error: 'Invitations are not set up yet. The server needs its Supabase secret key.' });
      return;
    }
    const actor = req.auth!;
    const { email, name, role } = parsed.data;

    const existing = await db.query(
      `SELECT 1 FROM memberships m JOIN profiles p ON p.user_id = m.user_id
        WHERE m.restaurant_id = $1 AND lower(p.email) = $2`,
      [actor.restaurantId, email],
    );
    if (existing.length > 0) {
      res.status(409).json({ error: 'That person already has (or previously had) access.' });
      return;
    }

    let userId: string;
    try {
      ({ userId } = await authAdmin.inviteUserByEmail(email, name));
    } catch (err) {
      console.error(
        JSON.stringify({ level: 'error', msg: 'invite failed', requestId: req.requestId, errorType: err instanceof Error ? err.name : 'UnknownError' }),
      );
      res.status(502).json({ error: 'The invitation email could not be sent. Please try again.' });
      return;
    }

    const membershipId = await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO profiles (user_id, email, name) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO NOTHING`,
        [userId, email, name],
      );
      const [m] = await tx.query<{ id: string }>(
        `INSERT INTO memberships (restaurant_id, user_id, role, status, invited_by)
         VALUES ($1, $2, $3, 'invited', $4) RETURNING id`,
        [actor.restaurantId, userId, role, actor.userId],
      );
      const id = m!.id;
      await tx.query(
        `INSERT INTO permission_events (restaurant_id, membership_id, actor_user_id, event, new_role)
         VALUES ($1, $2, $3, 'invited', $4)`,
        [actor.restaurantId, id, actor.userId, role],
      );
      await recordAudit(tx, {
        restaurantId: actor.restaurantId,
        actorUserId: actor.userId,
        action: 'member.invited',
        targetType: 'membership',
        targetId: id,
        details: { email, role },
        requestId: req.requestId,
      });
      return id;
    });

    res.status(201).json({ membershipId, email, role, status: 'invited' });
  });

  r.post('/admin/members/:id/access', 'users.manage', async (req, res) => {
    const params = idParam.safeParse(req.params);
    const parsed = z.object({ role: z.enum(ROLES), reinstate: z.boolean().default(false) }).strict().safeParse(req.body);
    if (!params.success || !parsed.success) return res.status(400).json({ error: 'Choose a valid member and role.' });
    const actor = req.auth!;
    const { role, reinstate } = parsed.data;
    const outcome = await db.transaction(async (tx) => {
      await tx.query('SELECT id FROM restaurants WHERE id=$1 FOR UPDATE', [actor.restaurantId]);
      const admins = await tx.query<{ user_id: string }>(
        `SELECT user_id FROM memberships WHERE restaurant_id=$1 AND status='active' AND role='admin'`, [actor.restaurantId]);
      if (!admins.some((row) => row.user_id === actor.userId)) return 'forbidden';
      const [target] = await tx.query<{ role: string; status: string }>(
        'SELECT role, status FROM memberships WHERE id=$1 AND restaurant_id=$2 FOR UPDATE', [params.data.id, actor.restaurantId]);
      if (!target) return 'missing';
      if ((target.status === 'revoked') !== reinstate) return 'status';
      if (target.role === 'admin' && target.status === 'active' && role !== 'admin' && admins.length === 1) return 'last';
      if (target.role === role && !reinstate) return 'saved';
      const status = reinstate ? 'invited' : target.status;
      await tx.query(`UPDATE memberships SET role=$1, status=$2,
        revoked_at=NULL, revoked_by=NULL, revoke_reason=NULL WHERE id=$3`, [role, status, params.data.id]);
      const event = reinstate ? 'reinstated' : 'role_changed';
      await tx.query(`INSERT INTO permission_events (restaurant_id,membership_id,actor_user_id,event,old_role,new_role)
        VALUES ($1,$2,$3,$4,$5,$6)`, [actor.restaurantId, params.data.id, actor.userId, event, target.role, role]);
      await recordAudit(tx, { restaurantId: actor.restaurantId, actorUserId: actor.userId, action: 'member.' + event,
        targetType: 'membership', targetId: params.data.id, details: { fromRole: target.role, role }, requestId: req.requestId });
      return 'saved';
    });
    if (outcome === 'forbidden') return res.status(403).json({ error: 'Administrator access changed. Sign in again.' });
    if (outcome === 'missing') return res.status(404).json({ error: 'Member unavailable.' });
    if (outcome === 'last') return res.status(409).json({ error: 'Keep at least one active administrator.' });
    if (outcome === 'status') return res.status(409).json({ error: 'Access status changed. Reload Staff Management.' });
    return res.json({ status: reinstate ? 'invited' : 'updated' });
  });

  r.post('/admin/members/:id/revoke', 'users.manage', async (req, res) => {
    const params = idParam.safeParse(req.params);
    if (!params.success) return badRequest(res, params.error);
    const body = revokeRequestSchema.safeParse(req.body);
    if (!body.success) return badRequest(res, body.error);
    const actor = req.auth!;
    const targetId = params.data.id;

    const outcome = await db.transaction(async (tx) => {
      await tx.query('SELECT id FROM restaurants WHERE id=$1 FOR UPDATE', [actor.restaurantId]);
      // Lock the restaurant's admins so two concurrent revocations cannot remove the last one.
      const admins = await tx.query<{ id: string; user_id: string }>(
        `SELECT id, user_id FROM memberships WHERE restaurant_id = $1 AND role = 'admin' AND status = 'active' FOR UPDATE`,
        [actor.restaurantId],
      );
      if (!admins.some((admin) => admin.user_id === actor.userId)) return 'forbidden' as const;
      const [target] = await tx.query<{ id: string; role: string; status: string }>(
        `SELECT id, role, status FROM memberships WHERE id = $1 AND restaurant_id = $2`,
        [targetId, actor.restaurantId],
      );
      if (!target) return 'not_found' as const;
      if (target.status === 'revoked') return 'already_revoked' as const;
      if (target.role === 'admin' && target.status === 'active' && admins.filter((a) => a.id !== target.id).length === 0) {
        return 'last_admin' as const;
      }
      await tx.query(
        `UPDATE memberships SET status = 'revoked', revoked_at = now(), revoked_by = $1, revoke_reason = $2 WHERE id = $3`,
        [actor.userId, body.data.reason, target.id],
      );
      await tx.query(
        `INSERT INTO permission_events (restaurant_id, membership_id, actor_user_id, event, old_role, reason)
         VALUES ($1, $2, $3, 'revoked', $4, $5)`,
        [actor.restaurantId, target.id, actor.userId, target.role, body.data.reason],
      );
      await recordAudit(tx, {
        restaurantId: actor.restaurantId,
        actorUserId: actor.userId,
        action: 'member.revoked',
        targetType: 'membership',
        targetId: target.id,
        details: { reason: body.data.reason },
        requestId: req.requestId,
      });
      return 'revoked' as const;
    });

    switch (outcome) {
      case 'not_found':
        res.status(404).json({ error: 'Member not found.' });
        return;
      case 'already_revoked':
        res.status(409).json({ error: 'That member has already been removed.' });
        return;
      case 'forbidden':
        res.status(403).json({ error: 'Administrator access changed. Sign in again.' });
        break;
      case 'last_admin':
        res.status(409).json({ error: 'You cannot remove the last administrator.' });
        return;
      case 'revoked':
        res.json({ status: 'revoked' });
    }
  });

  r.get('/audit-events', 'audit.view', async (req, res) => {
    const q = auditQuery.safeParse(req.query);
    if (!q.success) return badRequest(res, q.error);
    const events = await db.query(
      `SELECT id, actor_user_id, action, target_type, target_id, details, request_id, created_at
         FROM audit_events WHERE restaurant_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [req.auth!.restaurantId, q.data.limit],
    );
    res.json({ events });
  });

  addKnowledgeRoutes(r, db);
  addContentRoutes(r, db, deps.media);
  addCalendarRoutes(r, db);
  addPerformanceRoutes(r, db);
  addPerformanceExports(r, db);
  addMediaRoutes(r, db, deps.media);
  addCollectionRoutes(r, db);
  addInstagramRoutes(r, db, deps.instagram);
  addPracticeInstagramRoutes(r, db, deps.practiceInstagram === true);
  addMemoryRoutes(r, db);
  addVisualStandardRoutes(r, db);
  const aiDeps: AiDeps = { db, ai: deps.ai, budgetUsd: deps.aiBudgetUsd, evaluationMaxCalls: deps.evaluationMaxCalls, livePhotos: deps.livePhotoAdvice };
  addVisualRoutes(r, aiDeps, deps.aiLimit, deps.livePhotoAdvice, deps.liveReferenceImages);
  addFeedBaselineRoutes(r, db);
  addFeedReviewRoute(r, aiDeps, deps.aiLimit, deps.liveFeedReview, deps.liveReferenceImages, deps.media);
  addEditAdviceRoute(r, aiDeps, deps.aiLimit, deps.livePhotoAdvice, deps.liveReferenceImages);
  addInterviewRoutes(r, aiDeps, deps.aiLimit);
  addAssistantRoutes(r, aiDeps, deps.aiLimit, deps.livePhotoAdvice, deps.liveFeedReview, deps.liveReferenceImages);
  addDocumentRoutes(r, db, deps.aiLimit);

  return r;
}
