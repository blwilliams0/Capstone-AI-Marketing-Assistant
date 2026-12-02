import express, { type RequestHandler } from 'express';
import { Worker } from 'node:worker_threads';
import type { Db } from '@the-pocket/db';
import { documentFormatSchema, type DocumentAttachment, type DocumentBlock, type DocumentFormat } from '@the-pocket/shared';
import { z } from 'zod';
import type { PolicyRouter } from '../policy.js';
import { recordAudit } from '../audit.js';

const limitBytes = 5 * 1024 * 1024;
const idSchema = z.uuid();
let workers = 0;

function extract(format: DocumentFormat, bytes: Buffer) {
  return new Promise<{ blocks: DocumentBlock[] } | { error: string }>((resolve) => {
    if (workers >= 2) return resolve({ error: 'Document processing is busy. Try again shortly.' });
    const dev = import.meta.url.endsWith('.ts');
    const worker = new Worker(new URL(dev ? './worker.ts' : './worker.js', import.meta.url), {
      workerData: { format, bytes }, execArgv: dev ? ['--import', 'tsx'] : [],
      resourceLimits: { maxOldGenerationSizeMb: format === 'pdf' ? 256 : 128, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 },
    });
    workers++;
    const timer = setTimeout(() => {
      resolve({ error: 'The document exceeded the processing time limit.' });
      void worker.terminate();
    }, 12_000);
    worker.once('message', (message) => { resolve(message); void worker.terminate(); });
    worker.once('error', () => resolve({ error: 'The document exceeded extraction limits or could not be read.' }));
    worker.once('exit', () => {
      clearTimeout(timer);
      workers--;
      resolve({ error: 'Document processing did not complete.' });
    });
  });
}

/** Scrub contents without altering historical turns or deleting their attachment tombstones. */
export async function cleanupAdvisorDocuments(db: Db) {
  await db.query(`WITH expired AS (
      SELECT id FROM advisor_documents WHERE expires_at <= now() AND deleted_at IS NULL
      ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
    ) UPDATE advisor_documents SET content = '', blocks = NULL, name = '[expired]', deleted_at = now()
      WHERE id IN (SELECT id FROM expired)`);
  await db.query(`DELETE FROM advisor_documents WHERE id IN (
    SELECT id FROM advisor_documents WHERE conversation_id IS NULL AND expires_at <= now()
    ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
  )`);
}

