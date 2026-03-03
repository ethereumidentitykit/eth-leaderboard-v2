import { Pool } from 'pg';
import { MAX_LEADERBOARD } from '@eth-leaderboard/shared';

interface FetchLeaderboardParams {
  q?: string;
  count?: number;
  skip?: number;
  verified?: boolean;
  location?: string;
}

export async function fetchLeaderboard(
  pool: Pool,
  { q, count = 100, skip: _skip, verified, location }: FetchLeaderboardParams
) {
  const skip = _skip || 0;
  const cappedSkip = Math.min(skip, MAX_LEADERBOARD - 1);
  const cappedCount = Math.min(count, MAX_LEADERBOARD - cappedSkip);

  const conditions: string[] = [`rank <= ${MAX_LEADERBOARD}`];
  const params: any[] = [];
  let paramIdx = 1;

  if (q !== undefined) {
    conditions.push(`(handle ILIKE $${paramIdx} OR ens ILIKE $${paramIdx})`);
    params.push(`%${q}%`);
    paramIdx++;
  }

  if (verified !== undefined) {
    conditions.push(`verified = $${paramIdx}`);
    params.push(verified);
    paramIdx++;
  }

  const locationConditions = getLocationConditions(location);
  if (locationConditions) {
    conditions.push(`(${locationConditions})`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const countQuery = `SELECT count(*) AS cnt FROM eth ${whereClause}`;
  const dataQuery = `
    SELECT * FROM eth
    ${whereClause}
    ORDER BY followers DESC NULLS LAST, handle ASC
    LIMIT $${paramIdx} OFFSET $${paramIdx + 1}
  `;

  const countParams = [...params];
  params.push(cappedCount, cappedSkip);

  const client = await pool.connect();
  try {
    const [dataResult, countResult] = await Promise.all([
      client.query(dataQuery, params),
      client.query(countQuery, countParams),
    ]);

    const frens = dataResult.rows
      .filter((x: any) => x.ens != null)
      .map((x: any, i: number) => ({
        id: x.id,
        name: x.name,
        ens: x.ens.split('.eth')[0] + '.eth',
        eth_source: x.eth_source || 'name',
        handle: x.handle,
        followers: x.followers,
        verified: x.verified,
        updated: x.updated ? x.updated.toISOString() : null,
        added: x.added ? x.added.toISOString() : null,
        pfp: x.avatar,
        ranking: Number(x.rank) || (i + 1 + cappedSkip),
      }));

    return { frens, count: parseInt(countResult.rows[0].cnt) };
  } finally {
    client.release();
  }
}

export async function fetchMetadata(pool: Pool) {
  const { rows: countRows } = await pool.query(`SELECT count(*) AS cnt FROM eth`);
  const countAll = parseInt(countRows[0].cnt);

  const { rows: top1000 } = await pool.query(
    `SELECT followers FROM eth ORDER BY followers DESC NULLS LAST LIMIT 1000`
  );

  const top500 = top1000.length > 999 ? top1000[999].followers : top1000[top1000.length - 1]?.followers ?? 0;
  const top100 = top1000.length > 99 ? top1000[99].followers : top1000[top1000.length - 1]?.followers ?? 0;
  const top10 = top1000.length > 9 ? top1000[9].followers : top1000[top1000.length - 1]?.followers ?? 0;

  return { top10, top100, top500, countAll };
}

export async function upsertProfile(
  pool: Pool,
  row: {
    id: string;
    name: string;
    handle: string;
    description: string | null;
    location: string | null;
    followers: number;
    verified: boolean;
    avatar: string | null;
  }
) {
  await pool.query(
    `INSERT INTO "Profile" (id, name, handle, description, location, followers, verified, avatar, updated, last_verified, eth_current)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW(), true)
     ON CONFLICT (id) DO UPDATE SET
       name = $2, handle = $3, description = $4, location = $5,
       followers = $6, verified = $7, avatar = $8, updated = NOW(),
       last_verified = NOW(), eth_current = true`,
    [row.id, row.name, row.handle, row.description, row.location, row.followers, row.verified, row.avatar]
  );
}

export async function refreshEthView(pool: Pool): Promise<void> {
  try {
    await pool.query('REFRESH MATERIALIZED VIEW CONCURRENTLY eth');
  } catch {
    try {
      await pool.query('REFRESH MATERIALIZED VIEW eth');
    } catch {}
  }
}

function getLocationConditions(location?: string): string | null {
  const locationMap: Record<string, string[]> = {
    'new-york-city': [
      `location ILIKE '%nyc%'`,
      `location ILIKE '%new york%'`,
      `location ILIKE '%brooklyn%'`,
      `location ILIKE '%manhattan%'`,
    ],
    'san-francisco': [
      `location ILIKE '%san francisco%'`,
      `location ILIKE '%bay area%'`,
      `location LIKE '%SF%'`,
    ],
    'los-angeles': [`location ILIKE '%los angeles%'`],
    'chicago': [`location ILIKE '%chicago%'`],
    'paris': [`location ILIKE '%paris%'`],
    'california': [
      `location ILIKE '%california%'`,
      `location LIKE '%, CA%'`,
      `location ILIKE '%san diego%'`,
      `location ILIKE '%san francisco%'`,
      `location ILIKE '%bay area%'`,
      `location LIKE '%SF%'`,
      `location ILIKE '%los angeles%'`,
    ],
    'texas': [
      `location ILIKE '%texas%'`,
      `location ILIKE '%, TX%'`,
      `location ILIKE '%houston%'`,
      `location ILIKE '%dallas%'`,
      `location ILIKE '%austin%'`,
    ],
    'toronto': [`location ILIKE '%toronto%'`],
    'quebec': [`location ILIKE '%quebec%'`],
  };

  if (!location || !locationMap[location]) return null;
  return locationMap[location].join(' OR ');
}
