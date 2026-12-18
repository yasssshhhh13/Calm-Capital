/**
 * MT4 / MT5 sync: turn trades sent by the Calm Capital Sync EA into journal
 * trades/accounts. Pure functions (no React, no network) so they can be tested.
 *
 * Rules
 *  - Journal ids are stable: trade "mt-<login>-<ticket>", account "mt_<login>".
 *  - A synced trade is only ADDED, never overwritten: once it's in the journal
 *    the user's own notes/psychology/strategy edits win.
 *  - Anything the user deleted (tombstones) stays deleted, including every
 *    trade of an account they removed.
 *  - P&L is the broker's real net result (profit + commission + swap).
 */

const CURRENCIES = new Set([
  "USD", "EUR", "GBP", "JPY", "CHF", "CAD", "AUD", "NZD", "SGD", "HKD", "CNH", "SEK", "NOK", "DKK",
  "PLN", "HUF", "CZK", "TRY", "ZAR", "MXN", "INR", "AED", "SAR", "THB", "ILS", "RUB", "BRL",
  "XAU", "XAG", "XPT", "XPD", "BTC", "ETH", "SOL", "LTC", "XRP",
]);

/** "EURUSD.m" -> "EUR/USD", "XAUUSD+" -> "XAU/USD", "US30.cash" -> "US30". */
export function mtPair(symbol) {
  const raw = String(symbol || "").toUpperCase();
  const letters = raw.replace(/[^A-Z0-9]/g, "");
  const m = /^([A-Z]{3})([A-Z]{3})/.exec(letters);
  if (m && CURRENCIES.has(m[1]) && CURRENCIES.has(m[2])) return `${m[1]}/${m[2]}`;
  const base = raw.split(/[.\-_+#!]/)[0].replace(/[^A-Z0-9]/g, "");
  return base || raw || "UNKNOWN";
}

/** Trading session (UTC hours) of the entry. */
export function sessionOf(unixSec) {
  const h = new Date(unixSec * 1000).getUTCHours();
  if (h >= 7 && h < 12) return "London";
  if (h >= 12 && h < 16) return "London/NY Overlap";
  if (h >= 16 && h < 21) return "New York";
  return "Asian";
}

const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
export const netOf = (t) => round((Number(t.profit) || 0) + (Number(t.commission) || 0) + (Number(t.swap) || 0));

export const mtTradeId = (t) => `mt-${t.login}-${t.ticket}`;
export const mtAccountId = (login) => `mt_${login}`;

/**
 * @param {object} t      trade from the inbox (see api/_lib/mtSync.js cleanTrade)
 * @param {function} calc calculateJournalTradeMetrics (for pips / R:R only)
 */
export function mtTradeToJournal(t, calc, platform = "MT5") {
  const pair = mtPair(t.symbol);
  const net = netOf(t);
  const status = Math.abs(net) < 0.005 ? "BREAKEVEN" : net > 0 ? "WIN" : "LOSS";
  const m = calc
    ? calc({ pair, type: t.side, entryPrice: t.openPrice, stopLoss: t.sl, takeProfit: t.tp, exitPrice: t.closePrice, status, lotSize: t.volume })
    : { pips: 0, riskReward: null };
  return {
    id: mtTradeId(t),
    account: mtAccountId(t.login),
    pair,
    symbol: t.symbol,
    type: t.side,
    date: new Date((t.openTime || t.closeTime) * 1000).toISOString().slice(0, 16),
    closedAt: new Date(t.closeTime * 1000).toISOString().slice(0, 16),
    session: sessionOf(t.openTime || t.closeTime),
    strategy: "",
    entryPrice: t.openPrice,
    stopLoss: t.sl || 0,
    takeProfit: t.tp || 0,
    exitPrice: t.closePrice,
    lotSize: t.volume,
    riskAmount: 0,
    rewardAmount: 0,
    rrRatio: m.riskReward ? parseFloat(m.riskReward) : null,
    status,
    pnl: net,
    pips: m.pips || 0,
    psychology: "",
    notes: "",
    chartUrl: "",
    source: "mt",
    platform,
    ticket: t.ticket,
    // Low, stable timestamp: any edit the user makes (Date.now()) always wins.
    updatedAt: t.closeTime * 1000,
  };
}

export function mtAccountToJournal(acc, inboxTrades = []) {
  const sumNet = inboxTrades.filter((t) => t.login === acc.login).reduce((s, t) => s + netOf(t), 0);
  const bal = Number(acc.balance);
  const start = Number.isFinite(bal) ? round(bal - sumNet) : 0;
  const who = acc.company || acc.server || "MetaTrader";
  return {
    id: mtAccountId(acc.login),
    name: `${who} · ${acc.login}`,
    startingBalance: start > 0 ? start : Math.max(1, Number.isFinite(bal) ? round(bal) : 1),
    type: acc.mode === "demo" ? "Demo Practice" : "Real / Live",
    source: "mt",
    platform: acc.platform || "MT5",
    login: acc.login,
    server: acc.server || "",
    currency: acc.currency || "",
    updatedAt: 1,
  };
}

/**
 * Add new synced trades/accounts to a journal.
 * @param {object} journal { trades, accounts, deletedTradeIds, deletedAccountIds }
 * @param {object} inbox   { accounts: {login: acc}, trades: [...] } from /api/journal-sync?action=pull
 * @returns {{ trades, accounts, addedTrades, addedAccounts }}
 */
export function mergeMtInbox(journal, inbox, calc) {
  const trades = Array.isArray(journal.trades) ? journal.trades : [];
  const accounts = Array.isArray(journal.accounts) ? journal.accounts : [];
  const goneTrades = new Set(journal.deletedTradeIds || []);
  const goneAccounts = new Set(journal.deletedAccountIds || []);
  const haveTrades = new Set(trades.map((t) => t.id));
  const haveAccounts = new Set(accounts.map((a) => a.id));
  const inboxTrades = Array.isArray(inbox?.trades) ? inbox.trades : [];
  const inboxAccounts = Object.values(inbox?.accounts || {});

  const newAccounts = [];
  for (const acc of inboxAccounts) {
    const id = mtAccountId(acc.login);
    if (haveAccounts.has(id) || goneAccounts.has(id)) continue;
    newAccounts.push(mtAccountToJournal(acc, inboxTrades));
    haveAccounts.add(id);
  }

  const platformOf = Object.fromEntries(inboxAccounts.map((a) => [a.login, a.platform || "MT5"]));
  const newTrades = [];
  for (const t of inboxTrades) {
    const id = mtTradeId(t);
    if (haveTrades.has(id) || goneTrades.has(id) || goneAccounts.has(mtAccountId(t.login))) continue;
    newTrades.push(mtTradeToJournal(t, calc, platformOf[t.login]));
    haveTrades.add(id);
  }

  if (!newTrades.length && !newAccounts.length) {
    return { trades, accounts, addedTrades: 0, addedAccounts: 0 };
  }
  const merged = [...newTrades, ...trades].sort((x, y) => String(y.date || "").localeCompare(String(x.date || "")));
  return {
    trades: merged,
    accounts: [...accounts, ...newAccounts],
    addedTrades: newTrades.length,
    addedAccounts: newAccounts.length,
  };
}
