import { FastifyInstance } from 'fastify';
import { requireIndexerKey } from '../../middleware/indexer-auth';

export function registerIndexerRefreshRoutes(app: FastifyInstance) {
  app.post('/api/indexer/refresh', { preHandler: [requireIndexerKey] }, async (request, reply) => {
    const query = request.query as Record<string, string | undefined>;
    const limit = parseInt(query.limit || '0') || 0;
    const forceAll = query.force === 'true';

    const jobId = await app.boss.send('refresh-profiles', { limit, forceAll });

    console.log(`[api] Enqueued refresh-profiles job ${jobId} (limit=${limit}, force=${forceAll})`);
    reply.send({ status: 'queued', jobId });
  });
}
