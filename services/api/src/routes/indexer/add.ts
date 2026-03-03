import { FastifyInstance } from 'fastify';
import { requireIndexerKey } from '../../middleware/indexer-auth';
import { lookupUserByUsername, profileToDbRow, profileHasEth } from '@eth-leaderboard/xapi';
import { refreshEthView } from '@eth-leaderboard/database';

export function registerIndexerAddRoutes(app: FastifyInstance) {
  app.post('/api/indexer/add', { preHandler: [requireIndexerKey] }, async (request, reply) => {
    const { handle } = (request.body as any) || {};
    if (!handle || typeof handle !== 'string') {
      return reply.status(400).send({ error: 'Missing "handle" in request body' });
    }

    const username = handle.replace(/^@/, '').trim();
    if (!username) {
      return reply.status(400).send({ error: 'Invalid handle' });
    }

    console.log(`[add] Looking up @${username}...`);
    const result = await lookupUserByUsername(username);

    if (result.status !== 200 || !result.data) {
      console.log(`[add] @${username} not found (X API ${result.status})`);
      return reply.status(404).send({
        error: `User @${username} not found`,
        details: result.errors,
      });
    }

    const profile = result.data;

    if (!profileHasEth(profile)) {
      console.log(`[add] @${username} rejected: no .eth (name: "${profile.name}")`);
      return reply.status(400).send({
        error: `@${username} does not have .eth in their display name ("${profile.name}")`,
      });
    }

    const pool = app.pool;
    const row = profileToDbRow(profile);

    try {
      await pool.query(
        `INSERT INTO "Profile" (id, name, handle, description, location, followers, verified, avatar, updated)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           handle = EXCLUDED.handle,
           description = EXCLUDED.description,
           location = EXCLUDED.location,
           followers = EXCLUDED.followers,
           verified = EXCLUDED.verified,
           avatar = EXCLUDED.avatar,
           updated = EXCLUDED.updated`,
        [row.id, row.name, row.handle, row.description, row.location, row.followers, row.verified, row.avatar, row.updated]
      );

      await refreshEthView(pool);

      console.log(`[add] Added @${username} (${profile.name}) — ${profile.public_metrics?.followers_count} followers`);

      reply.send({
        message: `Added @${username}`,
        profile: {
          id: profile.id,
          name: profile.name,
          handle: profile.username,
          followers: profile.public_metrics?.followers_count,
          verified: profile.verified,
        },
      });
    } catch (err: any) {
      console.error(`[add] Error inserting @${username}: ${err.message}`);
      reply.status(500).send({ error: 'Database error' });
    }
  });
}
