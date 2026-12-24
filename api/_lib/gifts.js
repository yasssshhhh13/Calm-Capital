/**
 * Free Premium handed out by the owner, without touching Vercel:
 *
 *  - Trial links: /premium?trial=CODE. Anyone who opens it and signs in with
 *    Google gets Premium for `days` days. A link has a use limit and an expiry
 *    date, and can be switched off. For creators who want to see Premium
 *    before collaborating.
 *  - Free access by email: owner types an email + number of days.
 *
 * Stored in KV (cc:trials, cc:gifts). PREMIUM_EMAILS in Vercel env (see
 * creators.js giftedUntil) still works too.
 */
import crypto from "crypto";
import { kvGetJson, kvSetJson } from "./kv.js";
import { giftedUntil } from "./creators.js";

const TRIALS = "cc:trials";
const GIFTS = "cc:gifts";
const DAY = 86400e3;
const norm = (e) => String(e || "").trim().toLowerCase();
const okEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const clampInt = (v, lo, hi, dflt) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

async function readMap(key) {
  const m = await kvGetJson(key);
  return m && typeof m === "object" && !Array.isArray(m) ? m : {};
}

/** Free access end (ISO) for an email from KV gifts or PREMIUM_EMAILS, or null. */
export async function giftUntil(email, now = Date.now()) {
  const e = norm(email);
  if (!e) return null;
  const env = giftedUntil(e, now);
  const g = (await readMap(GIFTS))[e];
  const kv = g && Date.parse(g.until) > now ? g.until : null;
  if (!env) return kv;
  if (!kv) return env;
  return Date.parse(env) > Date.parse(kv) ? env : kv;
}

/** Active free-access emails (for the 3 PM brief). */
export async function giftEmails(now = Date.now()) {
  const g = await readMap(GIFTS);
  return Object.entries(g).filter(([, v]) => Date.parse(v.until) > now).map(([e]) => e);
}

export async function listGifts(now = Date.now()) {
  const g = await readMap(GIFTS);
  return Object.entries(g)
    .map(([email, v]) => ({ email, ...v, active: Date.parse(v.until) > now }))
    .sort((a, b) => Date.parse(b.at || 0) - Date.parse(a.at || 0));
}

/** Owner: give `days` of free Premium to an email (replaces any earlier free access). */
export async function setGift(email, days, source = "manual", now = Date.now()) {
  const e = norm(email);
  if (!okEmail(e)) throw new Error("Enter a valid email.");
  const d = clampInt(days, 1, 366, 7);
  const g = await readMap(GIFTS);
  g[e] = { until: new Date(now + d * DAY).toISOString(), days: d, source, at: new Date(now).toISOString() };
  await kvSetJson(GIFTS, g);
  return { email: e, ...g[e] };
}

export async function removeGift(email) {
  const e = norm(email);
  const g = await readMap(GIFTS);
  if (!g[e]) return false;
  delete g[e];
  await kvSetJson(GIFTS, g);
  return true;
}

const newCode = () => {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
  return Array.from(crypto.randomBytes(8), (b) => abc[b % abc.length]).join("");
};

export async function listTrials(now = Date.now()) {
  const t = await readMap(TRIALS);
  return Object.values(t)
    .map((x) => ({ ...x, live: !x.off && Date.parse(x.expiresAt) > now && x.uses < x.maxUses }))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/** Owner: create a trial link. days = Premium length; maxUses = how many people; validDays = link lifetime. */
export async function createTrial({ label, days, maxUses, validDays } = {}, now = Date.now()) {
  const t = await readMap(TRIALS);
  let code = newCode();
  while (t[code]) code = newCode();
  t[code] = {
    code,
    label: String(label || "").trim().slice(0, 60) || "Trial link",
    days: clampInt(days, 1, 90, 7),
    maxUses: clampInt(maxUses, 1, 1000, 1),
    uses: 0,
    redeemed: [],
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + clampInt(validDays, 1, 365, 30) * DAY).toISOString(),
    off: false,
  };
  await kvSetJson(TRIALS, t);
  return t[code];
}

export async function setTrialOff(code, off = true) {
  const t = await readMap(TRIALS);
  const c = String(code || "").trim().toUpperCase();
  if (!t[c]) throw new Error("Link not found.");
  t[c].off = !!off;
  await kvSetJson(TRIALS, t);
  return t[c];
}

/**
 * Signed-in user opens /premium?trial=CODE. Gives `days` of Premium once per
 * email per link; never shortens longer free access they already have.
 */
export async function redeemTrial(code, email, now = Date.now()) {
  const c = String(code || "").trim().toUpperCase();
  const e = norm(email);
  if (!okEmail(e)) throw new Error("Sign in with Google first.");
  const t = await readMap(TRIALS);
  const x = t[c];
  if (!x) throw new Error("This trial link is not valid.");
  if ((x.redeemed || []).some((r) => r.email === e)) {
    const until = await giftUntil(e, now);
    return { until, already: true, days: x.days };
  }
  if (x.off) throw new Error("This trial link has been switched off.");
  if (Date.parse(x.expiresAt) <= now) throw new Error("This trial link has expired.");
  if (x.uses >= x.maxUses) throw new Error("This trial link has already been used.");
  const current = await giftUntil(e, now);
  let until = new Date(now + x.days * DAY).toISOString();
  if (current && Date.parse(current) > Date.parse(until)) until = current;
  else {
    const g = await readMap(GIFTS);
    g[e] = { until, days: x.days, source: `trial:${c}`, label: x.label, at: new Date(now).toISOString() };
    await kvSetJson(GIFTS, g);
  }
  x.uses += 1;
  x.redeemed = [...(x.redeemed || []), { email: e, at: new Date(now).toISOString() }].slice(-1000);
  await kvSetJson(TRIALS, t);
  return { until, already: false, days: x.days };
}
