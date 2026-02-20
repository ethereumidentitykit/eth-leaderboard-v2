/**
 * Seed script — resolves ENS names to Twitter handles, looks up X profiles, inserts into DB.
 *
 * Usage:
 *   npx ts-node --esm scripts/seed.ts [path-to-seed-list.json]
 *   npx ts-node --esm scripts/seed.ts scripts/seed-list.json
 *
 * The JSON file should be an array of ENS names:
 *   ["vitalik.eth", "brantly.eth", ...]
 *
 * Flow:
 *   1. For each ENS name, fetch Twitter handle from ens-records.vercel.app (free, no API key)
 *   2. Batch-lookup Twitter handles via X API GET /2/users/by ($0.01 per user)
 *   3. Insert/update profiles in the "Profile" table
 *   4. Refresh the materialized view
 */

import { xGet, profileToDbRow, profileHasEth, XUserProfile } from '../src/lib/xapi';
import getDb from '../src/db';
import fs from 'fs';
import path from 'path';

const BATCH_SIZE = 100;
const ENS_CONCURRENCY = 10;
const DELAY_MS = 200;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function resolveEnsToTwitter(ensName: string): Promise<string | null> {
  try {
    const res = await fetch(`https://ens-records.vercel.app/${ensName}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data.twitter || null;
  } catch {
    return null;
  }
}

async function resolveAllEns(
  ensNames: string[]
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  let resolved = 0;

  for (let i = 0; i < ensNames.length; i += ENS_CONCURRENCY) {
    const batch = ensNames.slice(i, i + ENS_CONCURRENCY);
    const results = await Promise.all(
      batch.map(async (ens) => {
        const handle = await resolveEnsToTwitter(ens);
        resolved++;
        if (handle) {
          process.stdout.write(`  [${resolved}/${ensNames.length}] ${ens} → @${handle}\n`);
        } else {
          process.stdout.write(`  [${resolved}/${ensNames.length}] ${ens} → no twitter record\n`);
        }
        return { ens, handle };
      })
    );
    for (const { ens, handle } of results) {
      if (handle) map.set(handle.toLowerCase(), ens);
    }
  }

  return map;
}

async function main() {
  const filePath = process.argv[2] || 'scripts/seed-list.json';

  const raw: string[] = JSON.parse(
    fs.readFileSync(path.resolve(filePath), 'utf-8')
  );

  console.log(`\n=== ETH Leaderboard Seed ===`);
  console.log(`Loaded ${raw.length} ENS names from ${filePath}\n`);

  // Step 1: Resolve ENS → Twitter handles
  console.log(`Step 1: Resolving ENS names to Twitter handles...`);
  const handleToEns = await resolveAllEns(raw);
  const handles = Array.from(handleToEns.keys());

  console.log(`\nResolved ${handles.length}/${raw.length} to Twitter handles`);
  console.log(`Skipped ${raw.length - handles.length} (no twitter record set)\n`);

  if (handles.length === 0) {
    console.log('No handles to look up. Exiting.');
    process.exit(0);
  }

  // Step 2: Batch-lookup on X API
  console.log(
    `Step 2: Looking up ${handles.length} handles on X API...`
  );
  console.log(
    `Estimated X API cost: $${(handles.length * 0.01).toFixed(2)}\n`
  );

  const db = await getDb();
  let inserted = 0;
  let skippedNoEth = 0;
  let notFound = 0;
  let errors = 0;

  const usernames = handles.map((h) => h.replace(/^@/, ''));

  for (let i = 0; i < usernames.length; i += BATCH_SIZE) {
    const batch = usernames.slice(i, i + BATCH_SIZE);
    const batchNum = Math.floor(i / BATCH_SIZE) + 1;
    const totalBatches = Math.ceil(usernames.length / BATCH_SIZE);

    const res = await xGet<XUserProfile[]>('/2/users/by', {
      usernames: batch.join(','),
      'user.fields':
        'created_at,description,id,location,name,profile_image_url,public_metrics,url,username,verified,verified_type',
    });

    if (res.status !== 200) {
      console.error(`  Batch ${batchNum} API error (HTTP ${res.status}):`, res.errors);
      errors += batch.length;
      continue;
    }

    const profiles = res.data || [];

    for (const profile of profiles) {
      if (!profileHasEth(profile)) {
        console.log(
          `  Skip @${profile.username} — no .eth in name "${profile.name}"`
        );
        skippedNoEth++;
        continue;
      }

      const row = profileToDbRow(profile);
      try {
        await db.query(
          `INSERT INTO "Profile" (id, name, handle, description, location, followers, verified, avatar, updated)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (id) DO UPDATE SET
             name = EXCLUDED.name,
             handle = EXCLUDED.handle,
             description = EXCLUDED.description,
             location = EXCLUDED.location,
             followers = EXCLUDED.followers,
             verified = EXCLUDED.verified,
             avatar = EXCLUDED.avatar,
             updated = EXCLUDED.updated`,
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
        console.log(
          `  ✓ @${profile.username} (${profile.name}) — ${profile.public_metrics?.followers_count?.toLocaleString()} followers`
        );
        inserted++;
      } catch (err: any) {
        console.error(`  ✗ @${profile.username}: ${err.message}`);
        errors++;
      }
    }

    if (res.errors) {
      for (const err of res.errors) {
        console.log(`  ✗ Not found: @${err.value} — ${err.detail}`);
        notFound++;
      }
    }

    console.log(
      `  Batch ${batchNum}/${totalBatches}: ${profiles.length} found | Rate limit: ${res.rateLimitRemaining}\n`
    );

    if (i + BATCH_SIZE < usernames.length) {
      await sleep(DELAY_MS);
    }
  }

  // Step 3: Refresh materialized view
  console.log('Step 3: Refreshing materialized view...');
  try {
    await db.query('REFRESH MATERIALIZED VIEW eth');
    console.log('✓ Materialized view refreshed.\n');
  } catch (err: any) {
    console.log(`✗ Could not refresh view: ${err.message}`);
    console.log('  Run manually: REFRESH MATERIALIZED VIEW CONCURRENTLY eth;\n');
  }

  // Summary
  console.log('=== Summary ===');
  console.log(`ENS names loaded:     ${raw.length}`);
  console.log(`Resolved to handles:  ${handles.length}`);
  console.log(`Inserted/updated:     ${inserted}`);
  console.log(`Skipped (no .eth):    ${skippedNoEth}`);
  console.log(`Not found on X:       ${notFound}`);
  console.log(`Errors:               ${errors}`);
  console.log(`Est. X API cost:      $${(handles.length * 0.01).toFixed(2)}`);

  process.exit(0);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
