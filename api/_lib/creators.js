/**
 * Creator (affiliate) codes for Calm Capital Premium.
 *
 * The owner creates one code per creator. A buyer who enters it gets the same
 * discount as the plan's code (55% monthly / 75% yearly) and the sale is
 * credited to that creator. Creators sign in with Google and see only their
 * code, how many people used it and how many bought (no money figures: the
 * owner discusses commission with each creator). The owner sees everything.
 * Payouts are made manually.
 *
 * KV:
 *   cc:cr:codes            ["CODE", ...]                       index
 *   cc:cr:code:<CODE>      { code, name, email, commissionPct, active, createdAt }
 *   cc:cr:sales:<CODE>     [{ paymentId, plan, amount, currency, at, buyer }]  newest first
 *   cc:cr:paid:<CODE>      [{ amount, currency, at, note }]     payouts recorded by the owner
 *   cc:cr:uses:<CODE>      [{ u, at }]  signed-in users who started checkout with the code (u = hashed uid, once each)
 *
 * Admins: comma-separated Google emails in env ADMIN_EMAILS.
 */
import crypto from "crypto";
import { kvGetJson, kvSetJson } from "./kv.js";

const MAX_SALES = 2000;
const codesKey = "cc:cr:codes";
const codeKey = (c) => `cc:cr:code:${c}`;
const salesKey = (c) => `cc:cr:sales:${c}`;
const paidKey = (c) => `cc:cr:paid:${c}`;
const usesKey = (c) => `cc:cr:uses:${c}`;
const MAX_USES = 5000;

export const normCode = (c) => String(c || "").trim().toUpperCase();
export const validCode = (c) => /^[A-Z0-9]{4,20}$/.test(c);

/**
 * Free Premium given by the owner: Vercel env PREMIUM_EMAILS, comma-separated,
 * each "email" (no end date) or "email:YYYY-MM-DD" (access through that IST day).
 * Kept in Vercel, not the repo (public), so the emails stay private.
 * Returns the access end as ISO, or null if the email has no free access.
 */
export function giftedUntil(email, now = Date.now()) {
  const e = String(email || "").trim().toLowerCase();
  if (!e) return null;
  for (const raw of String(process.env.PREMIUM_EMAILS || "").split(",")) {
    const [who, date] = raw.trim().toLowerCase().split(":");
    if (!who || who !== e) continue;
    const end = /^\d{4}-\d{2}-\d{2}$/.test(date || "") ? Date.parse(`${date}T23:59:59+05:30`) : now + 30 * 86400e3;
    return end > now ? new Date(end).toISOString() : null;
  }
  return null;
}
export const giftedEmails = (now = Date.now()) =>
  String(process.env.PREMIUM_EMAILS || "").split(",").map((r) => r.trim().toLowerCase().split(":")[0]).filter((e) => /@/.test(e) && giftedUntil(e, now));

export function isAdmin(email) {
  const e = String(email || "").toLowerCase();
  if (!e) return false;
  return String(process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean)
    .includes(e);
}

export async function getCreator(code) {
  const c = normCode(code);
  if (!validCode(c)) return null;
  return kvGetJson(codeKey(c));
}

/** Active creator code (used by checkout). */
export async function activeCreator(code) {
  const cr = await getCreator(code);
  return cr && cr.active ? cr : null;
}

export async function listCodes() {
  return (await kvGetJson(codesKey)) || [];
}

export async function createCreator({ code, name, email, commissionPct, envCodes = [] }) {
  const c = normCode(code);
  if (!validCode(c)) throw new Error("Code must be 4–20 letters or numbers.");
  if (envCodes.map(normCode).includes(c)) throw new Error("That code is already used as a general discount code.");
  if (await getCreator(c)) throw new Error("That code already exists.");
  const pct = Number(commissionPct);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) throw new Error("Commission must be 0–100%.");
  const mail = String(email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) throw new Error("Enter the creator's Google email.");
  const rec = { code: c, name: String(name || "").trim().slice(0, 60) || c, email: mail, commissionPct: Math.round(pct * 100) / 100, active: true, createdAt: new Date().toISOString() };
  await kvSetJson(codeKey(c), rec);
  const codes = await listCodes();
  if (!codes.includes(c)) await kvSetJson(codesKey, [...codes, c]);
  return rec;
}

