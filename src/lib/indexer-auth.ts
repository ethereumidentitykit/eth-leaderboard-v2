import { NextApiRequest, NextApiResponse } from 'next';

export function requireIndexerKey(
  req: NextApiRequest,
  res: NextApiResponse
): boolean {
  const key = req.headers['x-indexer-key'];
  const expected = process.env.INDEXER_API_KEY;

  if (!expected) {
    console.error('[auth] INDEXER_API_KEY not configured');
    res.status(500).json({ error: 'INDEXER_API_KEY not configured' });
    return false;
  }

  if (key !== expected) {
    const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown';
    console.warn(`[auth] Rejected indexer request | ip=${ip} | path=${req.url}`);
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }

  return true;
}
