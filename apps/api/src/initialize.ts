import type { Db } from '@the-pocket/db';
import { MOCK_RESTAURANT_ID } from './auth/authenticator.js';

export async function initializeRestaurant(db: Db, name: string) {
  const cleaned = name.trim();
  if (!cleaned || cleaned.length > 160) throw new Error('Enter an authorized restaurant name.');
  return db.transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(431917, 1)');
    const rows = await tx.query<{ id: string; name: string }>('SELECT id, name FROM restaurants ORDER BY id LIMIT 2');
    if (rows.some(({ id }) => id === MOCK_RESTAURANT_ID)) throw new Error('A practice restaurant exists. Use a fresh client database.');
    if (rows.length > 1 || (rows[0] && rows[0].name !== cleaned)) throw new Error('An unrelated restaurant exists. Use a fresh client database.');
    if (rows[0]) return rows[0].id;
    const [restaurant] = await tx.query<{ id: string }>('INSERT INTO restaurants (name) VALUES ($1) RETURNING id', [cleaned]);
    return restaurant!.id;
  });
}
