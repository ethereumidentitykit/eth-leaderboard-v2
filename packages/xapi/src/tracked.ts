import type { Pool } from 'pg';
import { XApiResponse, XUserProfile } from './client';
import { lookupUsersByIds, lookupUserByUsername } from './users';
import { checkBudget, logUsage } from '@eth-leaderboard/database';
import { COST_PER_RESOURCE } from '@eth-leaderboard/shared';

interface TrackedResponse<T> extends XApiResponse<T> {
  cost: number;
  budgetBlocked?: boolean;
  budgetReason?: string;
}

export async function trackedLookupByIds(
  pool: Pool,
  ids: string[]
): Promise<TrackedResponse<XUserProfile[]>> {
  const proposedCost = ids.length * COST_PER_RESOURCE;
  const budget = await checkBudget(pool, proposedCost);

  if (!budget.allowed) {
    console.warn(`[xapi] Budget blocked batch lookup (${ids.length} ids): ${budget.reason}`);
    return {
      status: 429,
      data: null as any,
      rateLimitRemaining: null,
      rateLimitReset: null,
      cost: 0,
      budgetBlocked: true,
      budgetReason: budget.reason,
    };
  }

  const result = await lookupUsersByIds(ids);
  const resourceCount = (result.data?.length ?? 0) + (result.errors?.length ?? 0);

  await logUsage(pool, 'GET /2/users', resourceCount, {
    requested: ids.length,
    returned: result.data?.length ?? 0,
    errors: result.errors?.length ?? 0,
  });

  return { ...result, cost: resourceCount * COST_PER_RESOURCE };
}

export async function trackedLookupByUsername(
  pool: Pool,
  username: string
): Promise<TrackedResponse<XUserProfile>> {
  const proposedCost = COST_PER_RESOURCE;
  const budget = await checkBudget(pool, proposedCost);

  if (!budget.allowed) {
    console.warn(`[xapi] Budget blocked username lookup @${username}: ${budget.reason}`);
    return {
      status: 429,
      data: null as any,
      rateLimitRemaining: null,
      rateLimitReset: null,
      cost: 0,
      budgetBlocked: true,
      budgetReason: budget.reason,
    };
  }

  const result = await lookupUserByUsername(username);
  const resourceCount = result.data ? 1 : 0;

  await logUsage(pool, `GET /2/users/by/username/${username}`, resourceCount);

  return { ...result, cost: resourceCount * COST_PER_RESOURCE };
}
