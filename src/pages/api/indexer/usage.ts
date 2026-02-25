import { NextApiRequest, NextApiResponse } from 'next';
import { requireIndexerKey } from '../../../lib/indexer-auth';
import { getSpendToday, getSpendThisMonth, getBudget, getRecentUsage } from '../../../lib/spending';
import getDb from '../../../db';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (!requireIndexerKey(req, res)) return;
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const db = await getDb();

  const [todaySpend, monthSpend, budget, recentCalls] = await Promise.all([
    getSpendToday(db),
    getSpendThisMonth(db),
    getBudget(db),
    getRecentUsage(db, 20),
  ]);

  console.log(`[usage] Queried | today=$${todaySpend.toFixed(2)}/$${budget.dailyBudget.toFixed(2)} | month=$${monthSpend.toFixed(2)}/$${budget.monthlyBudget.toFixed(2)}`);

  res.status(200).json({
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
}
