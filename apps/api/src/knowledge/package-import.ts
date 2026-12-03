import { createHash } from 'node:crypto';
import type { Db } from '@the-pocket/db';
import { capabilitiesFor, createKnowledgeSchema } from '@the-pocket/shared';
import { z } from 'zod';
import { recordAudit } from '../audit.js';
import { createItemTx } from './service.js';

const stableName = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
const classifications = ['owner-confirmed', 'public-source', 'prior-guidance', 'proposed-strategy',
  'proposed-creative', 'pending-confirmation', 'inspiration'] as const;
const entrySchema = createKnowledgeSchema.omit({ sourceNote: true, expiresAt: true }).extend({
  key: stableName,
  classification: z.enum(classifications),
  source: z.string().trim().min(1).max(380),
  sourceFiles: z.array(z.strictObject({
    name: z.string().trim().min(1).max(160),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  })).max(5).default([]),
  reviewBy: z.iso.datetime({ offset: true }).optional(),
  suggestBrandCore: z.boolean().default(false),
}).strict().refine((entry) => !entry.suggestBrandCore || entry.kind === 'brand_rule' || entry.kind === 'fact');

export const brandPackageSchema = z.strictObject({
  packageId: stableName,
  revision: stableName,
  entries: z.array(entrySchema).min(1).max(75),
}).refine(({ entries }) => new Set(entries.map(({ key }) => key)).size === entries.length, 'Package keys must be unique.')
  .refine(({ entries }) => new Set(entries.map(({ title }) => title.toLowerCase())).size === entries.length, 'Package titles must be unique.');

const marker = 'knowledge.package_imported';
type Outcome = 'would-propose' | 'proposed' | 'already-imported' | 'changed-review-needed' | 'title-review-needed' | 'source-review-needed';
type Admin = { id: string; user_id: string; email: string; name: string };

/** Import only new proposals. A registered key is never silently replaced, even after retirement. */
export async function importBrandPackage(db: Db, input: unknown, options: { restaurantId: string; email: string; apply: boolean }) {
  const manifest = brandPackageSchema.parse(input);
  return db.transaction(async (tx) => {
    // Serialize package runs per workspace and keep each audit marker atomic with its proposal.
    await tx.query('SELECT id FROM restaurants WHERE id = $1 FOR UPDATE', [options.restaurantId]);
    const [admin] = await tx.query<Admin>(`SELECT m.id, m.user_id, p.email, p.name
      FROM memberships m JOIN profiles p ON p.user_id=m.user_id
      WHERE m.restaurant_id=$1 AND lower(p.email)=lower($2) AND m.role='admin' AND m.status='active'
      FOR UPDATE OF m`, [options.restaurantId, options.email]);
    if (!admin) throw new Error('An active administrator in the selected workspace is required.');
    const actor = { userId: admin.user_id, email: admin.email, name: admin.name, membershipId: admin.id,
      restaurantId: options.restaurantId, role: 'admin' as const, capabilities: capabilitiesFor('admin') };
    const imported = await tx.query<{ key: string; digest: string }>(`SELECT details->>'entry' AS key, details->>'digest' AS digest
      FROM audit_events WHERE restaurant_id=$1 AND action=$2 AND details->>'package'=$3`,
    [actor.restaurantId, marker, manifest.packageId]);
    const seen = new Map(imported.map(row => [row.key, row.digest]));
    const names = new Set((await tx.query<{ title: string }>(
      'SELECT title FROM knowledge_items WHERE restaurant_id=$1', [actor.restaurantId],
    )).map(({ title }) => title.trim().toLowerCase()));
    const results: { key: string; outcome: Outcome }[] = [];
    for (const entry of manifest.entries) {
      const digest = createHash('sha256').update(JSON.stringify(entry)).digest('hex');
      const previous = seen.get(entry.key);
      let outcome: Outcome;
      if (previous) outcome = previous === digest ? 'already-imported' : 'changed-review-needed';
      else if (names.has(entry.title.toLowerCase())) outcome = 'title-review-needed';
      else if (entry.reviewBy && Date.parse(entry.reviewBy) <= Date.now()) outcome = 'source-review-needed';
      else if (!options.apply) outcome = 'would-propose';
      else {
        const { versionId, itemId } = await createItemTx(tx, actor, {
          kind: entry.kind, title: entry.title, body: entry.body, expiresAt: entry.reviewBy,
          sourceNote: `[${entry.classification}] ${entry.source}`, inBrandCore: entry.suggestBrandCore,
        });
        await recordAudit(tx, { restaurantId: actor.restaurantId, actorUserId: actor.userId, action: marker,
          targetType: 'knowledge_version', targetId: versionId, details: { package: manifest.packageId,
            revision: manifest.revision, entry: entry.key, digest, itemId, classification: entry.classification,
            sources: entry.sourceFiles } });
        outcome = 'proposed';
      }
      results.push({ key: entry.key, outcome });
    }
    return results;
  });
}
