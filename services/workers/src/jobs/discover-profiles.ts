import type { Pool } from 'pg';
import { searchUsers, profileToDbRow, profileHasEth } from '@eth-leaderboard/xapi';
import { refreshEthView } from '@eth-leaderboard/database';

const MAX_PAGES = 10;
const DELAY_MS = 200;

interface DiscoverOptions {
  maxPages?: number;
}

export async function discoverProfiles(pool: Pool, options?: DiscoverOptions) {
  const maxPages = Math.min(options?.maxPages || MAX_PAGES, 50);
  const startTime = Date.now();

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
        const { rows } = await pool.query(
          `INSERT INTO "Profile" (id, name, handle, description, location, followers, verified, avatar, updated)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (id) DO NOTHING
           RETURNING id`,
          [row.id, row.name, row.handle, row.description, row.location, row.followers, row.verified, row.avatar, row.updated]
        );
        if (rows.length > 0) {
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
    await refreshEthView(pool);
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`[discover] Done in ${elapsed}s: ${inserted} new, ${alreadyExists} existing, ${skipped} no-eth, ${errors} errors`);
}
