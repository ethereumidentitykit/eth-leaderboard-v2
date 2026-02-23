import dotenv from 'dotenv';
dotenv.config();

import crypto from 'crypto';

const API_KEY = process.env.X_API_KEY || '';
const API_KEY_SECRET = process.env.X_API_KEY_SECRET || '';
const ACCESS_TOKEN = process.env.X_ACCESS_TOKEN || '';
const ACCESS_TOKEN_SECRET = process.env.X_ACCESS_TOKEN_SECRET || '';

console.log(`API_KEY: ${API_KEY.length} chars`);
console.log(`API_KEY_SECRET: ${API_KEY_SECRET.length} chars`);
console.log(`ACCESS_TOKEN: ${ACCESS_TOKEN.length} chars`);
console.log(`ACCESS_TOKEN_SECRET: ${ACCESS_TOKEN_SECRET.length} chars\n`);

function percentEncode(str: string): string {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()
  );
}

async function main() {
  const testId = '295218901';
  const baseUrl = 'https://api.x.com/2/users';
  const params: Record<string, string> = {
    ids: testId,
    'user.fields': 'name,username,public_metrics,verified',
  };

  const oauthParams: Record<string, string> = {
    oauth_consumer_key: API_KEY,
    oauth_nonce: crypto.randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: ACCESS_TOKEN,
    oauth_version: '1.0',
  };

  const allParams = { ...params, ...oauthParams };
  const paramString = Object.keys(allParams)
    .sort()
    .map((k) => `${percentEncode(k)}=${percentEncode(allParams[k])}`)
    .join('&');

  const baseString = ['GET', percentEncode(baseUrl), percentEncode(paramString)].join('&');
  const signingKey = `${percentEncode(API_KEY_SECRET)}&${percentEncode(ACCESS_TOKEN_SECRET)}`;
  const signature = crypto.createHmac('sha1', signingKey).update(baseString).digest('base64');
  oauthParams.oauth_signature = signature;

  const authHeader =
    'OAuth ' +
    Object.keys(oauthParams)
      .sort()
      .map((k) => `${percentEncode(k)}="${percentEncode(oauthParams[k])}"`)
      .join(', ');

  const fullUrl = `${baseUrl}?ids=${testId}&user.fields=name,username,public_metrics,verified`;
  console.log(`Calling: ${fullUrl}\n`);

  const res = await fetch(fullUrl, { headers: { Authorization: authHeader } });
  const body = await res.text();

  console.log(`Status: ${res.status}`);
  console.log(`Body: ${body}\n`);

  if (res.status === 200) {
    const json = JSON.parse(body);
    const p = json.data?.[0];
    if (p) {
      const hasEth = p.name.toLowerCase().includes('.eth');
      console.log(`Name:      ${p.name}`);
      console.log(`Handle:    @${p.username}`);
      console.log(`Followers: ${p.public_metrics?.followers_count?.toLocaleString()}`);
      console.log(`Has .eth:  ${hasEth}`);
    }
  }

  process.exit(res.status === 200 ? 0 : 1);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
