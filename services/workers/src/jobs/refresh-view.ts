import type { Pool } from 'pg';
import { refreshEthView } from '@eth-leaderboard/database';

export async function refreshView(pool: Pool) {
  await refreshEthView(pool);
  console.log('[refresh-view] Materialized view refreshed');
}
