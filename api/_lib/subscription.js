/**
 * Calm Capital Premium: plans, pricing, Razorpay helpers and access records.
 *
 * Access model: one-time Razorpay payment per period (30 or 365 days); paying
 * again extends from the later of now / current expiry. Access is tied to the
 * Firebase uid (Google account) and stored in KV as cc:sub:<uid>.
 *
 * Environment (set in Vercel, never committed):
 *   RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET   - required; without them the paywall is OFF
 *   RAZORPAY_WEBHOOK_SECRET                - for api/razorpay-webhook
 *   SUB_CODE_MONTHLY, SUB_CODE_YEARLY      - discount codes (comma-separated for several)
 *   TELEGRAM_INVITE_URL                    - given only to active members
 *   SUB_CURRENCY                           - "USD" (default) or "INR"
 *   SUB_INR_PRICES                         - when INR: {"monthly":[full,withCode],"yearly":[full,withCode]} in rupees
 */
import crypto from "crypto";
import { kvConfig } from "./rateLimit.js";

export const PLANS = {
  monthly: { id: "monthly", label: "Monthly", days: 30, listUsd: 20, discountPct: 55, codeEnv: "SUB_CODE_MONTHLY" },
  yearly: { id: "yearly", label: "Yearly", days: 365, listUsd: 200, discountPct: 75, codeEnv: "SUB_CODE_YEARLY" },
};

export function paywallEnabled() {
  return !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

export function currency() {
  return String(process.env.SUB_CURRENCY || "USD").toUpperCase() === "INR" ? "INR" : "USD";
}

/** Prices in the smallest unit (cents / paise): { full, withCode }. */
export function planPrices(planId) {
  const plan = PLANS[planId];
  if (!plan) return null;
  if (currency() === "INR") {
    try {
      const t = JSON.parse(process.env.SUB_INR_PRICES || "{}")[planId];
      if (Array.isArray(t) && t.length === 2 && t.every((x) => Number(x) > 0)) {
        return { full: Math.round(Number(t[0]) * 100), withCode: Math.round(Number(t[1]) * 100) };
      }
    } catch { /* fall through */ }
    return null; // INR selected but not configured: plan unavailable
  }
  const full = Math.round(plan.listUsd * 100);
  return { full, withCode: Math.round(full * (1 - plan.discountPct / 100)) };
}

export function codeMatches(planId, code) {
  const plan = PLANS[planId];
  const given = String(code || "").trim().toUpperCase();
  if (!plan || !given) return false;
  const valid = String(process.env[plan.codeEnv] || "")
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
  return valid.includes(given);
}

export function publicPlans() {
  return Object.values(PLANS)
    .map((p) => {
      const pr = planPrices(p.id);
      if (!pr) return null;
      return { id: p.id, label: p.label, days: p.days, full: pr.full, withCode: pr.withCode, discountPct: p.discountPct };
    })
    .filter(Boolean);
}

// ── Razorpay REST ──────────────────────────────────────────────────────────
function rzpAuth() {
  return "Basic " + Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
}

export async function rzp(method, path, body) {
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: { Authorization: rzpAuth(), "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data?.error?.description || `Razorpay HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

function safeEqualHex(a, b) {
  const x = Buffer.from(String(a || ""), "utf8");
  const y = Buffer.from(String(b || ""), "utf8");
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Checkout handler signature: HMAC_SHA256(order_id|payment_id, key_secret). */
export function checkoutSignatureOk(orderId, paymentId, signature, secret = process.env.RAZORPAY_KEY_SECRET) {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
  return safeEqualHex(expected, signature);
}

/** Webhook signature: HMAC_SHA256(raw body, webhook secret). */
export function webhookSignatureOk(rawBody, signature, secret = process.env.RAZORPAY_WEBHOOK_SECRET) {
  if (!rawBody || !signature || !secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeEqualHex(expected, signature);
}

// ── Access records (KV) ────────────────────────────────────────────────────
const mem = new Map(); // dev fallback only

async function kvGetJson(key) {
  const kv = kvConfig();
  if (!kv) return mem.has(key) ? structuredClone(mem.get(key)) : null;
  const res = await fetch(`${kv.url}/get/${encodeURIComponent(key)}`, { headers: { Authorization: `Bearer ${kv.token}` }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error("KV get HTTP " + res.status);
  const data = await res.json();
  if (data?.result == null) return null;
  try { return typeof data.result === "string" ? JSON.parse(data.result) : data.result; } catch { return null; }
}

async function kvSetJson(key, value) {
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

const subKey = (uid) => `cc:sub:${uid}`;

export async function getAccess(uid) {
  if (!uid) return null;
  return kvGetJson(subKey(uid));
}

export function accessActive(rec, now = Date.now()) {
  return !!(rec && rec.until && Date.parse(rec.until) > now);
}

/**
 * Grant (or extend) access for a captured payment. Idempotent per payment id,
 * so the checkout callback and the webhook can both call it safely.
 */
export async function grantAccess({ uid, email, planId, paymentId, orderId, amount, currency: cur }) {
  const plan = PLANS[planId];
  if (!uid || !plan || !paymentId) throw new Error("Bad grant");
  const rec = (await getAccess(uid)) || { uid, payments: [] };
  rec.payments = Array.isArray(rec.payments) ? rec.payments : [];
  if (rec.payments.some((p) => p.paymentId === paymentId)) return rec; // already applied
  const now = Date.now();
  const from = accessActive(rec, now) ? Date.parse(rec.until) : now;
  rec.until = new Date(from + plan.days * 86400e3).toISOString();
  rec.plan = plan.id;
  rec.email = email || rec.email || "";
  rec.updatedAt = new Date(now).toISOString();
  rec.payments = [...rec.payments, { paymentId, orderId, plan: plan.id, amount, currency: cur, at: rec.updatedAt }].slice(-24);
  await kvSetJson(subKey(uid), rec);
  return rec;
}

export function publicStatus(rec) {
  const active = accessActive(rec);
  return {
    active,
    plan: rec?.plan || null,
    until: rec?.until || null,
    telegram: active ? process.env.TELEGRAM_INVITE_URL || null : null,
  };
}
