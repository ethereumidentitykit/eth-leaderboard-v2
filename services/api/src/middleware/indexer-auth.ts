import { FastifyRequest, FastifyReply } from 'fastify';

export async function requireIndexerKey(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const key = request.headers['x-indexer-key'];
  const expected = process.env.INDEXER_API_KEY;

  if (!expected) {
    console.error('[auth] INDEXER_API_KEY not configured');
    reply.status(500).send({ error: 'INDEXER_API_KEY not configured' });
    return;
  }

  if (key !== expected) {
    const ip = request.headers['x-forwarded-for'] || request.ip || 'unknown';
    console.warn(`[auth] Rejected indexer request | ip=${ip} | path=${request.url}`);
    reply.status(401).send({ error: 'Unauthorized' });
    return;
  }
}
