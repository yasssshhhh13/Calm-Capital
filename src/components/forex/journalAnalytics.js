// Pure trade-journal analytics (no React). Dates are the journal's local
// "YYYY-MM-DDTHH:mm" strings, so we slice them instead of parsing to avoid
// timezone shifts.

export const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

export const round2 = (n) => Math.round(n * 100) / 100;

export const tradeDay = (t) => (t?.date || "").slice(0, 10);

const isClosed = (t) => t.status !== "OPEN";

export function sortByDate(trades) {
  return [...trades].sort((a, b) => {
    const d = (a.date || "").localeCompare(b.date || "");
    return d !== 0 ? d : (a.updatedAt || 0) - (b.updatedAt || 0);
  });
}

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function weekdayOf(t) {
  const d = tradeDay(t);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const [y, m, dd] = d.split("-").map(Number);
  return WEEKDAYS[new Date(y, m - 1, dd).getDay()];
}

/**
 * Headline performance numbers + equity/drawdown series for closed trades.
 */
export function computeAnalytics(trades, startingBalance = 0) {
  const start = num(startingBalance);
  const closed = sortByDate(trades.filter(isClosed));
  const wins = closed.filter((t) => t.status === "WIN");
  const losses = closed.filter((t) => t.status === "LOSS");
  const be = closed.filter((t) => t.status !== "WIN" && t.status !== "LOSS");

  const pnls = closed.map((t) => num(t.pnl));
  const net = pnls.reduce((a, b) => a + b, 0);
  const grossProfit = pnls.filter((p) => p > 0).reduce((a, b) => a + b, 0);
  const grossLoss = Math.abs(pnls.filter((p) => p < 0).reduce((a, b) => a + b, 0));

  const winPnls = wins.map((t) => num(t.pnl));
  const lossPnls = losses.map((t) => Math.abs(num(t.pnl)));
  const avgWin = winPnls.length ? winPnls.reduce((a, b) => a + b, 0) / winPnls.length : 0;
  const avgLoss = lossPnls.length ? lossPnls.reduce((a, b) => a + b, 0) / lossPnls.length : 0;

  const decided = wins.length + losses.length;
  const winRate = closed.length ? (wins.length / closed.length) * 100 : 0;

  // Equity curve + drawdown
  let equity = start;
  let peak = start;
  let maxDD = 0;
  let maxDDPct = 0;
  const curve = [{ n: 0, label: "Start", date: "", equity: round2(start), drawdown: 0, pnl: 0 }];
  closed.forEach((t, i) => {
    const p = num(t.pnl);
    equity += p;
    if (equity > peak) peak = equity;
    const dd = equity - peak; // <= 0
    const ddPct = peak > 0 ? (dd / peak) * 100 : 0;
    if (dd < maxDD) maxDD = dd;
    if (ddPct < maxDDPct) maxDDPct = ddPct;
    curve.push({
      n: i + 1,
      label: `#${i + 1}`,
      date: tradeDay(t),
      pair: t.pair,
      pnl: round2(p),
      equity: round2(equity),
      drawdown: round2(dd),
      drawdownPct: round2(ddPct),
    });
  });

  // Streaks (by result; breakeven ends neither streak)
  let maxWinStreak = 0, maxLossStreak = 0, run = 0, runType = null;
  closed.forEach((t) => {
    const type = t.status === "WIN" ? "W" : t.status === "LOSS" ? "L" : null;
    if (type && type === runType) run += 1;
    else { run = type ? 1 : 0; runType = type; }
    if (runType === "W") maxWinStreak = Math.max(maxWinStreak, run);
    if (runType === "L") maxLossStreak = Math.max(maxLossStreak, run);
  });
  const currentStreak = runType ? { type: runType, count: run } : { type: null, count: 0 };

  // Daily
  const byDay = new Map();
  closed.forEach((t) => {
    const d = tradeDay(t);
    if (!d) return;
    byDay.set(d, (byDay.get(d) || 0) + num(t.pnl));
  });
  const days = [...byDay.entries()].map(([date, pnl]) => ({ date, pnl: round2(pnl) }));
  const bestDay = days.reduce((b, d) => (!b || d.pnl > b.pnl ? d : b), null);
  const worstDay = days.reduce((w, d) => (!w || d.pnl < w.pnl ? d : w), null);
  const greenDays = days.filter((d) => d.pnl > 0).length;

  return {
    totalTrades: trades.length,
    openCount: trades.length - closed.length,
    closedCount: closed.length,
    winCount: wins.length,
    lossCount: losses.length,
    beCount: be.length,
    winRate,
    net: round2(net),
    grossProfit: round2(grossProfit),
    grossLoss: round2(grossLoss),
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0,
    avgWin: round2(avgWin),
    avgLoss: round2(avgLoss),
    payoff: avgLoss > 0 ? avgWin / avgLoss : avgWin > 0 ? Infinity : 0,
    expectancy: closed.length ? round2(net / closed.length) : 0,
    largestWin: pnls.length ? round2(Math.max(0, ...pnls)) : 0,
    largestLoss: pnls.length ? round2(Math.min(0, ...pnls)) : 0,
    maxDrawdown: round2(maxDD),
    maxDrawdownPct: round2(maxDDPct),
    maxWinStreak,
    maxLossStreak,
    currentStreak,
    tradingDays: days.length,
    greenDays,
    bestDay,
    worstDay,
    decided,
    curve,
    endEquity: round2(equity),
  };
}

