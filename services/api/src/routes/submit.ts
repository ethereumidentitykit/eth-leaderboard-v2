import { FastifyInstance } from 'fastify';
import { getIronSession } from 'iron-session';
import { createPublicClient, http } from 'viem';
import { mainnet } from 'viem/chains';
import { SiweSessionData, sessionOptions } from '../plugins/session';
import { trackedLookupByUsername, profileToDbRow, profileHasEth } from '@eth-leaderboard/xapi';
import {
  insertSubmissionWithRateLimit,
  updateSubmissionResult,
  getRemainingSubmissions,
  getCachedSubmissionResult,
  getExistingProfile,
  getProfileRank,
  upsertProfile,
  refreshEthView,
} from '@eth-leaderboard/database';
import { MAX_SUBMISSIONS_PER_DAY, HANDLE_CACHE_HOURS } from '@eth-leaderboard/shared';

const ADMIN_WALLETS = new Set(
  (process.env.ADMIN_WALLETS || '').split(',').map(w => w.trim().toLowerCase()).filter(Boolean)
);

const publicClient = createPublicClient({ chain: mainnet, transport: http() });

export function registerSubmitRoutes(app: FastifyInstance) {
  app.post('/api/submit', async (request, reply) => {
    const startTime = Date.now();

    const session = await getIronSession<SiweSessionData>(
      request.raw,
      reply.raw,
      sessionOptions
    );
    if (!session.isLoggedIn || !session.address) {
      console.log('[submit] Rejected: not authenticated');
      return reply.status(401).send({ error: 'Sign in with Ethereum first' });
    }

    const { handle } = request.body as { handle?: string };
    if (!handle || typeof handle !== 'string') {
      console.log(`[submit] Rejected: missing handle | wallet=${session.address}`);
      return reply.status(400).send({ error: 'Missing handle' });
    }

    const cleanHandle = handle.replace(/^@/, '').trim().toLowerCase();
    if (!cleanHandle || !/^[a-z0-9_]{1,15}$/i.test(cleanHandle)) {
      console.log(`[submit] Rejected: invalid handle "${handle}" | wallet=${session.address}`);
      return reply.status(400).send({ error: 'Invalid Twitter handle' });
    }

    const pool = app.pool;
    const wallet = session.address.toLowerCase();
    const isAdmin = ADMIN_WALLETS.has(wallet);
    const tag = `[submit] @${cleanHandle} | wallet=${wallet.slice(0, 10)}…${isAdmin ? ' (admin)' : ''}`;

    if (!isAdmin) {
      const balance = await publicClient.getBalance({ address: session.address });
      if (balance === 0n) {
        console.log(`${tag} | rejected: zero ETH balance`);
        return reply.status(403).send({
          error: 'Your wallet must hold ETH to submit profiles',
        });
      }
    }

    const inserted = await insertSubmissionWithRateLimit(pool, wallet, cleanHandle, MAX_SUBMISSIONS_PER_DAY, isAdmin);

    if (!inserted) {
      console.log(`${tag} | rejected: rate limit (${MAX_SUBMISSIONS_PER_DAY}/day)`);
      return reply.status(429).send({
        error: `Rate limit reached (${MAX_SUBMISSIONS_PER_DAY} per day)`,
        remaining: 0,
      });
    }

    const submissionId = inserted.id;
    const rem = await getRemainingSubmissions(pool, MAX_SUBMISSIONS_PER_DAY, wallet);

    const existing = await getExistingProfile(pool, cleanHandle);
    const isStale = existing && (
      !existing.updated ||
      Date.now() - new Date(existing.updated).getTime() > 30 * 24 * 60 * 60 * 1000
    );
    if (existing && existing.eth_current && !isStale) {
      await updateSubmissionResult(pool, submissionId, 'already_exists');
      console.log(`${tag} | already_exists | remaining=${rem} | ${Date.now() - startTime}ms`);
      return reply.send({
        status: 'already_exists',
        message: `@${cleanHandle} is already on the leaderboard`,
        remaining: rem,
      });
    }

    if (isStale) {
      console.log(`${tag} | re-checking stale profile (last updated: ${existing?.updated || 'never'})`);
    }

    const cached = await getCachedSubmissionResult(pool, cleanHandle, HANDLE_CACHE_HOURS);
    if (cached) {
      await updateSubmissionResult(pool, submissionId, cached);
      const msg = cached === 'not_found'
        ? `@${cleanHandle} not found on Twitter/X`
        : `@${cleanHandle} doesn't have .eth in their profile`;
      console.log(`${tag} | ${cached} (cached) | remaining=${rem} | ${Date.now() - startTime}ms`);
      return reply.send({ status: cached, message: msg, remaining: rem });
    }

    console.log(`${tag} | calling X API...`);
    const result = await trackedLookupByUsername(pool, cleanHandle);

    if (result.budgetBlocked) {
      await updateSubmissionResult(pool, submissionId, 'budget_blocked');
      console.error(`${tag} | budget_blocked: ${result.budgetReason} | ${Date.now() - startTime}ms`);
      return reply.status(503).send({ error: 'Service temporarily unavailable' });
    }

    if (result.status !== 200 || !result.data) {
      await updateSubmissionResult(pool, submissionId, 'not_found');
      console.log(`${tag} | not_found (X API ${result.status}) | remaining=${rem} | ${Date.now() - startTime}ms`);
      return reply.send({
        status: 'not_found',
        message: `@${cleanHandle} not found on Twitter/X`,
        remaining: rem,
      });
    }

    const profile = result.data;
    const hasEth = profileHasEth(profile);

    if (!hasEth) {
      await updateSubmissionResult(pool, submissionId, 'no_eth');
      console.log(`${tag} | no_eth (name: "${profile.name}") | remaining=${rem} | ${Date.now() - startTime}ms`);
      return reply.send({
        status: 'no_eth',
        message: `@${cleanHandle} doesn't have .eth in their profile`,
        remaining: rem,
      });
    }

    const row = profileToDbRow(profile);
    await upsertProfile(pool, row);
    await updateSubmissionResult(pool, submissionId, 'added');
    await refreshEthView(pool);

    const position = await getProfileRank(pool, cleanHandle);
    const inTop1k = position !== null && position <= 1000;

    console.log(`${tag} | ${inTop1k ? 'added' : 'added_outside'} | rank=${position ?? '?'} | followers=${row.followers} | remaining=${rem} | ${Date.now() - startTime}ms`);

    return reply.send({
      status: inTop1k ? 'added' : 'added_outside',
      message: inTop1k
        ? `@${cleanHandle} added to the leaderboard at #${position!.toLocaleString('en')}!`
        : `@${cleanHandle} was added but didn't reach the top 1,000`,
      name: row.name,
      followers: row.followers,
      position,
      remaining: rem,
    });
  });
}
