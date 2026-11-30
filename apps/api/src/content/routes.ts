import type { RequestHandler, Response } from 'express';
import { z } from 'zod';
import type { Db } from '@the-pocket/db';
import { approvePostSchema, createPostSchema, decisionNoteSchema, editPostSchema, markPostedSchema, submitPostSchema } from '@the-pocket/shared';
import { badRequest } from '../knowledge/routes.js';
import type { PolicyRouter } from '../policy.js';
import { checkStoredPhoto, pinnedPhotoId, readPinnedPhoto, type MediaStore } from '../media/store.js';
import {
  archivePost,
  createPost,
  decidePost,
  editPost,
  getPost,
  listActivity,
  listPosts,
  markPosted,
  readyToPost,
  submitPost,
  withdrawRequest,
  type DecisionOutcome,
  type MarkPostedOutcome,
} from './service.js';

const itemParam = z.object({ itemId: z.guid() });
const approvalParam = z.object({ approvalId: z.string().uuid() });
const listQuery = z.object({ archived: z.enum(['true', 'false']).optional() });
const activityQuery = z.object({ limit: z.coerce.number().int().min(1).max(200).default(100) });

const send = (res: Response, status: number, body: object) => res.status(status).json(body);
const fail = (res: Response, status: number, error: string, reason: string) => send(res, status, { error, reason });

const STALE = 'This post relies on brand rules or facts that have changed. Save an edit to update its sources, then get it approved again.';

const DECISION: Record<DecisionOutcome, [number, string]> = {
  approved: [200, 'Approved. It is now in Ready to post.'],
  self_approved: [200, 'Approved (your own post). It is now in Ready to post.'],
  rejected: [200, 'Marked as not approved.'],
  changes_requested: [200, 'Sent back with your requested changes.'],
  not_found: [404, 'That approval request was not found.'],
  not_pending: [409, 'That request has already been decided, withdrawn or replaced by an edit.'],
  self_not_allowed: [403, 'You wrote or submitted this post, so someone else must approve it. Only administrators may approve their own posts.'],
  needs_self_confirmation: [409, 'You wrote or submitted this post. To approve your own work, confirm that you have reviewed it (confirmSelfApproval).'],
  stale_sources: [409, STALE],
};

const POSTED: Record<MarkPostedOutcome, [number, string]> = {
  posted: [200, 'Recorded as posted.'],
  not_found: [404, 'That approval was not found.'],
  approver_unavailable: [409, 'The original approver no longer has authority. Create a fresh revision and obtain approval.'],
  not_approved: [409, 'This post is no longer approved (it may have been edited). Refresh the page.'],
  already_posted: [409, 'This post has already been marked as posted.'],
  digest_mismatch: [409, 'The text on your screen is not the approved version. Refresh the page and copy the text again.'],
  stale_sources: [409, STALE],
  archived: [409, 'This post has been archived.'],
};

