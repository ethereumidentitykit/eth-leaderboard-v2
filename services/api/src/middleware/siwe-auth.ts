import { FastifyRequest, FastifyReply } from 'fastify';
import { getIronSession } from 'iron-session';
import { SiweSessionData, sessionOptions } from '../plugins/session';

export async function requireSiweAuth(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const session = await getIronSession<SiweSessionData>(
    request.raw,
    reply.raw,
    sessionOptions
  );

  if (!session.isLoggedIn || !session.address) {
    console.log('[submit] Rejected: not authenticated');
    reply.status(401).send({ error: 'Sign in with Ethereum first' });
    return;
  }

  // Attach session data to request for downstream use
  (request as any).siweSession = session;
}
