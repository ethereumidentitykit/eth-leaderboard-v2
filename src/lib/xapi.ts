import crypto from 'crypto';

const API_KEY = process.env.X_API_KEY || '';
const API_KEY_SECRET = process.env.X_API_KEY_SECRET || '';
const ACCESS_TOKEN = process.env.X_ACCESS_TOKEN || '';
const ACCESS_TOKEN_SECRET = process.env.X_ACCESS_TOKEN_SECRET || '';

const BASE_URL = 'https://api.x.com';

const USER_FIELDS = [
  'created_at',
  'description',
  'id',
  'location',
  'name',
  'profile_image_url',
  'public_metrics',
  'url',
  'username',
  'verified',
  'verified_type',
].join(',');

function percentEncode(str: string): string {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()
  );
}

function buildOAuthHeader(
  method: string,
  url: string,
  params: Record<string, string> = {}
): string {
  const oauthParams: Record<string, string> = {
    oauth_consumer_key: API_KEY,
    oauth_nonce: crypto.randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: ACCESS_TOKEN,
    oauth_version: '1.0',
  };

  const allParams = { ...params, ...oauthParams };
  const paramString = Object.keys(allParams)
    .sort()
    .map((k) => `${percentEncode(k)}=${percentEncode(allParams[k])}`)
    .join('&');

  const baseString = [
    method.toUpperCase(),
    percentEncode(url),
    percentEncode(paramString),
  ].join('&');

  const signingKey = `${percentEncode(API_KEY_SECRET)}&${percentEncode(ACCESS_TOKEN_SECRET)}`;
  const signature = crypto
    .createHmac('sha1', signingKey)
    .update(baseString)
    .digest('base64');

  oauthParams.oauth_signature = signature;

  return (
    'OAuth ' +
    Object.keys(oauthParams)
      .sort()
      .map((k) => `${percentEncode(k)}="${percentEncode(oauthParams[k])}"`)
      .join(', ')
  );
}

interface XApiResponse<T = any> {
  status: number;
  data: T;
  errors?: any[];
  meta?: any;
  rateLimitRemaining: number | null;
  rateLimitReset: Date | null;
}

export async function xGet<T = any>(
  endpoint: string,
  params: Record<string, string> = {}
): Promise<XApiResponse<T>> {
  const url = new URL(endpoint, BASE_URL);
  const baseUrl = url.origin + url.pathname;

  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  const queryParams: Record<string, string> = {};
  for (const [k, v] of url.searchParams.entries()) {
    queryParams[k] = v;
  }

  const authHeader = buildOAuthHeader('GET', baseUrl, queryParams);
  const startTime = Date.now();
  const res = await fetch(url.toString(), {
    headers: { Authorization: authHeader },
  });

  const body = await res.json();
  const remaining = res.headers.get('x-rate-limit-remaining');
  const reset = res.headers.get('x-rate-limit-reset');
  const elapsed = Date.now() - startTime;

  const rateLimitRemaining = remaining ? parseInt(remaining) : null;
  const rateLimitReset = reset ? new Date(parseInt(reset) * 1000) : null;

  if (res.status !== 200) {
    console.error(`[xapi] ${endpoint} | ${res.status} | ${elapsed}ms | errors: ${JSON.stringify(body.errors || body)}`);
  } else {
    const rlInfo = rateLimitRemaining !== null ? ` | rateLimit=${rateLimitRemaining}` : '';
    console.log(`[xapi] ${endpoint} | ${res.status} | ${elapsed}ms${rlInfo}`);
  }

  if (rateLimitRemaining !== null && rateLimitRemaining <= 5) {
    const resetStr = rateLimitReset ? rateLimitReset.toISOString() : 'unknown';
    console.warn(`[xapi] LOW RATE LIMIT: ${rateLimitRemaining} remaining | resets at ${resetStr}`);
  }

  return {
    status: res.status,
    data: body.data ?? null,
    errors: body.errors,
    meta: body.meta,
    rateLimitRemaining,
    rateLimitReset,
  };
}

export interface XUserProfile {
  id: string;
  name: string;
  username: string;
  description?: string;
  location?: string;
  created_at?: string;
  profile_image_url?: string;
  url?: string;
  verified?: boolean;
  verified_type?: string;
  public_metrics?: {
    followers_count: number;
    following_count: number;
    tweet_count: number;
    listed_count: number;
  };
}

export async function lookupUsersByIds(
  ids: string[]
): Promise<XApiResponse<XUserProfile[]>> {
  return xGet<XUserProfile[]>('/2/users', {
    ids: ids.join(','),
    'user.fields': USER_FIELDS,
  });
}

export async function lookupUserByUsername(
  username: string
): Promise<XApiResponse<XUserProfile>> {
  return xGet<XUserProfile>(`/2/users/by/username/${username}`, {
    'user.fields': USER_FIELDS,
  });
}

export async function searchUsers(
  query: string,
  nextToken?: string
): Promise<XApiResponse<XUserProfile[]>> {
  const params: Record<string, string> = {
    query,
    max_results: '100',
    'user.fields': USER_FIELDS,
  };
  if (nextToken) {
    params.next_token = nextToken;
  }
  return xGet<XUserProfile[]>('/2/users/search', params);
}

export function extractEns(text: string): string | null {
  try {
    const match = text.toLowerCase().match(/[^\s(｜|]+\.eth/i);
    if (!match) return null;
    return match[0].replace(/ξ/g, 'e');
  } catch {
    return null;
  }
}

export function profileExtractEns(profile: XUserProfile): string | null {
  return (
    extractEns(profile.name || '') ??
    extractEns(profile.description || '') ??
    extractEns(profile.location || '') ??
    null
  );
}

export function profileToDbRow(profile: XUserProfile) {
  return {
    id: profile.id,
    name: profile.name,
    handle: profile.username,
    description: profile.description || null,
    location: profile.location || null,
    followers: profile.public_metrics?.followers_count ?? 0,
    verified: profile.verified ?? false,
    avatar: profile.profile_image_url || null,
    updated: new Date(),
  };
}

export function profileHasEth(profile: XUserProfile): boolean {
  return profileExtractEns(profile) !== null;
}

import { Database } from 'massive';
import { checkBudget, logUsage } from './spending';

const COST_PER_RESOURCE = 0.01;

interface TrackedResponse<T> extends XApiResponse<T> {
  cost: number;
  budgetBlocked?: boolean;
  budgetReason?: string;
}

export async function trackedLookupByIds(
  db: Database,
  ids: string[]
): Promise<TrackedResponse<XUserProfile[]>> {
  const proposedCost = ids.length * COST_PER_RESOURCE;
  const budget = await checkBudget(db, proposedCost);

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

  await logUsage(db, 'GET /2/users', resourceCount, {
    requested: ids.length,
    returned: result.data?.length ?? 0,
    errors: result.errors?.length ?? 0,
  });

  return { ...result, cost: resourceCount * COST_PER_RESOURCE };
}

export async function trackedLookupByUsername(
  db: Database,
  username: string
): Promise<TrackedResponse<XUserProfile>> {
  const proposedCost = COST_PER_RESOURCE;
  const budget = await checkBudget(db, proposedCost);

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

  await logUsage(db, `GET /2/users/by/username/${username}`, resourceCount);

  return { ...result, cost: resourceCount * COST_PER_RESOURCE };
}
