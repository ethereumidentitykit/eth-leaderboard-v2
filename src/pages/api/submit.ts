import { NextApiRequest, NextApiResponse } from 'next';
import { getIronSession } from 'iron-session';
import { createPublicClient, http } from 'viem';
import { mainnet } from 'viem/chains';
import { SiweSessionData, sessionOptions } from '../../lib/siwe';
import { trackedLookupByUsername, profileToDbRow, profileHasEth } from '../../lib/xapi';
import getDb from '../../db';

const MAX_PER_DAY = 10;
const HANDLE_CACHE_HOURS = 1;

const ADMIN_WALLETS = new Set(
  (process.env.ADMIN_WALLETS || '').split(',').map(w => w.trim().toLowerCase()).filter(Boolean)
);

const publicClient = createPublicClient({ chain: mainnet, transport: http() });

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const startTime = Date.now();

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {

  const session = await getIronSession<SiweSessionData>(req, res, sessionOptions);
  if (!session.isLoggedIn || !session.address) {
    console.log('[submit] Rejected: not authenticated');
    return res.status(401).json({ error: 'Sign in with Ethereum first' });
  }

  const { handle } = req.body;
  if (!handle || typeof handle !== 'string') {
    console.log(`[submit] Rejected: missing handle | wallet=${session.address}`);
    return res.status(400).json({ error: 'Missing handle' });
  }

  const cleanHandle = handle.replace(/^@/, '').trim().toLowerCase();
  if (!cleanHandle || !/^[a-z0-9_]{1,15}$/i.test(cleanHandle)) {
    console.log(`[submit] Rejected: invalid handle "${handle}" | wallet=${session.address}`);
    return res.status(400).json({ error: 'Invalid Twitter handle' });
  }

  const db = await getDb();
  const wallet = session.address.toLowerCase();
  const isAdmin = ADMIN_WALLETS.has(wallet);
  const tag = `[submit] @${cleanHandle} | wallet=${wallet.slice(0, 10)}…${isAdmin ? ' (admin)' : ''}`;

  if (!isAdmin) {
    const balance = await publicClient.getBalance({ address: session.address });
    if (balance === 0n) {
      console.log(`${tag} | rejected: zero ETH balance`);
      return res.status(403).json({
        error: 'Your wallet must hold ETH to submit profiles',
      });
    }
  }

  // Atomic rate limit — prevents TOCTOU race condition (skipped for admins)
  const inserted = await db.query(
    `INSERT INTO submissions (wallet_address, handle_submitted, result)
     SELECT $1, $2, 'pending'
     WHERE $4 OR (
       SELECT count(*) FROM submissions
       WHERE wallet_address = $1
         AND created_at > NOW() - INTERVAL '24 hours'
     ) < $3
     RETURNING id`,
    [wallet, cleanHandle, MAX_PER_DAY, isAdmin]
  );

  if (inserted.length === 0) {
    console.log(`${tag} | rejected: rate limit (${MAX_PER_DAY}/day)`);
    return res.status(429).json({
      error: `Rate limit reached (${MAX_PER_DAY} per day)`,
      remaining: 0,
    });
  }

  const submissionId = inserted[0].id;
  const updateResult = async (result: string) => {
    await db.query('UPDATE submissions SET result = $1 WHERE id = $2', [result, submissionId]);
  };

  const remaining = await db.query(
    `SELECT $1::int - count(*)::int AS remaining FROM submissions
     WHERE wallet_address = $2 AND created_at > NOW() - INTERVAL '24 hours'`,
    [MAX_PER_DAY, wallet]
  );
  const rem = Math.max(0, remaining[0].remaining);

  // Already on the leaderboard? Allow re-check if stale (null or >30 days)
  const existing = await db.query(
    `SELECT id, handle, eth_current, updated FROM "Profile" WHERE lower(handle) = $1`,
    [cleanHandle]
  );
  const isStale = existing.length > 0 && (
    !existing[0].updated ||
    Date.now() - new Date(existing[0].updated).getTime() > 30 * 24 * 60 * 60 * 1000
  );
  if (existing.length > 0 && existing[0].eth_current && !isStale) {
    await updateResult('already_exists');
    console.log(`${tag} | already_exists | remaining=${rem} | ${Date.now() - startTime}ms`);
    return res.json({
      status: 'already_exists',
      message: `@${cleanHandle} is already on the leaderboard`,
      remaining: rem,
    });
  }

  if (isStale) {
    console.log(`${tag} | re-checking stale profile (last updated: ${existing[0]?.updated || 'never'})`);
  }

  // Check recent submissions cache — skip X API if same handle was looked up recently
  const cached = await db.query(
    `SELECT result FROM submissions
     WHERE handle_submitted = $1
       AND result IN ('not_found', 'no_eth')
       AND created_at > NOW() - INTERVAL '${HANDLE_CACHE_HOURS} hours'
     ORDER BY created_at DESC LIMIT 1`,
    [cleanHandle]
  );
  if (cached.length > 0) {
    const cachedResult = cached[0].result;
    await updateResult(cachedResult);
    const msg = cachedResult === 'not_found'
      ? `@${cleanHandle} not found on Twitter/X`
      : `@${cleanHandle} doesn't have .eth in their profile`;
    console.log(`${tag} | ${cachedResult} (cached) | remaining=${rem} | ${Date.now() - startTime}ms`);
    return res.json({ status: cachedResult, message: msg, remaining: rem });
  }

  console.log(`${tag} | calling X API...`);
  const result = await trackedLookupByUsername(db, cleanHandle);

  if (result.budgetBlocked) {
    await updateResult('budget_blocked');
    console.error(`${tag} | budget_blocked: ${result.budgetReason} | ${Date.now() - startTime}ms`);
    return res.status(503).json({ error: 'Service temporarily unavailable' });
  }

  if (result.status !== 200 || !result.data) {
    await updateResult('not_found');
    console.log(`${tag} | not_found (X API ${result.status}) | remaining=${rem} | ${Date.now() - startTime}ms`);
    return res.json({
      status: 'not_found',
      message: `@${cleanHandle} not found on Twitter/X`,
      remaining: rem,
    });
  }

  const profile = result.data;
  const hasEth = profileHasEth(profile);

  if (!hasEth) {
    await updateResult('no_eth');
    console.log(`${tag} | no_eth (name: "${profile.name}") | remaining=${rem} | ${Date.now() - startTime}ms`);
    return res.json({
      status: 'no_eth',
      message: `@${cleanHandle} doesn't have .eth in their profile`,
      remaining: rem,
    });
  }

  const row = profileToDbRow(profile);
  await db.query(
    `INSERT INTO "Profile" (id, name, handle, description, location, followers, verified, avatar, updated, last_verified, eth_current)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW(), true)
     ON CONFLICT (id) DO UPDATE SET
       name = $2, handle = $3, description = $4, location = $5,
       followers = $6, verified = $7, avatar = $8, updated = NOW(),
       last_verified = NOW(), eth_current = true`,
    [row.id, row.name, row.handle, row.description, row.location, row.followers, row.verified, row.avatar]
  );

  await updateResult('added');

  try {
    await db.query('REFRESH MATERIALIZED VIEW CONCURRENTLY eth');
  } catch {
    try { await db.query('REFRESH MATERIALIZED VIEW eth'); } catch {}
  }

  let position: number | null = null;
  try {
    const rankRow = await db.query(
      `SELECT rank FROM eth WHERE lower(handle) = $1 LIMIT 1`,
      [cleanHandle]
    );
    if (rankRow.length > 0) position = Number(rankRow[0].rank);
  } catch {}

  const inTop1k = position !== null && position <= 1000;

  console.log(`${tag} | ${inTop1k ? 'added' : 'added_outside'} | rank=${position ?? '?'} | followers=${row.followers} | remaining=${rem} | ${Date.now() - startTime}ms`);

  return res.json({
    status: inTop1k ? 'added' : 'added_outside',
    message: inTop1k
      ? `@${cleanHandle} added to the leaderboard at #${position!.toLocaleString('en')}!`
      : `@${cleanHandle} was added but didn't reach the top 1,000`,
    name: row.name,
    followers: row.followers,
    position,
    remaining: rem,
  });

  } catch (err: any) {
    console.error(`[submit] Unhandled error: ${err.message}`, err.stack);
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Something went wrong — try again' });
    }
  }
}
