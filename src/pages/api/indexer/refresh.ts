import { NextApiRequest, NextApiResponse } from 'next';
import { requireIndexerKey } from '../../../lib/indexer-auth';
import { lookupUsersByIds, profileToDbRow } from '../../../lib/xapi';
import getDb from '../../../db';

const BATCH_SIZE = 100;
const DELAY_MS = 200;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (!requireIndexerKey(req, res)) return;

  const startTime = Date.now();
  const db = await getDb();

  const allIds: { id: string }[] = await db.query(
    'SELECT id FROM "Profile" ORDER BY followers DESC NULLS LAST'
  );

  const ids = allIds.map((row) => row.id);
  console.log(`[refresh] Starting refresh of ${ids.length} profiles`);

  let updated = 0;
  let errors = 0;
  let deleted = 0;

  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const batch = ids.slice(i, i + BATCH_SIZE);
    const result = await lookupUsersByIds(batch);

    if (result.status !== 200) {
      console.error(`[refresh] API error batch ${i / BATCH_SIZE}:`, result.errors);
      errors += batch.length;
      continue;
    }

    const profiles = result.data || [];
    const suspendedIds = (result.errors || [])
      .filter((e: any) => e.detail?.includes('suspended'))
      .map((e: any) => e.value);

    for (const profile of profiles) {
      const row = profileToDbRow(profile);
      try {
        await db.query(
          `UPDATE "Profile" SET
            name = $2, handle = $3, description = $4, location = $5,
            followers = $6, verified = $7, avatar = $8, updated = $9
          WHERE id = $1`,
          [
            row.id,
            row.name,
            row.handle,
            row.description,
            row.location,
            row.followers,
            row.verified,
            row.avatar,
            row.updated,
          ]
        );
        updated++;
      } catch (err: any) {
        console.error(`[refresh] Update error ${row.id}: ${err.message}`);
        errors++;
      }
    }

    if (suspendedIds.length > 0) {
      try {
        await db.query('DELETE FROM "Profile" WHERE id = ANY($1)', [
          suspendedIds,
        ]);
        deleted += suspendedIds.length;
        console.log(`[refresh] Deleted ${suspendedIds.length} suspended accounts`);
      } catch (err: any) {
        console.error(`[refresh] Delete error: ${err.message}`);
      }
    }

    console.log(
      `[refresh] Batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(ids.length / BATCH_SIZE)} — ` +
        `${profiles.length} updated | Rate limit: ${result.rateLimitRemaining}`
    );

    if (i + BATCH_SIZE < ids.length) {
      await new Promise((r) => setTimeout(r, DELAY_MS));
    }
  }

  try {
    await db.query('REFRESH MATERIALIZED VIEW eth');
    console.log('[refresh] Materialized view refreshed');
  } catch (err: any) {
    console.error(`[refresh] View refresh error: ${err.message}`);
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  const cost = ((updated + errors) * 0.01).toFixed(2);

  const summary = {
    total: ids.length,
    updated,
    deleted,
    errors,
    elapsed_seconds: parseFloat(elapsed),
    estimated_cost: `$${cost}`,
  };

  console.log(`[refresh] Done in ${elapsed}s:`, summary);
  res.status(200).json(summary);
}
