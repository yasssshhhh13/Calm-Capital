/**
 * Fixed-window rate limiter.
 *
 * Uses Upstash / Vercel KV (REST) when configured so limits hold across all
 * serverless instances; otherwise falls back to a per-instance in-memory map
 * (good enough for local dev, weaker on Vercel).
 */

const memCounters = new Map();

export function kvConfig() {
  const url =
    process.env.KV_REST_API_URL ||
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.STORAGE_REST_API_URL ||
    process.env.STORAGE_URL;
  const token =
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.STORAGE_REST_API_TOKEN ||
    process.env.STORAGE_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

async function kvIncrWithTtl(kv, key, windowSec, cost) {
  // SET ... EX ... NX creates the counter with its TTL only if it doesn't exist,
  // so every window always expires (works on all Redis versions); then INCRBY.
  const res = await fetch(`${kv.url}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${kv.token}`, "Content-Type": "application/json" },
    body: JSON.stringify([
      ["SET", key, "0", "EX", String(windowSec), "NX"],
      ["INCRBY", key, String(cost)],
    ]),
  });
  if (!res.ok) throw new Error(`KV ${res.status}`);
  const data = await res.json();
  if (data?.[1]?.error) throw new Error(`KV ${data[1].error}`);
  const count = Number(data?.[1]?.result);
  if (!Number.isFinite(count)) throw new Error("KV bad response");
  return count;
}

function memIncr(key, windowSec, cost) {
  const now = Date.now();
  const entry = memCounters.get(key);
  if (!entry || entry.resetAt <= now) {
    memCounters.set(key, { count: cost, resetAt: now + windowSec * 1000 });
    if (memCounters.size > 5000) {
      for (const [k, v] of memCounters) if (v.resetAt <= now) memCounters.delete(k);
    }
    return cost;
  }
  entry.count += cost;
  return entry.count;
}

/** Best-effort client IP (Vercel sets x-real-ip / x-forwarded-for). */
export function clientIp(req) {
  const h = req?.headers || {};
  const xff = String(h["x-forwarded-for"] || "").split(",")[0].trim();
  return String(h["x-real-ip"] || xff || req?.socket?.remoteAddress || "unknown").slice(0, 64);
}

/**
 * @param {string} bucket  e.g. "allot:1.2.3.4"
 * @param {{ limit: number, windowSec: number, cost?: number }} opts
 * @returns {Promise<{ ok: boolean, count: number, limit: number, retryAfter: number }>}
 */
export async function rateLimit(bucket, { limit, windowSec, cost = 1 }) {
  cost = Math.max(1, Math.floor(Number(cost) || 1));
  const key = `cc:rl:${bucket}`;
  let count;
  const kv = kvConfig();
  if (kv) {
    try {
      count = await kvIncrWithTtl(kv, key, windowSec, cost);
    } catch {
      count = memIncr(key, windowSec, cost); // KV hiccup: degrade, don't block users
    }
  } else {
    count = memIncr(key, windowSec, cost);
  }
  return { ok: count <= limit, count, limit, retryAfter: windowSec };
}
