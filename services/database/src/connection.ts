import { Pool } from 'pg';
import { ensureSchema } from './schema';

let pool: Pool | undefined;
let initPromise: Promise<Pool> | undefined;

export function getPool(): Pool {
  if (pool) return pool;

  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
  });

  return pool;
}

export async function getInitializedPool(): Promise<Pool> {
  if (pool && initPromise) return initPromise;

  const p = getPool();

  if (!initPromise) {
    initPromise = ensureSchema(p).then(() => p);
  }

  return initPromise;
}
