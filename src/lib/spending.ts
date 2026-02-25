import { Database } from 'massive';

const COST_PER_USER_RESOURCE = 0.01;

interface BudgetCheck {
  allowed: boolean;
  reason?: string;
  todaySpend: number;
  monthSpend: number;
  dailyBudget: number;
  monthlyBudget: number;
}

export async function logUsage(
  db: Database,
  endpoint: string,
  resourceCount: number,
  metadata?: Record<string, any>
): Promise<void> {
  const cost = resourceCount * COST_PER_USER_RESOURCE;
  await db.query(
    `INSERT INTO x_api_usage (endpoint, resource_count, estimated_cost, metadata)
     VALUES ($1, $2, $3, $4)`,
    [endpoint, resourceCount, cost, metadata ? JSON.stringify(metadata) : null]
  );
  console.log(`[spending] Logged: ${endpoint} | ${resourceCount} resources | $${cost.toFixed(4)}`);
}

export async function getSpendToday(db: Database): Promise<number> {
  const result = await db.query(
    `SELECT COALESCE(SUM(estimated_cost), 0) AS total
     FROM x_api_usage
     WHERE called_at >= CURRENT_DATE`
  );
  return parseFloat(result[0].total);
}

export async function getSpendThisMonth(db: Database): Promise<number> {
  const result = await db.query(
    `SELECT COALESCE(SUM(estimated_cost), 0) AS total
     FROM x_api_usage
     WHERE called_at >= date_trunc('month', CURRENT_DATE)`
  );
  return parseFloat(result[0].total);
}

export async function getBudget(
  db: Database
): Promise<{ dailyBudget: number; monthlyBudget: number }> {
  const rows = await db.query(
    `SELECT key, value FROM admin_settings WHERE key IN ('daily_budget', 'monthly_budget')`
  );
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  return {
    dailyBudget: parseFloat(map.daily_budget || '10'),
    monthlyBudget: parseFloat(map.monthly_budget || '150'),
  };
}

export async function checkBudget(
  db: Database,
  proposedCost: number
): Promise<BudgetCheck> {
  const [todaySpend, monthSpend, budget] = await Promise.all([
    getSpendToday(db),
    getSpendThisMonth(db),
    getBudget(db),
  ]);

  if (todaySpend + proposedCost > budget.dailyBudget) {
    const reason = `Daily budget exceeded: $${todaySpend.toFixed(2)} spent + $${proposedCost.toFixed(2)} proposed > $${budget.dailyBudget.toFixed(2)} limit`;
    console.warn(`[spending] BLOCKED: ${reason}`);
    return {
      allowed: false,
      reason,
      todaySpend,
      monthSpend,
      ...budget,
    };
  }

  if (monthSpend + proposedCost > budget.monthlyBudget) {
    const reason = `Monthly budget exceeded: $${monthSpend.toFixed(2)} spent + $${proposedCost.toFixed(2)} proposed > $${budget.monthlyBudget.toFixed(2)} limit`;
    console.warn(`[spending] BLOCKED: ${reason}`);
    return {
      allowed: false,
      reason,
      todaySpend,
      monthSpend,
      ...budget,
    };
  }

  return {
    allowed: true,
    todaySpend,
    monthSpend,
    ...budget,
  };
}

export async function getRecentUsage(
  db: Database,
  limit: number = 20
): Promise<any[]> {
  return db.query(
    `SELECT endpoint, resource_count, estimated_cost, called_at, metadata
     FROM x_api_usage
     ORDER BY called_at DESC
     LIMIT $1`,
    [limit]
  );
}