export function addContentRoutes(r: PolicyRouter, db: Db, media?: MediaStore) {
  /**
   * Before approving or recording a post with a photo: the stored file must still have the
   * fingerprint that was recorded. Sends the error response and returns false when it does not.
   */
  async function photoStillMatches(res: Response, approvalId: string, restaurantId: string): Promise<boolean> {
    const [v] = await db.query<{ media_path: string | null; media_sha256: string | null }>(
      `SELECT v.media_path, v.media_sha256 FROM approval_requests a JOIN content_versions v ON v.id = a.content_version_id
        WHERE a.id = $1 AND a.restaurant_id = $2`,
      [approvalId, restaurantId],
    );
    const pinned = v?.media_path && pinnedPhotoId(v.media_path);
    const check = pinned
      ? (await readPinnedPhoto(db, restaurantId, pinned, v.media_sha256) ? 'ok' : 'changed')
      : await checkStoredPhoto(media, v?.media_path ?? null, v?.media_sha256 ?? null);
    if (check === 'storage_off') {
      fail(res, 503, 'Photo storage is not set up, so the photo cannot be checked.', 'media_disabled');
      return false;
    }
    if (check === 'changed') {
      fail(res, 409, 'The stored photo no longer matches the one that was added to this post. Add the photo again; the post will need approval again.', 'photo_changed');
      return false;
    }
    return true;
  }

  r.get('/posts', 'content.view', async (req, res) => {
    const q = listQuery.safeParse(req.query);
    if (!q.success) return badRequest(res, q.error);
    res.json({ posts: await listPosts(db, req.auth!.restaurantId, { includeArchived: q.data.archived === 'true' }) });
  });

  r.get('/posts/ready', 'post.record', async (req, res) => {
    res.json({ ready: await readyToPost(db, req.auth!.restaurantId) });
  });

  r.get('/activity', 'content.view', async (req, res) => {
    const q = activityQuery.safeParse(req.query);
    if (!q.success) return badRequest(res, q.error);
    res.json({ activity: await listActivity(db, req.auth!.restaurantId, q.data.limit) });
  });

  r.get('/posts/:itemId', 'content.view', async (req, res) => {
    const p = itemParam.safeParse(req.params);
    if (!p.success) return badRequest(res, p.error);
    const post = await getPost(db, req.auth!.restaurantId, p.data.itemId);
    if (!post) return fail(res, 404, 'Post not found.', 'not_found');
    res.json(post);
  });

  r.post('/posts', 'content.draft', async (req, res) => {
    const b = createPostSchema.safeParse(req.body);
    if (!b.success) return badRequest(res, b.error);
    const out = await createPost(db, req.auth!, b.data, req.requestId);
    if (out === 'invalid_sources') return fail(res, 400, 'A post can only cite approved, current knowledge.', 'invalid_sources');
    if (out === 'photo_unavailable') return fail(res, 404, 'The selected photo is unavailable.', out);
    if (out === 'creation_conflict') return fail(res, 409, 'A different draft was already saved for this attempt. Review it in Content.', out);
    send(res, 201, out);
  });

  r.post('/posts/:itemId/versions', 'content.draft', async (req, res) => {
    const p = itemParam.safeParse(req.params);
    if (!p.success) return badRequest(res, p.error);
    const b = editPostSchema.safeParse(req.body);
    if (!b.success) return badRequest(res, b.error);
    const out = await editPost(db, req.auth!, p.data.itemId, b.data, req.requestId);
    if (out === 'not_found') return fail(res, 404, 'Post not found.', out);
    if (out === 'archived') return fail(res, 409, 'This post has been archived.', out);
    if (out === 'posted') return fail(res, 409, 'This post has already been published. Start a new post instead.', out);
    send(res, 201, out);
  });

  r.post('/posts/:itemId/submit', 'approval.request', async (req, res) => {
    const p = itemParam.safeParse(req.params);
    if (!p.success) return badRequest(res, p.error);
    const b = submitPostSchema.safeParse(req.body ?? {});
    if (!b.success) return badRequest(res, b.error);
    const out = await submitPost(db, req.auth!, p.data.itemId, b.data.note, req.requestId);
    if (out === 'not_found') return fail(res, 404, 'Post not found.', out);
    if (out === 'archived') return fail(res, 409, 'This post has been archived.', out);
    if (out === 'posted') return fail(res, 409, 'This post has already been published.', out);
    if (out === 'already_open') return fail(res, 409, 'This post is already waiting for approval or approved.', out);
    send(res, 201, out);
  });

  r.post('/posts/:itemId/archive', 'content.draft', async (req, res) => {
    const p = itemParam.safeParse(req.params);
    if (!p.success) return badRequest(res, p.error);
    const body = z.object({ withdrawPending: z.boolean().optional() }).strict().safeParse(req.body ?? {});
    if (!body.success) return badRequest(res, body.error);
    const out = await archivePost(db, req.auth!, p.data.itemId, req.requestId, body.data.withdrawPending);
    if (out === 'approval_changed') return fail(res, 409, 'Approval changed. Refresh the post before taking another action.', out);
    if (out === 'confirm_withdrawal') return fail(res, 409, 'Confirm withdrawal before archiving this submitted draft.', out);
    if (out === 'not_found') return fail(res, 404, 'Post not found.', out);
    if (out === 'already_archived') return fail(res, 409, 'Already archived.', out);
    if (out === 'posted') return fail(res, 409, 'A published post stays in the history and cannot be archived.', out);
    if (out === 'not_allowed') return fail(res, 403, 'Only the person who started this post, or an approver, can archive it.', out);
    send(res, 200, { status: 'archived' });
  });

  const decide = (decision: 'approve' | 'reject' | 'request_changes'): RequestHandler => async (req, res) => {
    const p = approvalParam.safeParse(req.params);
    if (!p.success) return badRequest(res, p.error);
    const b = decision === 'approve' ? approvePostSchema.safeParse(req.body ?? {}) : decisionNoteSchema.safeParse(req.body ?? {});
    if (!b.success) return badRequest(res, b.error);
    if (decision === 'approve' && !(await photoStillMatches(res, p.data.approvalId, req.auth!.restaurantId))) return;
    const outcome = await decidePost(db, req.auth!, p.data.approvalId, decision, b.data, req.requestId);
    const [status, message] = DECISION[outcome];
    send(res, status, status < 400 ? { status: outcome, message } : { error: message, reason: outcome });
  };
  r.post('/approvals/:approvalId/approve', 'post.approve', decide('approve'));
  r.post('/approvals/:approvalId/reject', 'post.approve', decide('reject'));
  r.post('/approvals/:approvalId/request-changes', 'post.approve', decide('request_changes'));

  r.post('/approvals/:approvalId/withdraw', 'approval.request', async (req, res) => {
    const p = approvalParam.safeParse(req.params);
    if (!p.success) return badRequest(res, p.error);
    const out = await withdrawRequest(db, req.auth!, p.data.approvalId, req.requestId);
    if (out === 'not_found') return fail(res, 404, 'That request was not found.', out);
    if (out === 'not_pending') return fail(res, 409, 'Only a request that is still waiting can be withdrawn.', out);
    if (out === 'not_yours') return fail(res, 403, 'Only the person who submitted it (or an administrator) can withdraw it.', out);
    send(res, 200, { status: 'withdrawn' });
  });

  r.post('/approvals/:approvalId/posted', 'post.record', async (req, res) => {
    const p = approvalParam.safeParse(req.params);
    if (!p.success) return badRequest(res, p.error);
    const b = markPostedSchema.safeParse(req.body ?? {});
    if (!b.success) return badRequest(res, b.error);
    if (!(await photoStillMatches(res, p.data.approvalId, req.auth!.restaurantId))) return;
    const outcome = await markPosted(db, req.auth!, p.data.approvalId, b.data, req.requestId);
    const [status, message] = POSTED[outcome];
    send(res, status, status < 400 ? { status: outcome, message } : { error: message, reason: outcome });
  });
}
