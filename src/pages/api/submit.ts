import { NextApiRequest, NextApiResponse } from 'next';
import { getIronSession } from 'iron-session';
import { SiweSessionData, sessionOptions } from '../../lib/siwe';
import { trackedLookupByUsername, profileToDbRow, profileHasEth } from '../../lib/xapi';
import getDb from '../../db';

const MAX_PER_DAY = 5;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const session = await getIronSession<SiweSessionData>(req, res, sessionOptions);
  if (!session.isLoggedIn || !session.address) {
    return res.status(401).json({ error: 'Sign in with Ethereum first' });
  }

  const { handle } = req.body;
  if (!handle || typeof handle !== 'string') {
    return res.status(400).json({ error: 'Missing handle' });
  }

  const cleanHandle = handle.replace(/^@/, '').trim().toLowerCase();
  if (!cleanHandle || !/^[a-z0-9_]{1,15}$/i.test(cleanHandle)) {
    return res.status(400).json({ error: 'Invalid Twitter handle' });
  }

  const db = await getDb();
  const wallet = session.address.toLowerCase();

  const todayCount = await db.query(
    `SELECT count(*)::int AS cnt FROM submissions WHERE wallet_address = $1 AND created_at > NOW() - INTERVAL '24 hours'`,
    [wallet]
  );
  const used = todayCount[0].cnt;
  if (used >= MAX_PER_DAY) {
    return res.status(429).json({
      error: `Rate limit reached (${MAX_PER_DAY} per day)`,
      remaining: 0,
    });
  }

  const existing = await db.query(
    `SELECT id, handle, eth_current FROM "Profile" WHERE lower(handle) = $1`,
    [cleanHandle]
  );
  if (existing.length > 0 && existing[0].eth_current) {
    await db.query(
      `INSERT INTO submissions (wallet_address, handle_submitted, result) VALUES ($1, $2, $3)`,
      [wallet, cleanHandle, 'already_exists']
    );
    return res.json({
      status: 'already_exists',
      message: `@${cleanHandle} is already on the leaderboard`,
      remaining: MAX_PER_DAY - used - 1,
    });
  }

  const result = await trackedLookupByUsername(db, cleanHandle);

  if (result.budgetBlocked) {
    return res.status(503).json({ error: 'Service temporarily unavailable' });
  }

  if (result.status !== 200 || !result.data) {
    await db.query(
      `INSERT INTO submissions (wallet_address, handle_submitted, result) VALUES ($1, $2, $3)`,
      [wallet, cleanHandle, 'not_found']
    );
    return res.json({
      status: 'not_found',
      message: `@${cleanHandle} not found on Twitter/X`,
      remaining: MAX_PER_DAY - used - 1,
    });
  }

  const profile = result.data;
  const hasEth = profileHasEth(profile);

  if (!hasEth) {
    await db.query(
      `INSERT INTO submissions (wallet_address, handle_submitted, result) VALUES ($1, $2, $3)`,
      [wallet, cleanHandle, 'no_eth']
    );
    return res.json({
      status: 'no_eth',
      message: `@${cleanHandle} doesn't have .eth in their profile`,
      remaining: MAX_PER_DAY - used - 1,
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

  await db.query(
    `INSERT INTO submissions (wallet_address, handle_submitted, result) VALUES ($1, $2, $3)`,
    [wallet, cleanHandle, 'added']
  );

  try {
    await db.query('REFRESH MATERIALIZED VIEW CONCURRENTLY eth');
  } catch {
    try { await db.query('REFRESH MATERIALIZED VIEW eth'); } catch {}
  }

  return res.json({
    status: 'added',
    message: `@${cleanHandle} added to the leaderboard!`,
    name: row.name,
    followers: row.followers,
    remaining: MAX_PER_DAY - used - 1,
  });
}
