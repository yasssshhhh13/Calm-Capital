/**
 * Tiny JSON get/set over the Upstash KV REST API (same store as rateLimit.js).
 * Falls back to process memory when KV isn't configured (local dev / tests).
 */
import { kvConfig } from "./rateLimit.js";

const mem = new Map();

export async function kvGetJson(key) {
  const kv = kvConfig();
  if (!kv) return mem.has(key) ? structuredClone(mem.get(key)) : null;
  const res = await fetch(`${kv.url}/get/${encodeURIComponent(key)}`, { headers: { Authorization: `Bearer ${kv.token}` }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error("KV get HTTP " + res.status);
  const data = await res.json();
  if (data?.result == null) return null;
  try { return typeof data.result === "string" ? JSON.parse(data.result) : data.result; } catch { return null; }
}

export async function kvSetJson(key, value) {
  const kv = kvConfig();
  if (!kv) { mem.set(key, structuredClone(value)); return; }
  const res = await fetch(`${kv.url}/set/${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${kv.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(value),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error("KV set HTTP " + res.status);
}

export async function kvDel(key) {
  const kv = kvConfig();
  if (!kv) { mem.delete(key); return; }
  const res = await fetch(`${kv.url}/del/${encodeURIComponent(key)}`, { method: "POST", headers: { Authorization: `Bearer ${kv.token}` }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error("KV del HTTP " + res.status);
}
