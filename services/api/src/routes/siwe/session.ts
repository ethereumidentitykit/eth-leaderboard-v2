import { FastifyInstance } from 'fastify';
import { getIronSession } from 'iron-session';
import { SiweSessionData, defaultSession, sessionOptions } from '../../plugins/session';

export function registerSiweSessionRoutes(app: FastifyInstance) {
  app.get('/api/siwe/session', async (request, reply) => {
    const session = await getIronSession<SiweSessionData>(
      request.raw,
      reply.raw,
      sessionOptions
    );

    if (session.isLoggedIn && session.address) {
      return reply.send({
        isLoggedIn: true,
        address: session.address,
        chainId: session.chainId,
        signedInAt: session.signedInAt,
      });
    }
    return reply.send(defaultSession);
  });

  app.delete('/api/siwe/session', async (request, reply) => {
    const session = await getIronSession<SiweSessionData>(
      request.raw,
      reply.raw,
      sessionOptions
    );
    console.log(`[siwe/session] Signed out: ${session.address || 'unknown'}`);
    session.destroy();
    return reply.send({ ok: true });
  });
}
