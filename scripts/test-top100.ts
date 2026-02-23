import dotenv from 'dotenv';
dotenv.config();

import { Client } from 'pg';

async function main() {
  const { lookupUsersByIds } = await import('../src/lib/xapi');
  const client = new Client(process.env.DATABASE_URL);
  await client.connect();

  const { rows } = await client.query(
    `SELECT id, name, handle, followers FROM eth ORDER BY followers DESC LIMIT 100`
  );
  await client.end();

  console.log(`Fetched ${rows.length} profiles from local DB`);
  console.log(`Calling X API for ${rows.length} IDs ($1.00)...\n`);

  const ids = rows.map((r: any) => r.id);
  const result = await lookupUsersByIds(ids);

  if (result.status !== 200) {
    console.error(`API error: ${result.status}`, result.errors);
    process.exit(1);
  }

  console.log(`Rate limit remaining: ${result.rateLimitRemaining}`);
  console.log(`Returned: ${result.data?.length ?? 0} profiles`);
  const errorCount = result.errors?.length ?? 0;
  console.log(`Errors (suspended/deleted): ${errorCount}\n`);

  const apiMap = new Map<string, any>();
  if (result.data) {
    for (const p of result.data) {
      apiMap.set(p.id, p);
    }
  }

  let stillEth = 0;
  let droppedEth = 0;
  let suspended = 0;
  let nameChanged: { old: string; new_: string; handle: string; oldFollowers: number; newFollowers: number }[] = [];
  let retained: { name: string; handle: string; oldFollowers: number; newFollowers: number }[] = [];

  for (const dbRow of rows) {
    const current = apiMap.get(dbRow.id);

    if (!current) {
      suspended++;
      console.log(`  SUSPENDED/DELETED: ${dbRow.name} (@${dbRow.handle}) — ${dbRow.followers?.toLocaleString()} followers`);
      continue;
    }

    const hasEth = current.name.toLowerCase().includes('.eth');
    const newFollowers = current.public_metrics?.followers_count ?? 0;

    if (hasEth) {
      stillEth++;
      retained.push({
        name: current.name,
        handle: current.username,
        oldFollowers: dbRow.followers,
        newFollowers,
      });
    } else {
      droppedEth++;
      nameChanged.push({
        old: dbRow.name,
        new_: current.name,
        handle: current.username,
        oldFollowers: dbRow.followers,
        newFollowers,
      });
    }
  }

  console.log(`\n${'='.repeat(60)}`);
  console.log(`RESULTS — Top 100 .eth Accounts`);
  console.log(`${'='.repeat(60)}\n`);

  console.log(`Still have .eth:    ${stillEth}`);
  console.log(`Dropped .eth:       ${droppedEth}`);
  console.log(`Suspended/deleted:  ${suspended}`);
  console.log(`Retention rate:     ${(stillEth / rows.length * 100).toFixed(1)}%\n`);

  if (nameChanged.length > 0) {
    console.log(`--- Dropped .eth (${nameChanged.length}) ---`);
    for (const c of nameChanged) {
      console.log(`  "${c.old}" → "${c.new_}" (@${c.handle}) — ${c.oldFollowers?.toLocaleString()} → ${c.newFollowers.toLocaleString()}`);
    }
    console.log('');
  }

  if (suspended > 0 && result.errors) {
    console.log(`--- Suspended/Deleted (${suspended}) ---`);
    for (const e of result.errors) {
      console.log(`  ID ${e.value}: ${e.detail}`);
    }
    console.log('');
  }

  const bigGainers = retained
    .filter((r) => r.newFollowers > r.oldFollowers)
    .sort((a, b) => (b.newFollowers - b.oldFollowers) - (a.newFollowers - a.oldFollowers))
    .slice(0, 10);

  if (bigGainers.length > 0) {
    console.log(`--- Biggest Follower Gains (top 10 retained) ---`);
    for (const g of bigGainers) {
      const diff = g.newFollowers - g.oldFollowers;
      console.log(`  ${g.name} (@${g.handle}) — ${g.oldFollowers.toLocaleString()} → ${g.newFollowers.toLocaleString()} (+${diff.toLocaleString()})`);
    }
    console.log('');
  }

  console.log(`Cost: $1.00`);
  process.exit(0);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
