import { FastifyInstance } from 'fastify';
import {
  fetchMetadata,
  getEthCountHistory,
  getRegionCount,
  getFollowerDistribution,
} from '@eth-leaderboard/database';

export function registerStatsRoutes(app: FastifyInstance) {
  app.get('/api/stats', async (_request, reply) => {
    const [ethCounts, newYork, california, texas, followerDist] = await Promise.all([
      getEthCountHistory(app.pool),
      getRegionCount(app.pool, ['%nyc%', '%new york%', '%brooklyn%', '%, ny%', 'ny']),
      getRegionCount(app.pool, ['%california%', '%, ca%', 'ca', '%los angeles%', '%san francisco%', '%bay area%', '%san diego%']),
      getRegionCount(app.pool, ['%texas%', '%, tx%', 'tx', '%austin%', '%dallas%', '%houston%']),
      getFollowerDistribution(app.pool),
    ]);

    const entriesSpaced = ethCounts.filter((_: any, i: number) => i % 14 === 0);

    const lineData = [
      {
        id: '.eth Profiles',
        color: 'var(--text-color-accent)',
        data: entriesSpaced.map((entry: any) => ({
          x: new Intl.DateTimeFormat('en-US', {
            month: 'numeric',
            day: 'numeric',
          }).format(entry.date),
          y: entry.count,
        })),
      },
    ];

    const barData = [
      { region: 'New York', count: newYork, color: 'var(--text-color-accent)' },
      { region: 'California', count: california, color: 'var(--text-color-accent)' },
      { region: 'Texas', count: texas, color: 'var(--text-color-accent)' },
    ];

    const followerDistribution = followerDist.map((entry: any) => ({
      color: 'var(--text-color-accent)',
      count: entry.count,
      group: entry.Followers,
    }));

    reply.send({ lineData, barData, followerDistribution });
  });

  app.get('/api/stats/metadata', async (_request, reply) => {
    const metadata = await fetchMetadata(app.pool);
    reply.send(metadata);
  });
}
