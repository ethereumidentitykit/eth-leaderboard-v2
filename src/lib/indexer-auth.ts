import { NextApiRequest, NextApiResponse } from 'next';

export function requireIndexerKey(
  req: NextApiRequest,
  res: NextApiResponse
): boolean {
  const key = req.headers['x-indexer-key'];
  const expected = process.env.INDEXER_API_KEY;

  if (!expected) {
    res.status(500).json({ error: 'INDEXER_API_KEY not configured' });
    return false;
  }

  if (key !== expected) {
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return false;
  }

  return true;
}
