/**
 * Calm Capital Premium: plans, pricing, Razorpay helpers and access records.
 *
 * Access model: one-time Razorpay payment per period (30 or 365 days); paying
 * again extends from the later of now / current expiry. Access is tied to the
 * Firebase uid (Google account) and stored in KV as cc:sub:<uid>.
 *
 * Environment (set in Vercel, never committed). Payments go through Cashfree when its
 * keys are set, otherwise Razorpay; with neither, the paywall is OFF.
 *   CASHFREE_APP_ID, CASHFREE_SECRET_KEY   - Cashfree PG (the secret also signs webhooks)
 *   CASHFREE_ENV                           - "production" (default) or "sandbox" (test keys)
 *   RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET   - Razorpay (used only when Cashfree isn't set)
 *   RAZORPAY_WEBHOOK_SECRET                - for api/razorpay-webhook
 *   SUB_CODE_MONTHLY, SUB_CODE_YEARLY      - discount codes (comma-separated for several)
 *   WHATSAPP_INVITE_URL                    - members' WhatsApp Community invite (preferred), active members only
 *   TELEGRAM_INVITE_URL                    - given only to active members (fallback / "also on Telegram")
 *   SUB_CURRENCY                           - "INR" (default) or "USD" (Razorpay only); Cashfree is always INR
 *   SUB_INR_PRICES                         - optional override, rupees: {"monthly":[full,withCode],"yearly":[full,withCode]}
 *                                            default: monthly ₹999 (creator ₹449), yearly ₹9,999 (creator ₹3,599)
 *   SUB_PUBLIC_CODE                        - the public code shown on the Premium page (default CALMCAPITAL;
 *                                            set SUB_PUBLIC_CODE=off to hide it)
 *   SUB_PUBLIC_PCT, SUB_PUBLIC_PCT_YEARLY  - its % off the full price: monthly (default 50 → ₹499), yearly (default 60 → ₹3,999).
 *                                            Creator / env codes always give the deeper withCode price.
 */
import crypto from "crypto";
import { kvGetJson, kvSetJson } from "./kv.js";

export const PLANS = {
  monthly: { id: "monthly", label: "Monthly", days: 30, listUsd: 20, discountPct: 55, codeEnv: "SUB_CODE_MONTHLY" },
  yearly: { id: "yearly", label: "Yearly", days: 365, listUsd: 200, discountPct: 75, codeEnv: "SUB_CODE_YEARLY" },
};

/** Which gateway takes payments: "cashfree", "razorpay" or null (paywall off). */
export function payProvider() {
  if (process.env.CASHFREE_APP_ID && process.env.CASHFREE_SECRET_KEY) return "cashfree";
  if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) return "razorpay";
  return null;
}

export function paywallEnabled() {
  return !!payProvider();
}

// ── Cashfree PG REST (API version 2023-08-01) ─────────────────────────────
export const cfMode = () => (String(process.env.CASHFREE_ENV || "production").toLowerCase() === "sandbox" ? "sandbox" : "production");

export async function cf(method, path, body) {
  const base = cfMode() === "sandbox" ? "https://sandbox.cashfree.com/pg" : "https://api.cashfree.com/pg";
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      "x-client-id": process.env.CASHFREE_APP_ID, "x-client-secret": process.env.CASHFREE_SECRET_KEY,
      "x-api-version": "2023-08-01", "Content-Type": "application/json", Accept: "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.message || `Cashfree HTTP ${res.status}`);
  return data;
}

