import { FastifyInstance } from 'fastify';
import { getIronSession } from 'iron-session';
import { createPublicClient, Hex, http } from 'viem';
import { mainnet } from 'viem/chains';
import { parseSiweMessage, verifySiweMessage } from 'viem/siwe';
import { SiweSessionData, sessionOptions } from '../../plugins/session';

const publicClient = createPublicClient({ chain: mainnet, transport: http() });

export function registerSiweVerifyRoutes(app: FastifyInstance) {
  app.post('/api/siwe/verify', async (request, reply) => {
    try {
      const { message, signature } = request.body as { message?: string; signature?: string };
      if (!message || !signature) {
        return reply.status(400).send({ ok: false, error: 'Missing message or signature' });
      }

      const session = await getIronSession<SiweSessionData>(
        request.raw,
        reply.raw,
        sessionOptions
      );
      if (!session.nonce) {
        return reply.status(400).send({ ok: false, error: 'No nonce found. Call GET /api/siwe/nonce first.' });
      }

      const origin = request.headers.origin || '';
      const expectedDomain = origin ? new URL(origin).host : (request.headers.host || '');
      const parsed = parseSiweMessage(message);

      const isValid = await verifySiweMessage(publicClient, {
        message,
        signature: signature as Hex,
        domain: expectedDomain,
        nonce: session.nonce,
      });

      if (!isValid) {
        console.log(`[siwe/verify] Invalid signature for ${parsed.address}`);
        return reply.status(400).send({ ok: false, error: 'Invalid signature' });
      }

      const signedInAt = Date.now();
      session.address = parsed.address!;
      session.chainId = parsed.chainId!;
      session.isLoggedIn = true;
      session.signedInAt = signedInAt;
      session.nonce = undefined;
      await session.save();

      console.log(`[siwe/verify] Signed in: ${parsed.address} (chain ${parsed.chainId})`);
      reply.send({ ok: true, address: parsed.address, chainId: parsed.chainId, signedInAt });
    } catch (error) {
      console.error('[siwe/verify] Error:', error);
      reply.status(500).send({ ok: false, error: 'Verification failed' });
    }
  });
}
