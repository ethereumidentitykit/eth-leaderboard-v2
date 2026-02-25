import { NextApiRequest, NextApiResponse } from 'next';
import { getIronSession } from 'iron-session';
import { createPublicClient, Hex, http } from 'viem';
import { mainnet } from 'viem/chains';
import { parseSiweMessage, verifySiweMessage } from 'viem/siwe';
import { SiweSessionData, sessionOptions } from '../../../lib/siwe';

const publicClient = createPublicClient({ chain: mainnet, transport: http() });

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { message, signature } = req.body;
    if (!message || !signature) {
      return res.status(400).json({ ok: false, error: 'Missing message or signature' });
    }

    const session = await getIronSession<SiweSessionData>(req, res, sessionOptions);
    if (!session.nonce) {
      return res.status(400).json({ ok: false, error: 'No nonce found. Call GET /api/siwe/nonce first.' });
    }

    const expectedDomain = req.headers.host || '';
    const parsed = parseSiweMessage(message);

    const isValid = await verifySiweMessage(publicClient, {
      message,
      signature: signature as Hex,
      domain: expectedDomain,
      nonce: session.nonce,
    });

    if (!isValid) {
      console.log(`[siwe/verify] Invalid signature for ${parsed.address}`);
      return res.status(400).json({ ok: false, error: 'Invalid signature' });
    }

    const signedInAt = Date.now();
    session.address = parsed.address!;
    session.chainId = parsed.chainId!;
    session.isLoggedIn = true;
    session.signedInAt = signedInAt;
    session.nonce = undefined;
    await session.save();

    console.log(`[siwe/verify] Signed in: ${parsed.address} (chain ${parsed.chainId})`);
    res.json({ ok: true, address: parsed.address, chainId: parsed.chainId, signedInAt });
  } catch (error) {
    console.error('[siwe/verify] Error:', error);
    res.status(500).json({ ok: false, error: 'Verification failed' });
  }
}
