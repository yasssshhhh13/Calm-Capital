// Offline checks for MT4/MT5 journal sync (server lib + client converter + API handler).
// Run: node scripts/test-mt-sync.mjs   (KV falls back to memory)
for (const k of Object.keys(process.env)) if (/^(KV_|UPSTASH_|STORAGE_)/.test(k)) delete process.env[k];

const S = await import("../api/_lib/mtSync.js");
const M = await import("../src/components/forex/mtSync.js");
const { default: handler } = await import("../api/journal-sync.js");
let failed = 0;
const t = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) failed++; };

// ── Keys ──
const k1 = await S.ensureSyncKey("uid1", "a@b.co");
t(S.validKeyFormat(k1), "key format ccs_…");
t((await S.ensureSyncKey("uid1", "a@b.co")) === k1, "same key returned until rotated");
t((await S.uidForKey(k1)) === "uid1", "key resolves to its user");
const k2 = await S.ensureSyncKey("uid1", "a@b.co", true);
t(k2 !== k1 && (await S.uidForKey(k1)) === null && (await S.uidForKey(k2)) === "uid1", "rotate: old key stops working");
t((await S.uidForKey("ccs_" + "x".repeat(24))) === null && (await S.uidForKey("bad")) === null, "unknown / malformed keys rejected");

// ── Validation ──
const acc = S.cleanAccount({ login: "5001", platform: "MT5", mode: "demo", server: "X-Demo", company: "Broker", currency: "usd", balance: 1000 });
t(acc && acc.currency === "USD" && acc.mode === "demo", "account cleaned");
t(S.cleanAccount({ login: "abc" }) === null, "non-numeric login rejected");
const good = { ticket: "11", side: "LONG", symbol: "EURUSD", volume: 0.5, openTime: 1765965600, closeTime: 1765969200, openPrice: 1.05, closePrice: 1.0523, profit: 115, commission: -3.5, swap: 0 };
t(S.cleanTrade(good, "5001")?.id === "5001-11", "valid trade accepted");
t(S.cleanTrade({ ...good, side: "BUY" }, "5001") === null, "bad side rejected");
t(S.cleanTrade({ ...good, closeTime: 99 }, "5001") === null, "bad time rejected");
t(S.cleanTrade({ ...good, volume: 0 }, "5001") === null, "zero volume rejected");
t(S.cleanTrade({ ...good, symbol: "EURUSD\u0000\u0007" }, "5001").symbol === "EURUSD", "control characters stripped");

// ── API: push from the EA ──
const call = async (req) => {
  const out = { status: 0, body: null, headers: {} };
  const res = { setHeader: (k, v) => (out.headers[k] = v), status: (c) => { out.status = c; return res; }, json: (b) => { out.body = b; return res; } };
  await handler({ method: "POST", headers: {}, query: {}, ...req }, res);
  return out;
};
let r = await call({ body: { action: "push", key: "ccs_" + "y".repeat(24), account: acc, trades: [good] } });
t(r.status === 401, "push with unknown key → 401");
r = await call({ body: { action: "push", key: k2, account: { login: "5001", platform: "MT5" }, trades: [good, { ...good, ticket: "12", side: "SHORT", profit: -40 }, { junk: 1 }] } });
t(r.status === 200 && r.body.accepted === 2 && r.body.rejected === 1 && r.body.added === 2, "push stores valid trades, counts rejects");
r = await call({ body: { action: "push", key: k2, account: { login: "5001" }, trades: [good] } });
t(r.status === 200 && r.body.added === 0 && r.body.total === 2, "re-sent trade not duplicated");
r = await call({ body: { action: "push", key: k2, account: { login: "5001" }, trades: Array(101).fill(good) } });
t(r.status === 413, "more than 100 trades per request refused");
r = await call({ method: "GET", query: { action: "pull" } });
t(r.status === 401, "pull without Google sign-in → 401");
const inbox = await S.getInbox("uid1");
t(inbox.trades.length === 2 && inbox.accounts["5001"]?.lastSeen > 0, "inbox holds trades + account last-seen");

// ── Client converter ──
const calc = () => ({ pips: 12.3, riskReward: "2.00" });
const res1 = M.mergeMtInbox({ trades: [], accounts: [{ id: "REAL_MAIN" }] }, inbox, calc);
t(res1.addedTrades === 2 && res1.addedAccounts === 1, "journal gets 2 trades + 1 account");
t(res1.trades.find((x) => x.id === "mt-5001-11").pnl === 111.5, "net P&L = profit + commission + swap");
t(M.mergeMtInbox(res1, inbox, calc).addedTrades === 0, "second pull adds nothing");
const edited = res1.trades.map((x) => (x.id === "mt-5001-11" ? { ...x, notes: "mine" } : x));
t(M.mergeMtInbox({ ...res1, trades: edited }, inbox, calc).trades.find((x) => x.id === "mt-5001-11").notes === "mine", "user notes kept");
t(M.mergeMtInbox({ trades: [], accounts: [], deletedTradeIds: ["mt-5001-11"] }, inbox, calc).addedTrades === 1, "deleted trade not re-added");
t(M.mergeMtInbox({ trades: [], accounts: [], deletedAccountIds: ["mt_5001"] }, inbox, calc).addedTrades === 0, "removed account's trades not re-added");
t(M.mtPair("EURUSD.m") === "EUR/USD" && M.mtPair("XAUUSD+") === "XAU/USD" && M.mtPair("US30.cash") === "US30", "broker symbols → journal pairs");

console.log(failed ? `\n${failed} FAILED` : "\nAll MT sync checks passed");
process.exit(failed ? 1 : 0);