/** Webhook: base64(HMAC_SHA256(timestamp + raw body, secret key)). */
export function cashfreeWebhookOk(rawBody, timestamp, signature, secret = process.env.CASHFREE_SECRET_KEY) {
  if (!rawBody || !timestamp || !signature || !secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(String(timestamp) + rawBody).digest("base64");
  return safeEqualHex(expected, signature);
}

/** A Cashfree order's successful payment (or null). */
export async function cashfreePaid(orderId) {
  const order = await cf("GET", `/orders/${encodeURIComponent(orderId)}`);
  if (order?.order_status !== "PAID") return { order, payment: null };
  let payment = null;
  try {
    const list = await cf("GET", `/orders/${encodeURIComponent(orderId)}/payments`);
    payment = (Array.isArray(list) ? list : []).find((p) => p.payment_status === "SUCCESS") || null;
  } catch { /* order says PAID; payment details are optional */ }
  return {
    order,
    payment: {
      id: payment?.cf_payment_id ? `cf_${payment.cf_payment_id}` : `cf_${orderId}`,
      amount: Math.round(Number(payment?.payment_amount ?? order.order_amount) * 100),
      currency: payment?.payment_currency || order.order_currency || "INR",
      method: payment?.payment_group || "",
    },
  };
}

export function currency() {
  if (payProvider() === "cashfree") return "INR";
  return String(process.env.SUB_CURRENCY || "INR").toUpperCase() === "USD" ? "USD" : "INR";
}

/** Owner's INR prices (rupees): [full, with a creator/private code]. */
const INR_DEFAULT = { monthly: [999, 449], yearly: [9999, 3599] };

/** The public code everyone sees on the Premium page: { code, pcts: {monthly, yearly}, pct: max } or null. */
export function publicCode() {
  const code = String(process.env.SUB_PUBLIC_CODE ?? "CALMCAPITAL").trim().toUpperCase();
  const monthly = Number(process.env.SUB_PUBLIC_PCT ?? 50);
  const yearly = Number(process.env.SUB_PUBLIC_PCT_YEARLY ?? 60);
  const okPct = (p) => p > 0 && p < 100;
  if (!code || code === "OFF" || !okPct(monthly) || !okPct(yearly)) return null;
  return { code, pcts: { monthly, yearly }, pct: Math.max(monthly, yearly) };
}

/** Price with the public code, from the full price (smallest unit). Rupees round down to a whole rupee. */
function publicPrice(full, planId) {
  const pc = publicCode();
  if (!pc) return null;
  const v = full * (1 - (pc.pcts[planId] ?? pc.pcts.monthly) / 100);
  return currency() === "INR" ? Math.floor(v / 100) * 100 : Math.round(v);
}

/** Prices in the smallest unit (cents / paise): { full, withCode, pub }. */
export function planPrices(planId) {
  const plan = PLANS[planId];
  if (!plan) return null;
  if (currency() === "INR") {
    let t = INR_DEFAULT[planId];
    try {
      const o = process.env.SUB_INR_PRICES ? JSON.parse(process.env.SUB_INR_PRICES)[planId] : null;
      if (o) t = o;
    } catch { /* keep defaults */ }
    if (Array.isArray(t) && t.length === 2 && t.every((x) => Number(x) > 0)) {
      const full = Math.round(Number(t[0]) * 100);
      return { full, withCode: Math.round(Number(t[1]) * 100), pub: publicPrice(full, planId) };
    }
    return null;
  }
  const full = Math.round(plan.listUsd * 100);
  return { full, withCode: Math.round(full * (1 - plan.discountPct / 100)), pub: publicPrice(full, planId) };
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
      return { id: p.id, label: p.label, days: p.days, full: pr.full, withCode: pr.withCode, discountPct: p.discountPct, pub: pr.pub };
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
const subKey = (uid) => `cc:sub:${uid}`;
const MEMBERS_KEY = "cc:members"; // every uid that ever paid (for the 2 PM brief)

export async function listMembers() {
  const v = await kvGetJson(MEMBERS_KEY);
  return Array.isArray(v) ? v : [];
}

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
  const members = await listMembers();
  if (!members.includes(uid)) await kvSetJson(MEMBERS_KEY, [...members, uid]);
  return rec;
}

export function publicStatus(rec) {
  const active = accessActive(rec);
  return {
    active,
    plan: rec?.plan || null,
    until: rec?.until || null,
    telegram: active ? process.env.TELEGRAM_INVITE_URL || null : null,
    whatsapp: active ? process.env.WHATSAPP_INVITE_URL || null : null,
  };
}
