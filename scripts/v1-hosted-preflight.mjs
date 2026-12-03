import { readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createPgDb } from '@the-pocket/db';

const sharedDevelopment = 'mbreqjzeahistjyrhwto';

export function hostedTarget(env) {
  const { POCKET_HOSTED_ENV: environment, POCKET_HOSTED_PROJECT_REF: ref, SUPABASE_URL, DATABASE_URL } = env;
  if (!['staging', 'production'].includes(environment) || !/^[a-z0-9]{20}$/.test(ref ?? '') || ref === sharedDevelopment) {
    throw new Error('Select an authorized new staging or production project. The shared development project is excluded.');
  }
  let db;
  try { db = new URL(DATABASE_URL); } catch { throw new Error('Supply the intended project’s PostgreSQL connection string.'); }
  const direct = db.hostname === `db.${ref}.supabase.co` && db.username === 'postgres';
  const pooler = db.hostname.endsWith('.pooler.supabase.com') && db.username === `postgres.${ref}`;
  if (SUPABASE_URL !== `https://${ref}.supabase.co` || (!direct && !pooler) || !db.password ||
    !['postgres:', 'postgresql:'].includes(db.protocol) || (db.port && db.port !== '5432') ||
    db.pathname !== '/postgres' || db.search !== '?sslmode=verify-full' || db.hash) {
    throw new Error('Use matching Supabase and direct or session-pooler settings for the selected project, with sslmode=verify-full.');
  }
  return { environment, ref, databaseUrl: db.href };
}

export async function verifyEmpty(db, migrationDir = new URL('../db/migrations/', import.meta.url)) {
  const expected = (await readdir(migrationDir)).filter(name => name.endsWith('.sql')).sort();
  return db.transaction(async (tx) => {
    await tx.exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const ledger = await tx.query('SELECT name FROM public.schema_migrations ORDER BY name');
    if (JSON.stringify(ledger.map(row => row.name)) !== JSON.stringify(expected)) {
      throw new Error('The hosted migration ledger differs from this release.');
    }
    const tables = await tx.query(`SELECT format('%I.%I',table_schema,table_name) AS name
      FROM information_schema.tables WHERE table_type='BASE TABLE'
      AND ((table_schema='public' AND table_name <> 'schema_migrations')
        OR (table_schema='auth' AND table_name='users')
        OR (table_schema='storage' AND table_name='objects')) ORDER BY table_schema,table_name`);
    if (!['auth.users', 'storage.objects', 'public.restaurants'].every(name => tables.some(table => table.name === name))) {
      throw new Error('The database is missing required Supabase or Marketing Studio tables.');
    }
    for (const { name } of tables) {
      const [row] = await tx.query(`SELECT EXISTS (SELECT 1 FROM ${name}) AS populated`);
      if (row.populated) throw new Error(`The fresh database check found an existing row in ${name}.`);
    }
    return { migrations: expected.length, emptyTables: tables.length };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let db;
  try {
    const target = hostedTarget(process.env);
    const [mode, ...extra] = process.argv.slice(2);
    if (extra.length || !['--target-only', '--empty'].includes(mode)) throw new Error('Choose --target-only or --empty.');
    console.log(`Verified configuration for ${target.environment} project ${target.ref}.`);
    if (mode === '--empty') {
      db = createPgDb(target.databaseUrl);
      const result = await verifyEmpty(db);
      console.log(`Verified ${result.migrations} migrations and ${result.emptyTables} empty application, identity and object tables.`);
    }
  } catch {
    console.error('Hosted preflight failed. Check the chosen project, strict TLS, migration ledger and empty tables. Credentials were withheld.');
    process.exitCode = 1;
  } finally { await db?.close(); }
}
