/**
 * Quick test: does "vitalik eth" act as AND search on /2/users/search?
 *
 * Expected: returns users with BOTH "vitalik" AND "eth" in their profile.
 * Cost: ~$0.05 (max_results=5)
 *
 * Usage: node test-api/test-and-search.mjs
 */

import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load .env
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
if (!API_KEY || !API_KEY_SECRET || !ACCESS_TOKEN || !ACCESS_TOKEN_SECRET) {
  console.error("Missing OAuth credentials in test-api/.env");
  process.exit(1);
}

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
  const base = "https://api.x.com";
  const url = new URL("/2/users/search", base);
  url.searchParams.set("query", query);
  url.searchParams.set("max_results", String(maxResults));
  url.searchParams.set("user.fields", "name,username,public_metrics,description");

  const queryParams = {};
  for (const [k, v] of url.searchParams.entries()) queryParams[k] = v;

  const auth = buildOAuthHeader("GET", url.origin + url.pathname, queryParams);
  const res = await fetch(url.toString(), { headers: { Authorization: auth } });
  const body = await res.json();

  return { status: res.status, remaining: res.headers.get("x-rate-limit-remaining"), body };
}

async function main() {
  console.log("=== Test: AND search behavior ===\n");

  // Test 1: "vitalik eth" — should find Vitalik with .eth in name
  console.log('Search: "vitalik eth" (max_results=5)');
  const r1 = await search("vitalik eth", 5);
  console.log(`HTTP ${r1.status} | Rate limit remaining: ${r1.remaining}\n`);

  if (r1.body.data) {
    for (const u of r1.body.data) {
      const hasEth = u.name.toLowerCase().includes(".eth");
      console.log(`  ${hasEth ? "✓" : "✗"} @${u.username} — "${u.name}" (${u.public_metrics?.followers_count?.toLocaleString()} followers)`);
    }
    console.log(`\n  ${r1.body.data.length} results, ${r1.body.data.filter(u => u.name.toLowerCase().includes(".eth")).length} have .eth in name`);
  } else {
    console.log("  No data:", JSON.stringify(r1.body, null, 2));
  }

  // Test 2: "gregskril eth" — another known ENS name
  console.log('\n---\nSearch: "gregskril eth" (max_results=5)');
  const r2 = await search("gregskril eth", 5);
  console.log(`HTTP ${r2.status} | Rate limit remaining: ${r2.remaining}\n`);

  if (r2.body.data) {
    for (const u of r2.body.data) {
      const hasEth = u.name.toLowerCase().includes(".eth");
      console.log(`  ${hasEth ? "✓" : "✗"} @${u.username} — "${u.name}" (${u.public_metrics?.followers_count?.toLocaleString()} followers)`);
    }
    console.log(`\n  ${r2.body.data.length} results, ${r2.body.data.filter(u => u.name.toLowerCase().includes(".eth")).length} have .eth in name`);
  } else {
    console.log("  No data:", JSON.stringify(r2.body, null, 2));
  }

  console.log(`\nEstimated cost: $${((r1.body.data?.length || 0) + (r2.body.data?.length || 0)) * 0.01}`);
}

main().catch(console.error);
