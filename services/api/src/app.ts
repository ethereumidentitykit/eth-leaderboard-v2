import Fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import PgBoss from 'pg-boss';
import { Pool } from 'pg';
import { ensureSchema } from '@eth-leaderboard/database';
import { registerFrensRoutes } from './routes/frens';
import { registerStatsRoutes } from './routes/stats';
import { registerSubmitRoutes } from './routes/submit';
import { registerSiweRoutes } from './routes/siwe/nonce';
import { registerSiweSessionRoutes } from './routes/siwe/session';
import { registerSiweVerifyRoutes } from './routes/siwe/verify';
import { registerIndexerAddRoutes } from './routes/indexer/add';
import { registerIndexerRefreshRoutes } from './routes/indexer/refresh';
import { registerIndexerDiscoverRoutes } from './routes/indexer/discover';
import { registerIndexerUsageRoutes } from './routes/indexer/usage';

declare module 'fastify' {
  interface FastifyInstance {
    pool: Pool;
    boss: PgBoss;
  }
}

export async function buildApp() {
  const app = Fastify({
    logger: false,
  });

  // Database pool
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  await ensureSchema(pool);
  app.decorate('pool', pool);

  // pgboss (for enqueuing jobs only — workers process them)
  const boss = new PgBoss({ connectionString: process.env.DATABASE_URL! });
  await boss.start();
  await boss.createQueue('refresh-profiles');
  await boss.createQueue('discover-profiles');
  app.decorate('boss', boss);

  // CORS
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  await app.register(cors, {
    origin: [frontendUrl],
    credentials: true,
  });

  // Cookie plugin (needed for iron-session)
  await app.register(cookie);

  // Global error handler
  app.setErrorHandler((error: Error, _request, reply) => {
    console.error('[api] Unhandled error:', error.message, error.stack);
    reply.status(500).send({ error: 'Internal server error' });
  });

  // Register routes
  registerFrensRoutes(app);
  registerStatsRoutes(app);
  registerSubmitRoutes(app);
  registerSiweRoutes(app);
  registerSiweSessionRoutes(app);
  registerSiweVerifyRoutes(app);
  registerIndexerAddRoutes(app);
  registerIndexerRefreshRoutes(app);
  registerIndexerDiscoverRoutes(app);
  registerIndexerUsageRoutes(app);

  // Graceful shutdown
  app.addHook('onClose', async () => {
    await boss.stop();
    await pool.end();
  });

  return app;
}
