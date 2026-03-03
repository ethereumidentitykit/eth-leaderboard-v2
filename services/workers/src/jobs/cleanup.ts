import type { Pool } from 'pg';
import { refreshEthView } from '@eth-leaderboard/database';

interface CleanupStep {
  name: string;
  description: string;
  countQuery: string;
  deleteQuery: string;
}

const steps: CleanupStep[] = [
  {
    name: 'ghost-entries',
    description: 'Profiles with NULL name and NULL handle (unresolved stream IDs)',
    countQuery: `SELECT count(*) AS cnt FROM "Profile" WHERE name IS NULL AND handle IS NULL`,
    deleteQuery: `DELETE FROM "Profile" WHERE name IS NULL AND handle IS NULL`,
  },
  {
    name: 'no-eth-reference',
    description: 'Profiles with no .eth reference anywhere (name, handle, description, location)',
    countQuery: `SELECT count(*) AS cnt FROM "Profile"
      WHERE (lower(name) NOT LIKE '%.eth%' OR name IS NULL)
        AND (lower(handle) NOT LIKE '%eth%' OR handle IS NULL)
        AND (lower(description) NOT LIKE '%.eth%' OR description IS NULL)
        AND (lower(location) NOT LIKE '%.eth%' OR location IS NULL)`,
    deleteQuery: `DELETE FROM "Profile"
      WHERE (lower(name) NOT LIKE '%.eth%' OR name IS NULL)
        AND (lower(handle) NOT LIKE '%eth%' OR handle IS NULL)
        AND (lower(description) NOT LIKE '%.eth%' OR description IS NULL)
        AND (lower(location) NOT LIKE '%.eth%' OR location IS NULL)`,
  },
];

export async function cleanup(pool: Pool) {
  console.log('[cleanup] Starting database cleanup');

  const { rows: before } = await pool.query(`SELECT count(*) AS cnt FROM "Profile"`);
  console.log(`[cleanup] Profiles before: ${parseInt(before[0].cnt).toLocaleString()}`);

  let totalDeleted = 0;

  for (const step of steps) {
    const { rows: countResult } = await pool.query(step.countQuery);
    const count = parseInt(countResult[0].cnt);

    console.log(`[cleanup] ${step.name}: ${count.toLocaleString()} matching rows`);

    if (count === 0) continue;

    await pool.query(step.deleteQuery);
    totalDeleted += count;
    console.log(`[cleanup] ${step.name}: deleted ${count.toLocaleString()} rows`);
  }

  if (totalDeleted > 0) {
    await refreshEthView(pool);
  }

  const { rows: after } = await pool.query(`SELECT count(*) AS cnt FROM "Profile"`);
  console.log(`[cleanup] Done: deleted ${totalDeleted}, profiles now: ${parseInt(after[0].cnt).toLocaleString()}`);
}