/**
 * Group closed trades by a key and summarise each group.
 * Rows are sorted by net P&L (best first).
 */
export function breakdown(trades, keyFn) {
  const groups = new Map();
  trades.filter(isClosed).forEach((t) => {
    const k = keyFn(t) || "Unspecified";
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  });
  return [...groups.entries()]
    .map(([key, list]) => {
      const wins = list.filter((t) => t.status === "WIN").length;
      const losses = list.filter((t) => t.status === "LOSS").length;
      const net = list.reduce((a, t) => a + num(t.pnl), 0);
      return {
        key,
        count: list.length,
        wins,
        losses,
        winRate: list.length ? (wins / list.length) * 100 : 0,
        net: round2(net),
        avg: round2(net / list.length),
      };
    })
    .sort((a, b) => b.net - a.net || b.count - a.count);
}

/**
 * Calendar for one month: weeks (Sun→Sat) of day cells plus a weekly total.
 * Includes OPEN trades in the count but only closed trades in P&L.
 */
export function monthCalendar(trades, year, month /* 0-11 */) {
  const prefix = `${year}-${String(month + 1).padStart(2, "0")}-`;
  const byDay = new Map();
  trades.forEach((t) => {
    const d = tradeDay(t);
    if (!d.startsWith(prefix)) return;
    const day = Number(d.slice(8, 10));
    if (!byDay.has(day)) byDay.set(day, { pnl: 0, count: 0, wins: 0, losses: 0, pairs: new Set() });
    const c = byDay.get(day);
    c.count += 1;
    if (t.pair) c.pairs.add(t.pair);
    if (isClosed(t)) {
      c.pnl += num(t.pnl);
      if (t.status === "WIN") c.wins += 1;
      if (t.status === "LOSS") c.losses += 1;
    }
  });

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const offset = new Date(year, month, 1).getDay();
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    const c = byDay.get(day);
    cells.push({
      day,
      date: `${prefix}${String(day).padStart(2, "0")}`,
      pnl: c ? round2(c.pnl) : 0,
      count: c ? c.count : 0,
      wins: c ? c.wins : 0,
      losses: c ? c.losses : 0,
      pairs: c ? [...c.pairs] : [],
    });
  }
  while (cells.length % 7) cells.push(null);

  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) {
    const days = cells.slice(i, i + 7);
    const active = days.filter((d) => d && d.count);
    weeks.push({
      days,
      pnl: round2(active.reduce((a, d) => a + d.pnl, 0)),
      count: active.reduce((a, d) => a + d.count, 0),
    });
  }

  const active = cells.filter((d) => d && d.count);
  const maxAbs = active.reduce((m, d) => Math.max(m, Math.abs(d.pnl)), 0);
  return {
    year,
    month,
    weeks,
    maxAbs,
    net: round2(active.reduce((a, d) => a + d.pnl, 0)),
    tradeCount: active.reduce((a, d) => a + d.count, 0),
    tradingDays: active.length,
    greenDays: active.filter((d) => d.pnl > 0).length,
    redDays: active.filter((d) => d.pnl < 0).length,
  };
}

/** Most recent month (year, month) that has a trade, else the current month. */
export function latestTradeMonth(trades, now = new Date()) {
  const latest = trades.reduce((m, t) => {
    const d = tradeDay(t);
    return /^\d{4}-\d{2}/.test(d) && d > m ? d : m;
  }, "");
  if (!latest) return { year: now.getFullYear(), month: now.getMonth() };
  return { year: Number(latest.slice(0, 4)), month: Number(latest.slice(5, 7)) - 1 };
}
