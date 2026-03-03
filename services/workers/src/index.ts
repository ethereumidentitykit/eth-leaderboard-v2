import PgBoss from 'pg-boss';
import { ensureSchema, getPool } from '@eth-leaderboard/database';
import { refreshProfiles } from './jobs/refresh-profiles';
import { discoverProfiles } from './jobs/discover-profiles';
import { cleanup } from './jobs/cleanup';
import { recordEthCount } from './jobs/record-eth-count';
import { refreshView } from './jobs/refresh-view';

async function start() {
  const pool = getPool();
  await ensureSchema(pool);

  const boss = new PgBoss({
    connectionString: process.env.DATABASE_URL!,
  });

  boss.on('error', (err) => console.error('[workers] pgboss error:', err));

  await boss.start();
  console.log('[workers] pgboss started');

  // Create queues (required in pgboss v10)
  const queues = ['refresh-profiles', 'discover-profiles', 'cleanup', 'record-eth-count', 'refresh-view'];
  for (const name of queues) {
    await boss.createQueue(name);
  }
  console.log('[workers] Queues created');

  // Register job handlers
  await boss.work('refresh-profiles', async ([job]) => {
    console.log('[workers] Starting refresh-profiles job');
    await refreshProfiles(pool, job.data as any);
    console.log('[workers] Finished refresh-profiles job');
  });

  await boss.work('discover-profiles', async ([job]) => {
    console.log('[workers] Starting discover-profiles job');
    await discoverProfiles(pool, job.data as any);
    console.log('[workers] Finished discover-profiles job');
  });

  await boss.work('cleanup', async () => {
    console.log('[workers] Starting cleanup job');
    await cleanup(pool);
    console.log('[workers] Finished cleanup job');
  });

  await boss.work('record-eth-count', async () => {
    console.log('[workers] Starting record-eth-count job');
    await recordEthCount(pool);
    console.log('[workers] Finished record-eth-count job');
  });

  await boss.work('refresh-view', async () => {
    console.log('[workers] Starting refresh-view job');
    await refreshView(pool);
    console.log('[workers] Finished refresh-view job');
  });

  // Schedule cron jobs
  await boss.schedule('refresh-profiles', '0 */6 * * *', {}, {
    tz: 'UTC',
  });

  await boss.schedule('discover-profiles', '0 2 * * *', {}, {
    tz: 'UTC',
  });

  await boss.schedule('cleanup', '0 3 * * 0', {}, {
    tz: 'UTC',
  });

  await boss.schedule('record-eth-count', '0 0 * * *', {}, {
    tz: 'UTC',
  });

  await boss.schedule('refresh-view', '*/30 * * * *', {}, {
    tz: 'UTC',
  });

  console.log('[workers] All cron schedules registered');
  console.log('[workers]   refresh-profiles: every 6 hours');
  console.log('[workers]   discover-profiles: daily at 2 AM UTC');
  console.log('[workers]   cleanup: weekly Sunday 3 AM UTC');
  console.log('[workers]   record-eth-count: daily at midnight UTC');
  console.log('[workers]   refresh-view: every 30 minutes');

  // Graceful shutdown
  const shutdown = async () => {
    console.log('[workers] Shutting down...');
    await boss.stop();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('[workers] Failed to start:', err);
  process.exit(1);
});
