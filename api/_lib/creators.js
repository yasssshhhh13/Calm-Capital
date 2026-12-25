/**
 * Creator (affiliate) codes for Calm Capital Premium.
 *
 * The owner creates one code per creator. A buyer who enters it gets the same
 * discount as the plan's code (55% monthly / 75% yearly) and the sale is
 * credited to that creator. Creators sign in with Google and see only their
 * code, how many people used it, how many bought, and each buyer's first name
 * and partly hidden email if checkout told that buyer so (no money figures: the
 * owner discusses commission with each creator). The owner sees everything.
 * Payouts are made manually.
 *
 * KV:
 *   cc:cr:codes            ["CODE", ...]                       index
 *   cc:cr:code:<ID>        { id, code, name, email, commissionPct, active, createdAt, old: [{ code, active }] }
 *                          ID is the first code and never changes, so a renamed code keeps its history.
 *   cc:cr:alias:<CODE>     "ID" for every later code of that creator
 *   cc:cr:sales:<ID>       [{ paymentId, plan, amount, currency, at, buyer, u, name, told }]  newest first
 *   cc:cr:paid:<CODE>      [{ amount, currency, at, note }]     payouts recorded by the owner
 *   cc:cr:uses:<ID>        [{ u, at, told, name, buyer }]  signed-in users who started checkout with the code
 *                          (u = hashed uid, once each). name (first name) and buyer (masked email) are saved
 *                          only when told: checkout said the creator would see them.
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
const aliasKey = (c) => `cc:cr:alias:${c}`;
const idOf = (cr) => cr.id || cr.code;
const hashUid = (uid) => crypto.createHash("sha256").update(String(uid)).digest("hex").slice(0, 16);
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

/** The creator behind any code they have or had (old codes still credit payments in progress). */
export async function getCreator(code) {
  const c = normCode(code);
  if (!validCode(c)) return null;
  const direct = await kvGetJson(codeKey(c));
  if (direct) return direct;
  const id = await kvGetJson(aliasKey(c));
  return id ? kvGetJson(codeKey(id)) : null;
}

/** Active creator code (used by checkout). An old code works only if the owner kept it on. */
export async function activeCreator(code) {
  const c = normCode(code);
  const cr = await getCreator(c);
  if (!cr || !cr.active) return null;
  return cr.code === c || (cr.old || []).some((o) => o.code === c && o.active) ? cr : null;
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
  const rec = { id: c, code: c, name: String(name || "").trim().slice(0, 60) || c, email: mail, commissionPct: Math.round(pct * 100) / 100, active: true, createdAt: new Date().toISOString() };
  await kvSetJson(codeKey(c), rec);
  const codes = await listCodes();
  if (!codes.includes(c)) await kvSetJson(codesKey, [...codes, c]);
  return rec;
}

/**
 * Give a creator a new code. Sales, uses and payouts stay with them.
 * keepOld: links and posts with the old code still give the discount and credit them.
 */
export async function renameCreator(code, { newCode, keepOld = true, envCodes = [] }) {
  const cr = await getCreator(code);
  if (!cr) throw new Error("Unknown code.");
  const c = normCode(newCode);
  if (!validCode(c)) throw new Error("Code must be 4–20 letters or numbers.");
  if (c === cr.code) throw new Error("That is already the code.");
  if (envCodes.map(normCode).includes(c)) throw new Error("That code is already used as a general discount code.");
  const owner = await getCreator(c);
  if (owner && idOf(owner) !== idOf(cr)) throw new Error("That code already exists.");
  if (!owner) await kvSetJson(aliasKey(c), idOf(cr));
  const old = [{ code: cr.code, active: !!keepOld }, ...(cr.old || [])].filter((o) => o.code !== c);
  const next = { ...cr, id: idOf(cr), code: c, old };
  await kvSetJson(codeKey(idOf(cr)), next);
  return next;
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
  await kvSetJson(codeKey(idOf(cr)), next);
  return next;
}

