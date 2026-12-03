import { realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const previewDatabaseUrl = 'postgresql://pocket_preview@127.0.0.1:55437/postgres';
export const migrations = new URL('../db/migrations/', import.meta.url);

export function previewDirectory(evaluation) {
  return new URL(evaluation ? '../.tmp/live-evaluation/' : '../.tmp/preview/', import.meta.url);
}

export async function verifyPreviewDatabase(db, evaluation) {
  const expected = await realpath(fileURLToPath(new URL('postgres/', previewDirectory(evaluation))));
  const [{ data_directory: directory }] = await db.query('SHOW data_directory');
  if (await realpath(directory) !== expected) {
    throw new Error('The loopback PostgreSQL instance belongs to another workspace. Stop that preview from its original launcher terminal.');
  }
}
