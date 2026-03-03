import { Pool } from 'pg';

interface EthCount {
  date: Date;
  count: number;
}

export async function getEthCountHistory(pool: Pool): Promise<EthCount[]> {
  const { rows } = await pool.query(
    `SELECT date, count FROM eth_count ORDER BY date ASC`
  );
  return rows;
}

export async function getRegionCount(
  pool: Pool,
  patterns: string[]
): Promise<number> {
  const conditions = patterns.map((_, i) => `location ILIKE $${i + 1}`).join(' OR ');
  const { rows } = await pool.query(
    `SELECT count(*) AS cnt FROM eth WHERE ${conditions}`,
    patterns
  );
  return parseInt(rows[0].cnt);
}

export async function getFollowerDistribution(pool: Pool): Promise<
  { Followers: string; count: number }[]
> {
  const { rows } = await pool.query(`
    SELECT
      CASE
        WHEN followers BETWEEN 0 AND 9 THEN '0-9'
        WHEN followers BETWEEN 10 AND 99 THEN '10-99'
        WHEN followers BETWEEN 100 AND 999 THEN '100-999'
        ELSE '1000+'
      END as "Followers",
      COUNT(*) as "count"
    FROM "eth"
    GROUP BY "Followers"
  `);
  return rows.map((row: any) => ({
    Followers: row.Followers,
    count: parseInt(row.count),
  }));
}

export async function recordEthCount(pool: Pool): Promise<void> {
  const { rows } = await pool.query(`SELECT count(*) AS cnt FROM eth`);
  const count = parseInt(rows[0].cnt);
  await pool.query(
    `INSERT INTO eth_count (date, count) VALUES (NOW(), $1)
     ON CONFLICT (date) DO UPDATE SET count = $1`,
    [count]
  );
  console.log(`[stats] Recorded eth count: ${count}`);
}
