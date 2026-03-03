import { FastifyInstance } from 'fastify';
import { getIronSession } from 'iron-session';
import { generateSiweNonce } from 'viem/siwe';
import { SiweSessionData, sessionOptions } from '../../plugins/session';

export function registerSiweRoutes(app: FastifyInstance) {
  app.get('/api/siwe/nonce', async (request, reply) => {
    try {
      const session = await getIronSession<SiweSessionData>(
        request.raw,
        reply.raw,
        sessionOptions
      );
      const nonce = generateSiweNonce();
      session.nonce = nonce;
      session.isLoggedIn = false;
      await session.save();
      console.log('[siwe/nonce] Generated nonce');
      reply.send({ nonce });
    } catch (error) {
      console.error('[siwe/nonce] Error:', error);
      reply.status(500).send({ error: 'Failed to generate nonce' });
    }
  });
}
