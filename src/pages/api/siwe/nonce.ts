import { NextApiRequest, NextApiResponse } from 'next';
import { getIronSession } from 'iron-session';
import { generateSiweNonce } from 'viem/siwe';
import { SiweSessionData, sessionOptions } from '../../../lib/siwe';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const session = await getIronSession<SiweSessionData>(req, res, sessionOptions);
    const nonce = generateSiweNonce();
    session.nonce = nonce;
    session.isLoggedIn = false;
    await session.save();
    console.log('[siwe/nonce] Generated nonce');
    res.json({ nonce });
  } catch (error) {
    console.error('[siwe/nonce] Error:', error);
    res.status(500).json({ error: 'Failed to generate nonce' });
  }
}
