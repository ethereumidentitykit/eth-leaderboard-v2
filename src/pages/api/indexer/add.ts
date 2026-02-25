import { NextApiRequest, NextApiResponse } from 'next';
import { requireIndexerKey } from '../../../lib/indexer-auth';
import { lookupUserByUsername, profileToDbRow, profileHasEth } from '../../../lib/xapi';
import getDb from '../../../db';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (!requireIndexerKey(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const handle = req.body?.handle;
  if (!handle || typeof handle !== 'string') {
    res.status(400).json({ error: 'Missing "handle" in request body' });
    return;
  }

  const username = handle.replace(/^@/, '').trim();
  if (!username) {
    res.status(400).json({ error: 'Invalid handle' });
    return;
  }

  console.log(`[add] Looking up @${username}...`);
  const result = await lookupUserByUsername(username);

  if (result.status !== 200 || !result.data) {
    console.log(`[add] @${username} not found (X API ${result.status})`);
    res.status(404).json({
      error: `User @${username} not found`,
      details: result.errors,
    });
    return;
  }

  const profile = result.data;

  if (!profileHasEth(profile)) {
    console.log(`[add] @${username} rejected: no .eth (name: "${profile.name}")`);
    res.status(400).json({
      error: `@${username} does not have .eth in their display name ("${profile.name}")`,
    });
    return;
  }

  const db = await getDb();
  const row = profileToDbRow(profile);

  try {
    await db.query(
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
      [
        row.id,
        row.name,
        row.handle,
        row.description,
        row.location,
        row.followers,
        row.verified,
        row.avatar,
        row.updated,
      ]
    );

    await db.query('REFRESH MATERIALIZED VIEW eth');

    console.log(`[add] Added @${username} (${profile.name}) — ${profile.public_metrics?.followers_count} followers`);

    res.status(200).json({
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
    res.status(500).json({ error: 'Database error' });
  }
}