export async function updateCreator(code, patch) {
  const cr = await getCreator(code);
  if (!cr) throw new Error("Unknown code.");
  const next = { ...cr };
  if (typeof patch.active === "boolean") next.active = patch.active;
  if (patch.commissionPct != null) {
    const pct = Number(patch.commissionPct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) throw new Error("Commission must be 0–100%.");
    next.commissionPct = Math.round(pct * 100) / 100;
  }
  if (patch.name != null) next.name = String(patch.name).trim().slice(0, 60) || next.name;
  await kvSetJson(codeKey(cr.code), next);
  return next;
}

/** Credit a captured payment to a creator. Idempotent per paymentId. */
export async function recordSale(code, { paymentId, plan, amount, currency, buyerEmail }) {
  const cr = await getCreator(code);
  if (!cr || !paymentId) return false;
  const sales = (await kvGetJson(salesKey(cr.code))) || [];
  if (sales.some((s) => s.paymentId === paymentId)) return false;
  sales.unshift({
    paymentId, plan, amount, currency,
    // creators see a masked buyer only
    buyer: maskEmail(buyerEmail),
    commissionPct: cr.commissionPct,
    at: new Date().toISOString(),
  });
  await kvSetJson(salesKey(cr.code), sales.slice(0, MAX_SALES));
  return true;
}

export async function recordPayout(code, { amount, currency, note }) {
  const cr = await getCreator(code);
  if (!cr) throw new Error("Unknown code.");
  const amt = Math.round(Number(amount) * 100);
  if (!Number.isFinite(amt) || amt <= 0) throw new Error("Enter the amount paid.");
  const paid = (await kvGetJson(paidKey(cr.code))) || [];
  paid.unshift({ amount: amt, currency: String(currency || "USD").toUpperCase().slice(0, 3), note: String(note || "").slice(0, 120), at: new Date().toISOString() });
  await kvSetJson(paidKey(cr.code), paid.slice(0, 500));
  return paid[0];
}

/** Count a signed-in user who started checkout with this code (once per user). */
export async function recordUse(code, uid) {
  const cr = await getCreator(code);
  if (!cr || !uid) return false;
  const u = crypto.createHash("sha256").update(String(uid)).digest("hex").slice(0, 16);
  const uses = (await kvGetJson(usesKey(cr.code))) || [];
  if (uses.some((x) => x.u === u)) return false;
  uses.unshift({ u, at: new Date().toISOString() });
  await kvSetJson(usesKey(cr.code), uses.slice(0, MAX_USES));
  return true;
}

export function maskEmail(e) {
  const [u, d] = String(e || "").split("@");
  if (!u || !d) return "—";
  return `${u.slice(0, 2)}${"•".repeat(Math.max(1, Math.min(6, u.length - 2)))}@${d}`;
}

/** Totals per currency (amounts in minor units). */
export function summarize(sales = [], paid = []) {
  const by = {};
  const bucket = (cur) => (by[cur] ||= { currency: cur, sales: 0, revenue: 0, commission: 0, paid: 0 });
  for (const s of sales) {
    const b = bucket(s.currency || "USD");
    b.sales += 1;
    b.revenue += s.amount || 0;
    b.commission += Math.round(((s.amount || 0) * (s.commissionPct || 0)) / 100);
  }
  for (const p of paid) bucket(p.currency || "USD").paid += p.amount || 0;
  return Object.values(by).map((b) => ({ ...b, owed: Math.max(0, b.commission - b.paid) }));
}

export async function creatorReport(code) {
  const cr = await getCreator(code);
  if (!cr) return null;
  const sales = (await kvGetJson(salesKey(cr.code))) || [];
  const paid = (await kvGetJson(paidKey(cr.code))) || [];
  const uses = (await kvGetJson(usesKey(cr.code))) || [];
  return { creator: cr, used: uses.length, totals: summarize(sales, paid), sales: sales.slice(0, 200), payouts: paid.slice(0, 50) };
}

/**
 * What a creator may see about their own code: counts and dates only.
 * No revenue, commission, payouts, prices paid or buyer details.
 */
export function creatorView(report) {
  if (!report) return null;
  const { creator, sales = [], used = 0 } = report;
  const purchased = report.totals?.reduce((a, t) => a + (t.sales || 0), 0) ?? sales.length;
  return {
    creator: { code: creator.code, name: creator.name, active: !!creator.active, createdAt: creator.createdAt },
    used,
    purchased,
    purchases: sales.slice(0, 200).map((s) => ({ at: s.at, plan: s.plan })),
  };
}

/** All codes that belong to this Google email. */
export async function codesForEmail(email) {
  const e = String(email || "").toLowerCase();
  if (!e) return [];
  const codes = await listCodes();
  const recs = await Promise.all(codes.map((c) => kvGetJson(codeKey(c))));
  return recs.filter((r) => r && r.email === e);
}
