import { FastifyInstance } from 'fastify';
import { requireIndexerKey } from '../../middleware/indexer-auth';
import { getSpendToday, getSpendThisMonth, getBudget, getRecentUsage } from '@eth-leaderboard/database';

export function registerIndexerUsageRoutes(app: FastifyInstance) {
  app.get('/api/indexer/usage', { preHandler: [requireIndexerKey] }, async (_request, reply) => {
    const pool = app.pool;

    const [todaySpend, monthSpend, budget, recentCalls] = await Promise.all([
      getSpendToday(pool),
      getSpendThisMonth(pool),
      getBudget(pool),
      getRecentUsage(pool, 20),
    ]);

    console.log(`[usage] Queried | today=$${todaySpend.toFixed(2)}/$${budget.dailyBudget.toFixed(2)} | month=$${monthSpend.toFixed(2)}/$${budget.monthlyBudget.toFixed(2)}`);

    reply.send({
      today: {
        spent: `$${todaySpend.toFixed(2)}`,
        budget: `$${budget.dailyBudget.toFixed(2)}`,
        remaining: `$${Math.max(0, budget.dailyBudget - todaySpend).toFixed(2)}`,
      },
      month: {
        spent: `$${monthSpend.toFixed(2)}`,
        budget: `$${budget.monthlyBudget.toFixed(2)}`,
        remaining: `$${Math.max(0, budget.monthlyBudget - monthSpend).toFixed(2)}`,
      },
      recent_calls: recentCalls,
    });
  });
}
