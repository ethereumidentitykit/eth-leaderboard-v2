import { FastifyInstance } from 'fastify';
import { fetchLeaderboard } from '@eth-leaderboard/database';

export function registerFrensRoutes(app: FastifyInstance) {
  app.get('/api/frens', async (request, reply) => {
    const query = request.query as Record<string, string | undefined>;
    const startTime = Date.now();

    let { q, count: _count, skip: _skip, location } = query;
    const verified = query.verified !== undefined ? query.verified === 'true' : undefined;
    let count = Number(_count);
    let skip = Number(_skip);

    if (count) {
      if (count > 500) count = 500;
    } else {
      count = 100;
    }

    const data = await fetchLeaderboard(app.pool, { q, count, skip, verified, location });
    const diff = Date.now() - startTime;

    const parts = [`[frens] ${data.count} results`];
    if (q) parts.push(`q="${q}"`);
    if (location) parts.push(`location=${location}`);
    if (skip) parts.push(`skip=${skip}`);
    parts.push(`${diff}ms`);
    console.log(parts.join(' | '));

    reply.send({ ...data, response_time: diff });
  });
}
