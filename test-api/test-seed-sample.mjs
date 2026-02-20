/**
 * Test: search for 10 ENS names from the seed list using "name eth" AND search.
 * Pick a mix from List A and B to test variety.
 *
 * Cost: ~10 × 5 results × $0.01 = ~$0.50
 */

import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

try {
  const envContent = fs.readFileSync(path.join(__dirname, ".env"), "utf-8");
  for (const line of envContent.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, "");
    if (val) process.env[key] = val;
  }
} catch {}

const { API_KEY, API_KEY_SECRET, ACCESS_TOKEN, ACCESS_TOKEN_SECRET } = process.env;

function percentEncode(str) {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}

function buildOAuthHeader(method, url, params = {}) {
  const oauthParams = {
    oauth_consumer_key: API_KEY,
    oauth_nonce: crypto.randomBytes(16).toString("hex"),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: ACCESS_TOKEN,
    oauth_version: "1.0",
  };
  const allParams = { ...params, ...oauthParams };
  const paramString = Object.keys(allParams).sort()
    .map((k) => `${percentEncode(k)}=${percentEncode(allParams[k])}`).join("&");
  const baseString = [method.toUpperCase(), percentEncode(url), percentEncode(paramString)].join("&");
  const signingKey = `${percentEncode(API_KEY_SECRET)}&${percentEncode(ACCESS_TOKEN_SECRET)}`;
  oauthParams.oauth_signature = crypto.createHmac("sha1", signingKey).update(baseString).digest("base64");
  return "OAuth " + Object.keys(oauthParams).sort()
    .map((k) => `${percentEncode(k)}="${percentEncode(oauthParams[k])}"`).join(", ");
}

async function search(query, maxResults = 5) {
  const url = new URL("/2/users/search", "https://api.x.com");
  url.searchParams.set("query", query);
  url.searchParams.set("max_results", String(maxResults));
  url.searchParams.set("user.fields", "name,username,public_metrics");

  const queryParams = {};
  for (const [k, v] of url.searchParams.entries()) queryParams[k] = v;

  const auth = buildOAuthHeader("GET", url.origin + url.pathname, queryParams);
  const res = await fetch(url.toString(), { headers: { Authorization: auth } });
  const body = await res.json();

  return {
    status: res.status,
    remaining: res.headers.get("x-rate-limit-remaining"),
    data: body.data || [],
    errors: body.errors,
  };
}

const SAMPLE = [
  "vitalik.eth",
  "sassal.eth",
  "chainlinkgod.eth",
  "balajis.eth",
  "coopahtroopa.eth",
  "tetranode.eth",
  "horsefacts.eth",
  "limone.eth",
  "koeppelmann.eth",
  "richerd.eth",
];

async function main() {
  console.log("=== Seed sample test: 10 ENS names ===\n");

  let totalResults = 0;
  let found = 0;
  let notFound = 0;

  for (const ens of SAMPLE) {
    const namePart = ens.replace(/\.eth$/, "").replace(/\.xyz$/, "");
    const query = `${namePart} eth`;

    const res = await search(query, 5);
    totalResults += res.data.length;

    const exactMatch = res.data.find(
      (u) => u.name.toLowerCase().includes(ens.toLowerCase())
    );

    if (exactMatch) {
      found++;
      console.log(
        `✓ ${ens} → @${exactMatch.username} "${exactMatch.name}" (${exactMatch.public_metrics?.followers_count?.toLocaleString()} followers)`
      );
    } else {
      notFound++;
      console.log(`✗ ${ens} → NOT FOUND in top 5 results:`);
      for (const u of res.data) {
        console.log(`    @${u.username} — "${u.name}"`);
      }
      if (res.data.length === 0) console.log(`    (no results)`);
    }

    console.log(`  Rate limit: ${res.remaining}`);

    // Small delay between requests
    await new Promise((r) => setTimeout(r, 200));
  }

  console.log(`\n=== Summary ===`);
  console.log(`Found:     ${found}/${SAMPLE.length}`);
  console.log(`Not found: ${notFound}/${SAMPLE.length}`);
  console.log(`Total API results: ${totalResults}`);
  console.log(`Estimated cost: $${(totalResults * 0.01).toFixed(2)}`);
}

main().catch(console.error);
