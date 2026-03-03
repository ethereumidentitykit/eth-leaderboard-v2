import { Pool } from 'pg';

export async function insertSubmissionWithRateLimit(
  pool: Pool,
  wallet: string,
  handle: string,
  maxPerDay: number,
  isAdmin: boolean
): Promise<{ id: number } | null> {
  const { rows } = await pool.query(
    `INSERT INTO submissions (wallet_address, handle_submitted, result)
     SELECT $1, $2, 'pending'
     WHERE $4 OR (
       SELECT count(*) FROM submissions
       WHERE wallet_address = $1
         AND created_at > NOW() - INTERVAL '24 hours'
     ) < $3
     RETURNING id`,
    [wallet, handle, maxPerDay, isAdmin]
  );

  return rows.length > 0 ? { id: rows[0].id } : null;
}

export async function updateSubmissionResult(
  pool: Pool,
  id: number,
  result: string
): Promise<void> {
  await pool.query('UPDATE submissions SET result = $1 WHERE id = $2', [result, id]);
}

export async function getRemainingSubmissions(
  pool: Pool,
  maxPerDay: number,
  wallet: string
): Promise<number> {
  const { rows } = await pool.query(
    `SELECT $1::int - count(*)::int AS remaining FROM submissions
     WHERE wallet_address = $2 AND created_at > NOW() - INTERVAL '24 hours'`,
    [maxPerDay, wallet]
  );
  return Math.max(0, rows[0].remaining);
}

export async function getCachedSubmissionResult(
  pool: Pool,
  handle: string,
  cacheHours: number
): Promise<string | null> {
  const { rows } = await pool.query(
    `SELECT result FROM submissions
     WHERE handle_submitted = $1
       AND result IN ('not_found', 'no_eth')
       AND created_at > NOW() - INTERVAL '${cacheHours} hours'
     ORDER BY created_at DESC LIMIT 1`,
    [handle]
  );
  return rows.length > 0 ? rows[0].result : null;
}

export async function getExistingProfile(
  pool: Pool,
  handle: string
): Promise<{ id: string; handle: string; eth_current: boolean; updated: Date | null } | null> {
  const { rows } = await pool.query(
    `SELECT id, handle, eth_current, updated FROM "Profile" WHERE lower(handle) = $1`,
    [handle]
  );
  return rows.length > 0 ? rows[0] : null;
}

export async function getProfileRank(
  pool: Pool,
  handle: string
): Promise<number | null> {
  try {
    const { rows } = await pool.query(
      `SELECT rank FROM eth WHERE lower(handle) = $1 LIMIT 1`,
      [handle]
    );
    return rows.length > 0 ? Number(rows[0].rank) : null;
  } catch {
    return null;
  }
}
