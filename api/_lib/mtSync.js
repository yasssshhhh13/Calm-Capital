/**
 * MT4 / MT5 journal sync: storage + validation.
 *
 * Free by design: no paid MetaTrader cloud service. The user runs our small
 * EA ("Calm Capital Sync") in their own terminal; it posts closed trades here
 * with a personal sync key. The journal pulls them when it opens.
 *
 * KV layout (Upstash, few commands per action to stay in the free tier):
 *   cc:mtu:<uid>   { key, email, createdAt }                 user -> key
 *   cc:mtk:<key>   { uid }                                   key  -> user
 *   cc:mtt:<uid>   { accounts: {login: info}, trades: [..] } inbox (capped)
 */
import crypto from "crypto";
import { kvGetJson, kvSetJson, kvDel } from "./kv.js";

export const MAX_STORED_TRADES = 1500;
export const MAX_TRADES_PER_POST = 100;

const userKey = (uid) => `cc:mtu:${uid}`;
const keyKey = (k) => `cc:mtk:${k}`;
const inboxKey = (uid) => `cc:mtt:${uid}`;

export function newSyncKey() {
  return "ccs_" + crypto.randomBytes(18).toString("base64url");
}

export const validKeyFormat = (k) => typeof k === "string" && /^ccs_[A-Za-z0-9_-]{20,40}$/.test(k);

export async function getUserLink(uid) {
  return kvGetJson(userKey(uid));
}

/** Returns the user's sync key, creating one if needed (or a fresh one when rotate=true). */
export async function ensureSyncKey(uid, email, rotate = false) {
  const cur = await getUserLink(uid);
  if (cur?.key && !rotate) return cur.key;
  if (cur?.key) await kvDel(keyKey(cur.key));
  const key = newSyncKey();
  await kvSetJson(keyKey(key), { uid });
  await kvSetJson(userKey(uid), { key, email: email || "", createdAt: new Date().toISOString() });
  return key;
}

export async function uidForKey(key) {
  if (!validKeyFormat(key)) return null;
  const rec = await kvGetJson(keyKey(key));
  return rec?.uid || null;
}

export async function getInbox(uid) {
  return (await kvGetJson(inboxKey(uid))) || { accounts: {}, trades: [] };
}

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v, max = 64) => String(v ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, max);
const isoOk = (v) => {
  const n = Number(v);
  // EA sends UTC unix seconds; accept 2000-01-01 .. now + 2 days
  return Number.isInteger(n) && n > 946684800 && n < Date.now() / 1000 + 172800 ? n : null;
};

/** Validate one account block from the EA. */
export function cleanAccount(a) {
  const login = str(a?.login, 20);
  if (!/^\d{1,20}$/.test(login)) return null;
  const platform = a?.platform === "MT4" ? "MT4" : "MT5";
  const mode = ["real", "demo", "contest"].includes(a?.mode) ? a.mode : "real";
  return {
    login,
    platform,
    mode,
    server: str(a?.server, 64),
    company: str(a?.company, 64),
    currency: str(a?.currency, 8).toUpperCase(),
    balance: num(a?.balance),
    equity: num(a?.equity),
  };
}

/** Validate one closed trade from the EA. Returns null when unusable. */
export function cleanTrade(t, login) {
  const ticket = str(t?.ticket, 24);
  if (!/^\d{1,24}$/.test(ticket)) return null;
  const side = t?.side === "SHORT" ? "SHORT" : t?.side === "LONG" ? "LONG" : null;
  const symbol = str(t?.symbol, 32);
  const openTime = isoOk(t?.openTime);
  const closeTime = isoOk(t?.closeTime);
  const volume = num(t?.volume);
  const openPrice = num(t?.openPrice);
  const closePrice = num(t?.closePrice);
  const profit = num(t?.profit);
  if (!side || !symbol || !closeTime || volume == null || volume <= 0 || openPrice == null || closePrice == null || profit == null) return null;
  return {
    id: `${login}-${ticket}`,
    login,
    ticket,
    position: str(t?.position, 24),
    side,
    symbol,
    volume,
    openTime: openTime || closeTime,
    closeTime,
    openPrice,
    closePrice,
    sl: num(t?.sl) || 0,
    tp: num(t?.tp) || 0,
    profit,
    commission: num(t?.commission) || 0,
    swap: num(t?.swap) || 0,
  };
}

/** Merge a validated EA post into the user's inbox (dedup by id, keep newest MAX_STORED_TRADES). */
export async function storePost(uid, account, trades) {
  const inbox = await getInbox(uid);
  const now = Date.now();
  inbox.accounts = inbox.accounts || {};
  inbox.accounts[account.login] = { ...account, lastSeen: now };
  const byId = new Map((inbox.trades || []).map((t) => [t.id, t]));
  let added = 0;
  for (const t of trades) {
    if (!byId.has(t.id)) added++;
    byId.set(t.id, { ...t, receivedAt: byId.get(t.id)?.receivedAt || now });
  }
  inbox.trades = [...byId.values()].sort((a, b) => b.closeTime - a.closeTime).slice(0, MAX_STORED_TRADES);
  inbox.updatedAt = now;
  await kvSetJson(inboxKey(uid), inbox);
  return { added, total: inbox.trades.length };
}
