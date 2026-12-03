import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createPgDb, runMigrations } from '@the-pocket/db';
import { migrations, previewDatabaseUrl, verifyPreviewDatabase } from './preview-local.mjs';

const url = new URL(process.env.DATABASE_URL ?? 'http://invalid');
if (url.href !== previewDatabaseUrl) {
  throw new Error('The preview bootstrap only accepts its dedicated loopback PostgreSQL cluster.');
}

const db = createPgDb(url.href);
const evaluation = process.env.AI_ISOLATED_EVALUATION === 'true';
try {
  await verifyPreviewDatabase(db, evaluation);
  await db.exec('CREATE SCHEMA IF NOT EXISTS auth; CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text);');
  await db.exec('ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS email_confirmed_at timestamptz;');
  await runMigrations(db, fileURLToPath(migrations));
  await db.exec(await readFile(new URL('./preview-seed.sql', import.meta.url), 'utf8'));
  if (!evaluation) {
    await db.exec(await readFile(new URL('./preview-performance.sql', import.meta.url), 'utf8'));
    await db.query(`UPDATE auth.users SET email_confirmed_at = now() WHERE email_confirmed_at IS NULL
      AND email LIKE '%@example.invalid' AND id IN (
        '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002',
        '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000004')`);
  }
} finally {
  await db.close();
}
