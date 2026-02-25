import { NextApiRequest, NextApiResponse } from 'next';
import { getIronSession } from 'iron-session';
import { SiweSessionData, defaultSession, sessionOptions } from '../../../lib/siwe';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const session = await getIronSession<SiweSessionData>(req, res, sessionOptions);

  if (req.method === 'GET') {
    if (session.isLoggedIn && session.address) {
      return res.json({
        isLoggedIn: true,
        address: session.address,
        chainId: session.chainId,
        signedInAt: session.signedInAt,
      });
    }
    return res.json(defaultSession);
  }

  if (req.method === 'DELETE') {
    console.log(`[siwe/session] Signed out: ${session.address || 'unknown'}`);
    session.destroy();
    return res.json({ ok: true });
  }

  res.status(405).json({ error: 'Method not allowed' });
}
