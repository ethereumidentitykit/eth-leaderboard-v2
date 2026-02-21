/**
 * Database cleanup script — removes junk data from the Profile table.
 *
 * Usage:
 *   npx ts-node scripts/cleanup.ts              # dry run (default)
 *   npx ts-node scripts/cleanup.ts --execute     # actually delete
 *
 * Requires DATABASE_URL in .env
 */

import dotenv from 'dotenv';
dotenv.config();

import getDb from '../src/db';

const isDryRun = !process.argv.includes('--execute');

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

async function main() {
  console.log(`\n=== ETH Leaderboard Database Cleanup ===`);
  console.log(`Mode: ${isDryRun ? 'DRY RUN (pass --execute to delete)' : 'EXECUTE'}\n`);

  const db = await getDb();

  const before = await db.query(`SELECT count(*) AS cnt FROM "Profile"`);
  console.log(`Profiles before: ${parseInt(before[0].cnt).toLocaleString()}\n`);

  let totalDeleted = 0;

  for (const step of steps) {
    const countResult = await db.query(step.countQuery);
    const count = parseInt(countResult[0].cnt);

    console.log(`Step: ${step.name}`);
    console.log(`  ${step.description}`);
    console.log(`  Rows matching: ${count.toLocaleString()}`);

    if (count === 0) {
      console.log(`  Nothing to delete — skipping.\n`);
      continue;
    }

    if (isDryRun) {
      console.log(`  Would delete: ${count.toLocaleString()} rows`);
      console.log(`  (pass --execute to actually delete)\n`);
      totalDeleted += count;
    } else {
      const result = await db.query(step.deleteQuery);
      const deleted = result.length !== undefined ? count : 0;
      totalDeleted += deleted;
      console.log(`  Deleted: ${deleted.toLocaleString()} rows\n`);
    }
  }

  if (!isDryRun && totalDeleted > 0) {
    console.log('Refreshing materialized view...');
    try {
      await db.query('REFRESH MATERIALIZED VIEW eth');
      console.log('Done.\n');
    } catch (err: any) {
      console.error(`Could not refresh view: ${err.message}\n`);
    }
  }

  const after = await db.query(`SELECT count(*) AS cnt FROM "Profile"`);
  const afterCount = parseInt(after[0].cnt);

  console.log(`=== Summary ===`);
  console.log(`Profiles before: ${parseInt(before[0].cnt).toLocaleString()}`);
  if (isDryRun) {
    console.log(`Would delete:    ${totalDeleted.toLocaleString()}`);
    console.log(`Would remain:    ${(parseInt(before[0].cnt) - totalDeleted).toLocaleString()}`);
  } else {
    console.log(`Deleted:         ${totalDeleted.toLocaleString()}`);
    console.log(`Profiles after:  ${afterCount.toLocaleString()}`);
  }

  process.exit(0);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
