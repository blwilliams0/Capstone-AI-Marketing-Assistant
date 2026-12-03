import { readFile, realpath } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createPgDb } from '@the-pocket/db';
import { z } from 'zod';
import { brandPackageSchema, importBrandPackage } from '../knowledge/package-import.js';

async function main() {
  const { values } = parseArgs({ options: {
    manifest: { type: 'string' }, workspace: { type: 'string' }, 'as-email': { type: 'string' },
    apply: { type: 'boolean' }, 'authorized-hosted': { type: 'boolean' }, 'expect-data-directory': { type: 'string' },
  } });
  // PostgreSQL also accepts the deterministic practice workspace UUID without an RFC version.
  const restaurantId = z.guid().parse(values.workspace);
  const email = z.email().parse(values['as-email']);
  if (!values.manifest || !process.env.DATABASE_URL) throw new Error('Supply --manifest, --workspace, --as-email and DATABASE_URL.');
  const url = new URL(process.env.DATABASE_URL);
  const loopback = url.hostname === '127.0.0.1' || url.hostname === '[::1]';
  const validTransport = ['postgres:', 'postgresql:'].includes(url.protocol) && url.hostname && /^\/[A-Za-z0-9_-]+$/.test(url.pathname);
  const validParams = loopback ? !url.search : values['authorized-hosted'] && url.search === '?sslmode=verify-full';
  if (!validTransport || !validParams || url.hash) {
    throw new Error('Use a dedicated loopback URL, or explicitly authorize a hosted PostgreSQL URL with sslmode=verify-full.');
  }
  const expectedDirectory = values['expect-data-directory'];
  if (loopback && !expectedDirectory) throw new Error('Supply the intended local PostgreSQL directory with --expect-data-directory.');
  const bytes = await readFile(values.manifest);
  if (bytes.length > 1_000_000) throw new Error('The curated manifest exceeds 1 MB.');
  const manifest = brandPackageSchema.parse(JSON.parse(bytes.toString('utf8')));
  const db = createPgDb(url.href);
  try {
    if (loopback && expectedDirectory) {
      const [row] = await db.query<{ data_directory: string }>('SHOW data_directory');
      if (!row || await realpath(row.data_directory) !== await realpath(expectedDirectory)) {
        throw new Error('The running PostgreSQL cluster is not the selected local workspace.');
      }
    }
    const result = await importBrandPackage(db, manifest, { restaurantId, email, apply: Boolean(values.apply) });
    console.table(result);
  } finally { await db.close(); }
}

main().catch(() => {
  // Keep credentials, private content and database connection errors off the terminal.
  console.error('Brand package import failed. Verify the manifest, explicitly selected database and active workspace administrator.');
  process.exitCode = 1;
});
