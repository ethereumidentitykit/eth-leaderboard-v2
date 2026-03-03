import type { Pool } from 'pg';
import { trackedLookupByIds, profileToDbRow, profileHasEth } from '@eth-leaderboard/xapi';
import { refreshEthView } from '@eth-leaderboard/database';

const BATCH_SIZE = 100;
const DELAY_MS = 200;

interface RefreshOptions {
  limit?: number;
  force?: boolean;
}

export async function refreshProfiles(pool: Pool, options?: RefreshOptions) {
  const limit = options?.limit || 0;
  const forceAll = options?.force || false;
  const startTime = Date.now();

  const params: any[] = [];
  let paramIdx = 1;

  let query = 'SELECT id FROM "Profile"';
  if (!forceAll) {
    query += ` WHERE last_verified IS NULL OR last_verified < NOW() - INTERVAL '24 hours'`;
  }
  query += ' ORDER BY followers DESC NULLS LAST';
  if (limit > 0) {
    query += ` LIMIT $${paramIdx}`;
    params.push(limit);
    paramIdx++;
  }

  const { rows: allIds } = await pool.query(query, params);
  const ids = allIds.map((row: any) => row.id);
  console.log(`[refresh] Starting refresh of ${ids.length} profiles`);

  let updated = 0;
  let markedInactive = 0;
  let suspended = 0;
  let errors = 0;
  let totalCost = 0;

  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const batch = ids.slice(i, i + BATCH_SIZE);
    const result = await trackedLookupByIds(pool, batch);

    if (result.budgetBlocked) {
      console.log(`[refresh] Budget limit reached: ${result.budgetReason}`);
      break;
    }

    if (result.status !== 200) {
      console.error(`[refresh] API error batch ${i / BATCH_SIZE}:`, result.errors);
      errors += batch.length;
      continue;
    }

    totalCost += result.cost;
    const profiles = result.data || [];
    const returnedIds = new Set(profiles.map((p: any) => p.id));

    const suspendedIds = (result.errors || [])
      .filter((e: any) => e.detail?.includes('suspended') || e.detail?.includes('Could not find'))
      .map((e: any) => e.value);

    for (const profile of profiles) {
      const row = profileToDbRow(profile);
      const hasEth = profileHasEth(profile);

      try {
        await pool.query(
          `UPDATE "Profile" SET
            name = $2, handle = $3, description = $4, location = $5,
            followers = $6, verified = $7, avatar = $8, updated = $9,
            last_verified = NOW(), eth_current = $10
          WHERE id = $1`,
          [row.id, row.name, row.handle, row.description, row.location, row.followers, row.verified, row.avatar, row.updated, hasEth]
        );
        updated++;
        if (!hasEth) markedInactive++;
      } catch (err: any) {
        console.error(`[refresh] Update error ${row.id}: ${err.message}`);
        errors++;
      }
    }

    for (const susId of suspendedIds) {
      if (!returnedIds.has(susId)) {
        try {
          await pool.query(
            `UPDATE "Profile" SET last_verified = NOW(), eth_current = false WHERE id = $1`,
            [susId]
          );
          suspended++;
        } catch (err: any) {
          console.error(`[refresh] Suspended update error ${susId}: ${err.message}`);
        }
      }
    }

    console.log(
      `[refresh] Batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(ids.length / BATCH_SIZE)} — ` +
      `${profiles.length} updated, ${suspendedIds.length} suspended | ` +
      `Rate limit: ${result.rateLimitRemaining} | Cost: $${totalCost.toFixed(2)}`
    );

    if (i + BATCH_SIZE < ids.length) {
      await new Promise((r) => setTimeout(r, DELAY_MS));
    }
  }

  await refreshEthView(pool);

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`[refresh] Done in ${elapsed}s: ${updated} updated, ${markedInactive} inactive, ${suspended} suspended, ${errors} errors, cost=$${totalCost.toFixed(2)}`);
}
