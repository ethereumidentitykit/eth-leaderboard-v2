import type { Pool } from 'pg';
import { recordEthCount as dbRecordEthCount } from '@eth-leaderboard/database';

export async function recordEthCount(pool: Pool) {
  await dbRecordEthCount(pool);
}