/** Credit a captured payment to a creator. Idempotent per paymentId. */
export async function recordSale(code, { paymentId, plan, amount, currency, buyerEmail, uid }) {
  const cr = await getCreator(code);
  if (!cr || !paymentId) return false;
  const sales = (await kvGetJson(salesKey(idOf(cr)))) || [];
  if (sales.some((s) => s.paymentId === paymentId)) return false;
  // Webhooks don't know the buyer's name; checkout saved it with the code use.
  const u = uid ? hashUid(uid) : null;
  const use = u ? ((await kvGetJson(usesKey(idOf(cr)))) || []).find((x) => x.u === u && x.told) : null;
  sales.unshift({
    paymentId, plan, amount, currency,
    // creators see a masked buyer only
    buyer: maskEmail(buyerEmail),
    ...(u ? { u } : {}),
    ...(use ? { told: true, name: use.name || "" } : {}),
    commissionPct: cr.commissionPct,
    at: new Date().toISOString(),
  });
  await kvSetJson(salesKey(idOf(cr)), sales.slice(0, MAX_SALES));
  return true;
}

export async function recordPayout(code, { amount, currency, note }) {
  const cr = await getCreator(code);
  if (!cr) throw new Error("Unknown code.");
  const amt = Math.round(Number(amount) * 100);
  if (!Number.isFinite(amt) || amt <= 0) throw new Error("Enter the amount paid.");
  const paid = (await kvGetJson(paidKey(idOf(cr)))) || [];
  paid.unshift({ amount: amt, currency: String(currency || "USD").toUpperCase().slice(0, 3), note: String(note || "").slice(0, 120), at: new Date().toISOString() });
  await kvSetJson(paidKey(idOf(cr)), paid.slice(0, 500));
  return paid[0];
}

/** First name only, for the creator. Empty if the Google name is missing or an email. */
export function firstName(name) {
  const n = String(name || "").trim().split(/\s+/)[0] || "";
  return n.includes("@") ? "" : n.slice(0, 24);
}

/**
 * Count a signed-in user who started checkout with this code (once per user).
 * told: checkout showed them that the creator sees their first name and partly
 * hidden email. Without it only the count is kept.
 */
export async function recordUse(code, uid, { told = false, name, email } = {}) {
  const cr = await getCreator(code);
  if (!cr || !uid) return false;
  const u = hashUid(uid);
  const uses = (await kvGetJson(usesKey(idOf(cr)))) || [];
  const seen = uses.find((x) => x.u === u);
  if (seen && (seen.told || !told)) return false;
  const shared = told ? { told: true, name: firstName(name), buyer: maskEmail(email) } : {};
  if (seen) Object.assign(seen, shared);
  else uses.unshift({ u, at: new Date().toISOString(), ...shared });
  await kvSetJson(usesKey(idOf(cr)), uses.slice(0, MAX_USES));
  return !seen;
}

export function maskEmail(e) {
  const [u, d] = String(e || "").split("@");
  if (!u || !d) return "—";
  return `${u.slice(0, u.length > 2 ? 2 : 1)}${"•".repeat(Math.max(1, Math.min(6, u.length - 2)))}@${d}`;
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
  const [sales, paid, uses] = (await Promise.all([salesKey, paidKey, usesKey].map((k) => kvGetJson(k(idOf(cr)))))).map((x) => x || []);
  return { creator: cr, used: uses.length, people: peopleList(sales, uses), totals: summarize(sales, paid), sales: sales.slice(0, 200), payouts: paid.slice(0, 50) };
}

/**
 * Everyone who bought or started checkout, newest first. Name and masked email
 * only for people who were told at checkout; earlier buyers show as date + plan.
 */
export function peopleList(sales = [], uses = []) {
  const bought = new Set(sales.map((s) => s.u).filter(Boolean));
  return [
    ...sales.map((s) => ({ at: s.at, status: "bought", plan: s.plan, ...(s.told ? { name: s.name || "", contact: s.buyer } : {}) })),
    ...uses.filter((x) => x.told && !bought.has(x.u)).map((x) => ({ at: x.at, status: "started", name: x.name || "", contact: x.buyer })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 200);
}

/**
 * What a creator may see about their own code: counts, dates, plans, and first
 * name + partly hidden email of people told at checkout.
 * No revenue, commission, payouts, prices paid or full emails.
 */
export function creatorView(report) {
  if (!report) return null;
  const { creator, sales = [], used = 0, people = [] } = report;
  const purchased = report.totals?.reduce((a, t) => a + (t.sales || 0), 0) ?? sales.length;
  return {
    creator: { code: creator.code, name: creator.name, active: !!creator.active, createdAt: creator.createdAt },
    used,
    purchased,
    purchases: sales.slice(0, 200).map((s) => ({ at: s.at, plan: s.plan })),
    people,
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