export function addDocumentRoutes(router: PolicyRouter, db: Db, uploadLimit: RequestHandler) {
  const parseBytes = express.raw({ type: 'application/octet-stream', limit: limitBytes, inflate: false });
  const raw: RequestHandler = (req, res, next) => parseBytes(req, res, (error?: { type?: string }) => {
    if (!error) return next();
    return res.status(error.type === 'entity.too.large' ? 413 : 400)
      .json({ error: 'Choose an uncompressed upload of a supported document up to 5 MB.' });
  });
  router.post('/assistant/documents', 'assistant.use', uploadLimit, raw, async (req, res) => {
    let name = '';
    try { name = decodeURIComponent(req.get('x-document-name') ?? ''); } catch { /* Validation below. */ }
    const parsed = z.string().trim().min(5).max(100).regex(/^[^/\\<>\p{Cc}\p{Cf}]+\.[a-z0-9]+$/iu).safeParse(name);
    const format = documentFormatSchema.safeParse(name.split('.').at(-1)?.toLowerCase());
    if (!parsed.success || !format.success) return res.status(400).json({ error: 'Choose a PDF, DOCX, XLSX, TXT or CSV with a valid filename.' });
    const uploadId = idSchema.optional().safeParse(req.get('x-document-id'));
    if (!uploadId.success) return res.status(400).json({ error: 'Choose this attachment again to start a new upload.' });
    if (!Buffer.isBuffer(req.body) || !req.body.length || req.body.length > limitBytes) return res.status(400).json({ error: 'Choose a nonempty document up to 5 MB.' });
    const actor = req.auth!;
    const result = await extract(format.data, req.body as Buffer);
    if ('error' in result) return res.status(422).json({ error: result.error });
    await cleanupAdvisorDocuments(db);
    const saved = await db.transaction(async (tx) => {
      await tx.query('SELECT user_id FROM profiles WHERE user_id = $1 FOR UPDATE', [actor.userId]);
      const blocks = JSON.stringify(result.blocks);
      const values = [actor.restaurantId, actor.userId, parsed.data, format.data, (req.body as Buffer).length, blocks, uploadId.data ?? null];
      const summary = 'id, name, format, size_bytes AS "sizeBytes", created_at AS "createdAt", expires_at AS "expiresAt", \'active\' AS state';
      if (uploadId.data) {
        const [previous] = await tx.query<DocumentAttachment>(`SELECT ${summary} FROM advisor_documents
          WHERE restaurant_id=$1 AND owner_id=$2 AND id=$7 AND name=$3 AND format=$4 AND size_bytes=$5 AND blocks=$6::jsonb
            AND conversation_id IS NULL AND removed_at IS NULL AND deleted_at IS NULL AND expires_at > now()`, values);
        if (previous) return previous;
      }
      const [count] = await tx.query<{ n: number }>(`SELECT count(*)::int AS n FROM advisor_documents
        WHERE restaurant_id = $1 AND owner_id = $2 AND conversation_id IS NULL AND removed_at IS NULL AND deleted_at IS NULL AND expires_at > now()`,
      [actor.restaurantId, actor.userId]);
      if (count!.n >= 12) return 'limit' as const;
      const [record] = await tx.query<DocumentAttachment>(`INSERT INTO advisor_documents
        (restaurant_id, owner_id, name, content, format, size_bytes, blocks, expires_at, id)
        VALUES ($1,$2,$3,'',$4,$5,$6::jsonb,now() + interval '1 day',coalesce($7::uuid,gen_random_uuid()))
        ON CONFLICT (id) DO NOTHING RETURNING ${summary}`, values);
      return record ?? 'conflict' as const;
    });
    if (saved === 'limit') return res.status(429).json({ error: 'Too many unsent documents. Remove an attachment or finish a conversation before uploading more.' });
    if (saved === 'conflict') return res.status(409).json({ error: 'This attachment attempt is no longer available. Remove it and choose the file again.' });
    return res.status(201).json(saved);
  });

  router.get('/assistant/documents/:id', 'assistant.use', async (req, res) => {
    const id = idSchema.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ error: 'Choose a valid attachment.' });
    const actor = req.auth!;
    const [document] = await db.query<{ name: string; content: string; blocks: DocumentBlock[] | null }>(
      `SELECT name, left(content, 1500) AS content, blocks FROM advisor_documents d
       WHERE id = $1 AND restaurant_id = $2 AND owner_id = $3 AND conversation_id IS NOT NULL
         AND expires_at > now() AND deleted_at IS NULL AND EXISTS (
        SELECT 1 FROM conversations c WHERE c.id=d.conversation_id AND c.restaurant_id=$2 AND c.user_id=$3 AND c.deleted_at IS NULL)`, [id.data, actor.restaurantId, actor.userId]);
    if (!document) return res.status(404).json({ error: 'Attachment unavailable.' });
    const excerpts = document.blocks?.slice(0, 4).map((block) => ({ ...block, text: block.text.slice(0, 500) }))
      ?? [{ location: 'Text preview', text: document.content }];
    res.set('Cache-Control', 'no-store').json({ name: document.name, excerpts });
  });

  router.post('/assistant/documents/:id/manage', 'assistant.use', async (req, res) => {
    const id = idSchema.safeParse(req.params.id);
    const action = z.enum(['remove', 'delete']).safeParse(req.body?.action);
    if (!id.success || !action.success) return res.status(400).json({ error: 'Choose a valid attachment and action.' });
    const actor = req.auth!;
    const saved = await db.transaction(async (tx) => {
      const [row] = await tx.query(`UPDATE advisor_documents SET removed_at = COALESCE(removed_at, now()),
        deleted_at = CASE WHEN $4 THEN COALESCE(deleted_at, now()) ELSE deleted_at END,
        blocks = CASE WHEN $4 THEN NULL ELSE blocks END, content = CASE WHEN $4 THEN '' ELSE content END,
        name = CASE WHEN $4 THEN '[deleted]' ELSE name END
        WHERE id = $1 AND restaurant_id = $2 AND owner_id = $3 AND (NOT $4 OR deleted_at IS NULL)
        RETURNING id`, [id.data, actor.restaurantId, actor.userId, action.data === 'delete']);
      if (!row) return false;
      await recordAudit(tx, { restaurantId: actor.restaurantId, actorUserId: actor.userId, action: 'advisor.document_' + action.data,
        targetType: 'advisor_document', targetId: id.data, requestId: req.requestId });
      return true;
    });
    return saved ? res.json({ ok: true }) : res.status(404).json({ error: 'Attachment unavailable.' });
  });
}

export async function listDocuments(db: Db, tenant: string, owner: string, conversation: string) {
  return db.query<DocumentAttachment>(`SELECT id,
    CASE WHEN deleted_at IS NOT NULL OR expires_at <= now() THEN NULL ELSE name END AS name,
    format, size_bytes AS "sizeBytes", created_at AS "createdAt", expires_at AS "expiresAt",
    CASE WHEN expires_at <= now() THEN 'expired' WHEN deleted_at IS NOT NULL THEN 'deleted'
      WHEN removed_at IS NOT NULL THEN 'removed' ELSE 'active' END AS state
    FROM advisor_documents WHERE restaurant_id = $1 AND owner_id = $2 AND conversation_id = $3
    ORDER BY created_at DESC, id LIMIT 50`, [tenant, owner, conversation]);
}


export async function canReplayDocumentHistory(db: Db, tenant: string, owner: string, conversation: string) {
  const [withheld] = await db.query(`SELECT 1 FROM advisor_documents
    WHERE conversation_id = $1 AND restaurant_id = $2 AND owner_id = $3
      AND (removed_at IS NOT NULL OR deleted_at IS NOT NULL OR expires_at <= now()
        OR (format IS NULL AND created_at <= now() - interval '30 days')) LIMIT 1`, [conversation, tenant, owner]);
  return !withheld;
}
