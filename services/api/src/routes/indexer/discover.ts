import { FastifyInstance } from 'fastify';
import { requireIndexerKey } from '../../middleware/indexer-auth';

export function registerIndexerDiscoverRoutes(app: FastifyInstance) {
  app.post('/api/indexer/discover', { preHandler: [requireIndexerKey] }, async (request, reply) => {
    const maxPages = Math.min(
      Number((request.body as any)?.maxPages) || 10,
      50
    );

    const jobId = await app.boss.send('discover-profiles', { maxPages });

    console.log(`[api] Enqueued discover-profiles job ${jobId} (maxPages=${maxPages})`);
    reply.send({ status: 'queued', jobId });
  });
}
