/**
 * Premium: the 5 past NSE mainboard IPOs most like a given IPO, with how each
 * actually listed (NSE listing-day open/close vs issue price). Real history,
 * not a prediction.
 *
 * Two modes, so live numbers are never compared with past FINAL numbers:
 *  • "full" (bidding closed): same CalmCapital tests passed (strongest), then
 *    QIB / NII / Retail subscription (log scale), then P/E and profit margin.
 *  • "fundamentals" (bidding still open): financials & valuation test, P/E,
 *    profit margin, ROE and issue size only. Subscription so far is shown
 *    next to the past IPOs' final numbers but not used for matching.
 * Both add a small preference for recent listings.
 */
import { PAST_IPOS } from "./pastIpos.js";
import { calculateCalmCapitalScore, subscriptionDemand, isFinalScoreReady, isSameCompanyName } from "../../src/ipoCore.js";

const lg = (v) => Math.log1p(Math.max(0, v));
const median = (a) => {
  const s = a.filter((v) => v != null).sort((x, y) => x - y);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round(((s[m - 1] + s[m]) / 2) * 100) / 100;
};

/** Features of a live IPO in the same shape as PAST_IPOS rows. */
export function featuresOf(ipo) {
  const { score, breakdown: b } = calculateCalmCapitalScore(ipo);
  const d = subscriptionDemand(ipo);
  const f = ipo.fin || null;
  const margin = f && f.revenue ? Math.round((f.pat / f.revenue) * 1000) / 10 : f?.patMargin ?? null;
  return {
    score,
    q: d.qib, h: d.nii, r: d.retail, t: d.total,
    pe: b.peVal ?? null, m: margin, roe: f?.roe ?? null, pat: f?.pat ?? null, rev: f?.revenue ?? null, sz: Number(ipo.issueSize) > 0 ? Number(ipo.issueSize) : null,
    tD: b.demandPassed, tF: b.finPending ? null : b.finPassed, tQ: b.qibPassed,
    passed: (b.demandPassed ? 1 : 0) + (b.finPassed ? 1 : 0) + (b.qibPassed ? 1 : 0),
  };
}

function fundamentalsDistance(x, p, nowYear) {
  let dist = 0;
  if (x.tF == null || p.tF == null) dist += 0.6;
  else if (x.tF !== p.tF) dist += 2;
  // A missing value on either side never counts as "similar".
  if (x.pe > 0 && p.pe > 0) dist += Math.abs(Math.log(x.pe) - Math.log(p.pe)) * 1.0;
  else dist += 0.8;
  if (x.m != null && p.m != null) dist += Math.min(1.5, Math.abs(x.m - p.m) / 12);
  else dist += 0.8;
  if (x.roe != null && p.roe != null) dist += Math.min(1, Math.abs(x.roe - p.roe) / 20);
  else dist += 0.3;
  if (x.sz > 0 && p.sz > 0) dist += Math.abs(Math.log(x.sz) - Math.log(p.sz)) * 0.5;
  else dist += 0.3;
  dist += Math.max(0, nowYear - Number(p.d.slice(0, 4))) * 0.04;
  return dist;
}

function distance(x, p, nowYear) {
  let dist = 0;
  for (const k of ["tD", "tF", "tQ"]) {
    if (x[k] == null || p[k] == null) dist += 0.6;
    else if (x[k] !== p[k]) dist += 2;
  }
  dist += Math.abs(lg(x.q) - lg(p.q ?? 0)) * 1.0;
  dist += Math.abs(lg(x.h) - lg(p.h ?? 0)) * 0.8;
  dist += Math.abs(lg(x.r) - lg(p.r ?? 0)) * 0.6;
  if (x.pe > 0 && p.pe > 0) dist += Math.abs(Math.log(x.pe) - Math.log(p.pe)) * 0.4;
  else dist += 0.3;
  if (x.m != null && p.m != null) dist += Math.min(1, Math.abs(x.m - p.m) / 25);
  dist += Math.max(0, nowYear - Number(p.d.slice(0, 4))) * 0.04;
  return dist;
}

const testsPassed = (p) => (p.tD ? 1 : 0) + (p.tF ? 1 : 0) + (p.tQ ? 1 : 0);

/**
 * {status:"ok", current, matches[5], summary} or {status:"na"|"pending", reason}.
 */
export function similarPastIpos(ipo, { count = 5, now = new Date() } = {}) {
  if (!ipo) return { status: "na", reason: "IPO not found" };
  if (ipo.type !== "Mainboard") return { status: "na", reason: "Available for mainboard IPOs" };
  const x = featuresOf(ipo);
  const final = isFinalScoreReady(ipo);
  const mode = final && x.q > 0 && x.h != null && x.r != null ? "full" : "fundamentals";
  if (mode === "fundamentals" && x.tF == null && !(x.pe > 0)) return { status: "pending", reason: "Shown once verified financials are in" };
  const dist = mode === "full" ? distance : fundamentalsDistance;
  const nowYear = now.getFullYear();
  const own = ipo.company || ipo.name || "";
  const ranked = PAST_IPOS
    .filter((p) => mode === "fundamentals" || (p.q != null && p.h != null && p.r != null))
    .filter((p) => !isSameCompanyName(own, p.n) && p.d !== ipo.listing) // never match itself once listed
    .map((p) => ({ p, d: dist(x, p, nowYear) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, count);
  const matches = ranked.map(({ p }) => ({
    name: p.n, listed: p.d, symbol: p.sym, issuePrice: p.ip, open: p.o, close: p.c, openPct: p.op, closePct: p.cp,
    issueSize: p.sz, qib: p.q, nii: p.h, retail: p.r, total: p.t,
    fy: p.fy, revenue: p.rev, pat: p.pat, margin: p.m, revGrowth: p.rg, patGrowth: p.pg, pe: p.pe, roe: p.roe,
    tests: { demand: p.tD, fin: p.tF, qib: p.tQ }, passed: testsPassed(p),
    score: Math.round(testsPassed(p) * 33.33),
  }));
  const up = matches.filter((m) => m.closePct > 0).length;
  return {
    status: "ok",
    provisional: !final,
    mode,
    current: {
      id: ipo.id, name: ipo.company || ipo.name, issuePrice: ipo.priceMax || ipo.priceMin || null, issueSize: ipo.issueSize ?? null,
      qib: x.q, nii: x.h, retail: x.r, total: x.t, pe: x.pe, margin: x.m, roe: x.roe, revenue: x.rev, pat: x.pat,
      tests: { demand: x.tD, fin: x.tF, qib: x.tQ }, passed: x.passed, score: x.score,
    },
    matches,
    summary: {
      count: matches.length,
      listedUp: up,
      medianClosePct: median(matches.map((m) => m.closePct)),
      best: matches.reduce((a, m) => (a == null || m.closePct > a.closePct ? m : a), null)?.closePct ?? null,
      worst: matches.reduce((a, m) => (a == null || m.closePct < a.closePct ? m : a), null)?.closePct ?? null,
    },
  };
}
