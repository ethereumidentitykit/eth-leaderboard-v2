import { NextApiRequest, NextApiResponse } from 'next';
import { requireIndexerKey } from '../../../lib/indexer-auth';
import { searchUsers, profileToDbRow, profileHasEth } from '../../../lib/xapi';
import getDb from '../../../db';

const MAX_PAGES = 10;
const DELAY_MS = 200;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (!requireIndexerKey(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const maxPages = Math.min(
    Number(req.body?.maxPages) || MAX_PAGES,
    50
  );

  const startTime = Date.now();
  const db = await getDb();

  let nextToken: string | undefined;
  let totalSearched = 0;
  let inserted = 0;
  let skipped = 0;
  let alreadyExists = 0;
  let errors = 0;

  for (let page = 0; page < maxPages; page++) {
    const result = await searchUsers('eth', nextToken);

    if (result.status !== 200) {
      console.error(`[discover] API error page ${page + 1}:`, result.errors);
      errors++;
      break;
    }

    const profiles = result.data || [];
    totalSearched += profiles.length;

    const ethProfiles = profiles.filter(profileHasEth);
    skipped += profiles.length - ethProfiles.length;

    for (const profile of ethProfiles) {
      const row = profileToDbRow(profile);
      try {
        const result = await db.query(
          `INSERT INTO "Profile" (id, name, handle, description, location, followers, verified, avatar, updated)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (id) DO NOTHING
           RETURNING id`,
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
        if (result.length > 0) {
          inserted++;
        } else {
          alreadyExists++;
        }
      } catch (err: any) {
        console.error(`[discover] Insert error @${profile.username}: ${err.message}`);
        errors++;
      }
    }

    console.log(
      `[discover] Page ${page + 1}: ${profiles.length} searched, ${ethProfiles.length} .eth, ${inserted} new | Rate limit: ${result.rateLimitRemaining}`
    );

    nextToken = result.meta?.next_token;
    if (!nextToken) {
      console.log('[discover] No more pages');
      break;
    }

    if (page + 1 < maxPages) {
      await new Promise((r) => setTimeout(r, DELAY_MS));
    }
  }

  if (inserted > 0) {
    try {
      await db.query('REFRESH MATERIALIZED VIEW eth');
      console.log('[discover] Materialized view refreshed');
    } catch (err: any) {
      console.error(`[discover] View refresh error: ${err.message}`);
    }
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  const cost = (totalSearched * 0.01).toFixed(2);

  const summary = {
    pages_searched: Math.min(maxPages, totalSearched > 0 ? Math.ceil(totalSearched / 100) : 0),
    total_searched: totalSearched,
    new_profiles: inserted,
    already_existed: alreadyExists,
    skipped_no_eth: skipped,
    errors,
    elapsed_seconds: parseFloat(elapsed),
    estimated_cost: `$${cost}`,
  };

  console.log(`[discover] Done in ${elapsed}s:`, summary);
  res.status(200).json(summary);
}
