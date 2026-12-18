import React, { useState, useMemo, useRef, useEffect, useCallback, Component, useDeferredValue, useTransition } from "react";
import {
  TrendingUp, TrendingDown, Minus, Send, X, MessageCircle, FileText,
  Calendar, Building2, ChevronRight, Sparkles, Target, Search, Bell, RefreshCw,
  Sun, Moon, Menu, Bookmark, BookmarkCheck, Calculator as CalcIcon,
  LayoutGrid, Activity, PieChart as PieIcon, BarChart3, Landmark,
  ExternalLink, Clock, ArrowUpRight, ArrowDownRight, ArrowLeft, ArrowRight,
  Home, CircleDollarSign, ChevronsLeft, PlusCircle, Award, CheckCircle, Inbox,
  ShieldCheck, AlertTriangle, HelpCircle, ChevronDown, ArrowLeftRight, GitCompare,
  Copy, Check, Users, CreditCard, Eye, EyeOff, Trash2, Edit2, Loader2,
  LogIn, LogOut, UserCheck, Globe, BookOpen,
  Tag, Wallet, Layers, CalendarCheck, Lock, Rocket, Crown
} from "lucide-react";
import { trackTabView, trackPageView } from "./analytics.js";
import {
  TAB_PATHS,
  parseLocation,
  ipoPath,
  applyIpoSeo,
  applyTabSeo,
  buildIpoFaqs,
  similarIpos,
  displayIpoName,
  isIpoVisible,
  ALLOTMENT_FAQS,
  istTodayYmd,
} from "./seo.js";
import DocFinancials from "./components/ipo/DocFinancials.jsx";

const initialIpoData = [];
import { useAuth } from "./auth.jsx";
import { usePremium, PremiumPage, ScoreLockPanel, ScoreLockBadge } from "./premium.jsx";
import { useListingModel, listingFeatures, predictListingGain, bandFor } from "./listingModel.js";
import { CreatorPage } from "./creators.jsx";
import { getFirebaseIdToken } from "./firebase.js";
import { importWithReload, isStaleBuildError, reloadForNewVersion } from "./staleBuild.js";
import "./forexNewsPrefetch.js"; // start fetching the economic calendar at start-up
import AuthModal from "./components/AuthModal.jsx";
// Forex desk (news, journal, calculators) loads on demand to keep the IPO pages fast.
const loadForex = () => import("./components/forex/ForexSection.jsx");
// If the site was updated while this tab was open, the old chunk no longer
// exists: reload into the new version instead of showing an error.
const ForexSection = React.lazy(importWithReload(loadForex));
import { Card3DTilt } from "./components/3d/index.js";
import CalmDualGateway3D from "./components/CalmDualGateway3D.jsx";
import CalmIpoBullBackdrop from "./components/animations/CalmIpoBullBackdrop.jsx";
import AutoPauseVideo from "./components/AutoPauseVideo.jsx";

/* =====================================================================
   BRAND TOKENS
===================================================================== */
const BRAND = { blue: "#1c9bda", green: "#aed768", white: "#ffffff" };

/* =====================================================================
   DATA — real, researched figures.
   Grey-market premiums (GMP) are no longer used anywhere: sources stopped
   publishing them after SEBI's 16-Dec-2026 advisory. Demand = exchange
   subscription figures only.
===================================================================== */
const cleanCompanyName = (name) => {
  if (!name) return "";
  let s = name
    .replace(/\s*[-–—]?\s*u?drhp(?:\s*[-–—\s]*[ivxlcdm0-9]+)?/gi, "")
    .replace(/\s*[-–—]?\s*rhp/gi, "")
    .replace(/\s*corrigendum\s+to\s+drhp/gi, "")
    .replace(/\s*addendum\s+to\s+drhp/gi, "")
    .replace(/\s*(?:BSE\s+SME|NSE\s+SME|NSE\s+Emerge|BSE|NSE|SME|IPO)?\s*C?ALLOTT?ED\b/gi, "")
    .replace(/\s+(?:BSE|NSE)\s+SME/i, "")
    .replace(/\s+NSE\s+Emerge/i, "")
    .replace(/\s+/g, " ")
    .trim();

  return s.replace(/(Limited|Ltd\.?)\s+(Limited|Ltd\.?)/gi, "$1").trim();
};

let IPOS_BASE = (Array.isArray(initialIpoData) ? initialIpoData : []).map(ipo => ({
  ...ipo,
  company: cleanCompanyName(ipo.company || ipo.name),
  name: cleanCompanyName(ipo.name || ipo.company)
}));

const DATA_AS_OF = "July 3, 2026";
const _rupeeCache = new Map();
const rupee = (n) => {
  if (n == null || isNaN(n)) return "-";
  let c = _rupeeCache.get(n);
  if (c !== undefined) return c;
  c = n < 0 ? `-₹${Number(Math.abs(n)).toLocaleString("en-IN")}` : `₹${Number(n).toLocaleString("en-IN")}`;
  if (_rupeeCache.size < 2000) _rupeeCache.set(n, c);
  return c;
};

const _decimalCache = new Map();
const formatDecimal = (n) => {
  if (n == null || isNaN(n)) return "-";
  let c = _decimalCache.get(n);
  if (c !== undefined) return c;
  c = Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  if (_decimalCache.size < 2000) _decimalCache.set(n, c);
  return c;
};

const _crCache = new Map();
const cr = (n) => {
  if (n == null || isNaN(n)) return "-";
  let c = _crCache.get(n);
  if (c !== undefined) return c;
  c = `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })} Cr`;
  if (_crCache.size < 2000) _crCache.set(n, c);
  return c;
};

const _formatDateCache = new Map();
const formatDate = (dateStr) => {
  if (!dateStr) return "To Be Announced";
  let c = _formatDateCache.get(dateStr);
  if (c !== undefined) return c;
  const date = new Date(dateStr + "T00:00:00+05:30");
  if (isNaN(date.getTime())) {
    _formatDateCache.set(dateStr, dateStr);
    return dateStr;
  }
  c = date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  if (_formatDateCache.size < 2000) _formatDateCache.set(dateStr, c);
  return c;
};
const price = (i) => i.priceMax || i.priceMin;
const investment = (i) => { const p = price(i); return (p && i.lot) ? p * i.lot : null; };
const listingGainPct = (i) => (i.listedAt && i.priceMax) ? ((i.listedAt - i.priceMax) / i.priceMax) * 100 : null;
const currentReturnPct = (i) => (i.currentPrice && i.priceMax) ? ((i.currentPrice - i.priceMax) / i.priceMax) * 100 : null;
const listingProfitLossPerLot = (i) => (i.listedAt && i.priceMax && i.lot) ? (i.listedAt - i.priceMax) * i.lot : null;

/* =====================================================================
   CALMCAPITAL SCORE CALCULATION & COMPONENTS
   Evaluates an IPO out of 100% based on 3 core quantitative parameters (33.33% each):
   1. Investor demand: NII (HNI) subscription >= 25x AND Retail >= 10x (+33.33%)
      (official exchange subscription; backtest on 202 listed IPOs: 85% listed
      above issue price when passing vs 53% when not)
   2. Good Financials & Reasonable Valuation (+33.33%) (PAT > 0, Margin >= 8%/ROE >= 12%, PE <= 45x)
   3. QIB Subscription >= 50X (+33.33%)
===================================================================== */
export const DEMAND_NII_MIN = 25;
export const DEMAND_RETAIL_MIN = 10;
const subNum = (v) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);
export function subscriptionDemand(ipo) {
  const sub = ipo?.sub || {};
  const nii = subNum(sub.hni ?? sub.nii);
  const retail = subNum(sub.retail);
  const total = subNum(sub.overall ?? sub.total);
  const qib = subNum(sub.qib);
  const has = nii != null || retail != null || total != null;
  const passed = nii != null && retail != null && nii >= DEMAND_NII_MIN && retail >= DEMAND_RETAIL_MIN;
  return { has, nii, retail, total, qib, passed };
}
// Market Demand (unofficial): the pipeline's consensus of public trackers.
// Valid only with 3+ agreeing sources, a numeric value, < 26 h old, not listed.
export function validMarketDemand(ipo) {
  const md = ipo?.marketDemand;
  if (!md || typeof md.value !== "number" || !Number.isFinite(md.value) || !(md.agree >= 3)) return null;
  const age = Date.now() - Date.parse(md.at || 0);
  if (!(age >= 0 && age < 26 * 3600e3)) return null;
  if (ipo.status === "Listed") return null;
  const price = ipo.priceMax || ipo.priceMin;
  const pct = price ? Math.round((md.value / price) * 10000) / 100 : null;
  // Estimates only (labelled "est." everywhere): issue price + Market Demand,
  // and Market Demand x shares in one lot.
  const estListing = price ? Math.round((price + md.value) * 100) / 100 : null;
  const lot = Number(ipo.lot) > 0 ? Number(ipo.lot) : null;
  const lotProfit = lot ? Math.round(md.value * lot) : null;
  return { value: md.value, pct, agree: md.agree, of: md.of || md.agree, at: md.at, estListing, lot, lotProfit };
}
const mdTime = (iso) => { try { return new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }); } catch { return ""; } };
const mdSign = (v) => (v > 0 ? "+" : v < 0 ? "−" : "");
// Compact "Market Demand" line used on cards, the demand board and the detail page.
export function MarketDemandLine({ md, compact = false }) {
  if (!md) return null;
  const tone = md.value > 0 ? "text-up" : md.value < 0 ? "text-down" : "text-muted";
  return (
    <div className={`flex items-center justify-between gap-2 ${compact ? "text-[11px]" : "text-xs"}`} title={`Unofficial · updated ${mdTime(md.at)} IST. Not an exchange price.`}>
      <span className="text-muted">Market Demand <span className="text-subtle">· unofficial</span></span>
      <span className={`font-semibold tabular-nums ${tone}`}>
        {mdSign(md.value)}₹{formatDecimal(Math.abs(md.value))}{md.pct != null ? ` (${mdSign(md.pct)}${Math.abs(md.pct).toFixed(1)}%)` : ""}
      </span>
    </div>
  );
}
const _scoreCache = new WeakMap();

export function calculateCalmCapitalScore(ipo) {
  if (!ipo) {
    return {
      score: 0,
      breakdown: { demandPassed: false, demandNii: null, demandRetail: null, finPassed: false, finReason: "", peVal: null, qibPassed: false, qibVal: 0 }
    };
  }

  const cached = _scoreCache.get(ipo);
  if (cached && cached._sub === ipo.sub && cached._fin === ipo.fin) {
    return cached.result;
  }

  let score = 0;
  const cutoff = ipo.priceMax || (typeof price === "function" ? price(ipo) : 0);
  const demand = subscriptionDemand(ipo);
  const demandPassed = demand.passed;
  if (demandPassed) score += 33.33;

  let finPassed = false;
  let finReason = "";
  let peVal = null;

  if (ipo.fin && ipo.fin.pat != null && ipo.fin.pat > 0) {
    const patMargin = ipo.fin.revenue ? (ipo.fin.pat / ipo.fin.revenue) * 100 : 0;
    const roe = ipo.fin.roe || 0;
    peVal = ipo.fin.pe || (cutoff && ipo.fin.eps ? cutoff / ipo.fin.eps : null);

    const isValuationFair = peVal != null ? (peVal > 0 && peVal <= 45) : true;
    const isPerformanceGood = roe >= 12 || patMargin >= 8;

    if (isPerformanceGood && isValuationFair) {
      finPassed = true;
      score += 33.33;
      finReason = `PAT ₹${ipo.fin.pat}Cr (${patMargin.toFixed(1)}% margin)${roe ? `, ROE ${roe}%` : ""}${peVal ? `, P/E ${peVal.toFixed(1)}x` : ""}`;
    } else if (!isValuationFair) {
      finReason = `High Valuation (P/E ${peVal.toFixed(1)}x > 45x limit)`;
    } else {
      finReason = `Low Margin (${patMargin.toFixed(1)}%) / ROE (${roe}%)`;
    }
  } else if (ipo.fin && ipo.fin.pat != null && ipo.fin.pat <= 0) {
    finReason = "Loss-making (Negative PAT)";
  } else {
    finReason = "Financials pending verification";
  }

  const qibVal = ipo.sub?.qib || 0;
  const qibPassed = qibVal >= 50;
  if (qibPassed) score += 33.33;

  const finalScore = Math.min(100, Math.round(score));

  const result = {
    score: finalScore,
    breakdown: {
      demandPassed,
      demandNii: demand.nii != null ? Math.round(demand.nii * 10) / 10 : null,
      demandRetail: demand.retail != null ? Math.round(demand.retail * 10) / 10 : null,
      finPassed,
      finReason,
      finPending: finReason === "Financials pending verification",
      peVal: peVal ? Math.round(peVal * 10) / 10 : null,
      qibPassed,
      qibVal: Math.round(qibVal * 10) / 10,
    }
  };

  _scoreCache.set(ipo, { _sub: ipo.sub, _fin: ipo.fin, result });
  return result;
}

export function isFinalScoreReady(ipo) {
  if (!ipo) return false;
  const status = typeof getComputedStatus === "function" ? getComputedStatus(ipo) : (ipo.status || "Upcoming");
  if (status === "Closed" || status === "Listed") return true;

  // Demand and QIB both come from subscription, which keeps moving until
  // bidding closes - so the score is provisional until then.
  if (!ipo.close) return false;
  const now = new Date();
  const closeDeadline = new Date(ipo.close + "T17:00:00+05:30");
  return now >= closeDeadline;
}

// ── Listing Strength % ──
// Backtest, NOT a prediction: of past NSE mainboard IPOs that passed the same
// number of the three score tests, the share whose listing-day close was at
// least 5% above the official issue price. Source: scripts/backtest
// (analyze.mjs -> data/results.json, design "CURRENT"); listing prices from
// NSE bhavcopy, subscription & financials from IPO Central, cross-checked.
// Only IPOs with all three tests known are counted (405 of 531).
export const LISTING_STRENGTH = {
  3: { pct: 90.3, n: 72 },
  2: { pct: 83.8, n: 111 },
  1: { pct: 48.8, n: 123 },
  0: { pct: 32.3, n: 99 },
};
export const LISTING_STRENGTH_TOTAL = 405;
export const LISTING_STRENGTH_YEARS = "2019–2026";

// {status:"ok", pct, n, passed} or {status:"pending"|"na", reason}
export function listingStrength(ipo) {
  if (!ipo) return { status: "na", reason: "No data" };
  if (ipo.type !== "Mainboard") return { status: "na", reason: "Not tested on SME IPOs" };
  if (!isFinalScoreReady(ipo)) return { status: "pending", reason: "Shown after bidding closes" };
  const { breakdown } = calculateCalmCapitalScore(ipo);
  if (breakdown.finPending) return { status: "pending", reason: "Needs verified financials" };
  const d = subscriptionDemand(ipo);
  if (d.nii == null || d.retail == null || !(d.qib > 0)) return { status: "na", reason: "Subscription data incomplete" };
  const passed = (breakdown.demandPassed ? 1 : 0) + (breakdown.finPassed ? 1 : 0) + (breakdown.qibPassed ? 1 : 0);
  const row = LISTING_STRENGTH[passed];
  return { status: "ok", pct: row.pct, n: row.n, passed };
}

const lsTone = (pct) => (pct >= 80 ? "text-up" : pct >= 50 ? "text-warn" : "text-down");
const lsExplain = (ls) =>
  `Of ${ls.n} past mainboard IPOs that passed ${ls.passed} of 3 tests, ${ls.pct}% listed at least 5% above the issue price (NSE listing-day close). Past results, not a guarantee.`;

function ListingStrengthRow({ ipo, compact = false }) {
  const ls = listingStrength(ipo);
  return (
    <div className={`rounded-xl ring-1 ring-line bg-panel-2/50 ${compact ? "px-2.5 py-2" : "px-3 py-2.5"} w-full`} title={ls.status === "ok" ? lsExplain(ls) : ls.reason}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 min-w-0">
          <span className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 bg-violet-500/10 text-violet-500"><Target size={13} strokeWidth={2.2} /></span>
          <span className="text-[11px] text-muted whitespace-nowrap">Listing Strength</span>
        </span>
        {ls.status === "ok" ? (
          <span className={`font-mono text-[13px] font-semibold tabular-nums ${lsTone(ls.pct)}`}>{ls.pct}%</span>
        ) : (
          <span className="text-[11px] text-subtle text-right">{ls.reason}</span>
        )}
      </div>
      {ls.status === "ok" && !compact && (
        <p className="text-[10.5px] text-subtle leading-snug mt-1.5">
          {ls.pct}% of {ls.n} past IPOs that passed {ls.passed}/3 tests listed ≥5% above issue price. Not a guarantee.
        </p>
      )}
      {ls.status === "ok" && compact && (
        <p className="text-[10px] text-subtle mt-1">{ls.passed}/3 tests · {ls.n} past IPOs · listed ≥5% up</p>
      )}
    </div>
  );
}

// ── Score comparison (Premium, IPO Comparison page) ──
function cmpTests(ipo) {
  const { score, breakdown: b } = calculateCalmCapitalScore(ipo);
  const finalReady = isFinalScoreReady(ipo);
  const so = finalReady ? "" : " so far";
  const fmtX = (v) => (v == null ? "—" : `${formatDecimal(v)}x`);
  const tests = [
    { key: "demand", label: "Investor demand", rule: "NII ≥ 25x, retail ≥ 10x", state: b.demandPassed ? "pass" : "fail", detail: `NII ${fmtX(b.demandNii)} · Retail ${fmtX(b.demandRetail)}${so}` },
    { key: "fin", label: "Financials & valuation", rule: "Profitable, ROE ≥ 12% or margin ≥ 8%, P/E ≤ 45x", state: b.finPending ? "pending" : b.finPassed ? "pass" : "fail", detail: b.finPending ? "Financials pending" : b.finPassed ? (b.peVal ? `Passes · P/E ${b.peVal}x` : "Passes") : b.finReason },
    { key: "qib", label: "QIB demand", rule: "Institutions bid ≥ 50x", state: b.qibPassed ? "pass" : "fail", detail: `QIB ${fmtX(b.qibVal)}${so}` },
  ];
  return { score, finalReady, tests, passed: tests.filter((t) => t.state === "pass").length, ls: listingStrength(ipo) };
}

function CmpState({ state }) {
  if (state === "pass") return <span className="w-5 h-5 rounded-full bg-up/15 text-up flex items-center justify-center shrink-0"><Check size={12} strokeWidth={3} /></span>;
  if (state === "fail") return <span className="w-5 h-5 rounded-full bg-down/15 text-down flex items-center justify-center shrink-0"><X size={12} strokeWidth={3} /></span>;
  return <span className="w-5 h-5 rounded-full bg-panel-2 text-subtle flex items-center justify-center shrink-0 ring-1 ring-line"><Clock size={11} /></span>;
}

function ScoreComparePanel({ ipo1, ipo2 }) {
  if (!ipo1 || !ipo2) return null;
  const A = cmpTests(ipo1), B = cmpTests(ipo2);
  const nameA = ipo1.company || ipo1.name, nameB = ipo2.company || ipo2.name;
  const same = ipo1.id === ipo2.id;
  const lead = same || A.score === B.score ? 0 : A.score > B.score ? 1 : 2;
  const provisional = !A.finalReady || !B.finalReady;
  const head = (ipo, d, win) => {
    const tone = scoreTone(d.score, d.finalReady);
    return (
      <div className={`rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 min-w-0 ${win ? "bg-emerald-500/[0.07] ring-1 ring-emerald-500/40" : "bg-panel-2/60 ring-1 ring-line"}`}>
        <ScoreRing score={d.score} tone={tone} size={56} />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink leading-snug line-clamp-2 sm:truncate" title={ipo.company || ipo.name}>{ipo.company || ipo.name}</p>
          <p className="text-[11px] text-muted mt-0.5">{d.passed} of 3 tests · <span className={tone.text}>{tone.label}</span></p>
          {win && <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-600 dark:text-emerald-400 mt-1">Higher score</p>}
        </div>
      </div>
    );
  };
  const cell = (t) => (
    <div className="rounded-lg bg-panel-2/40 ring-1 ring-line px-2.5 py-2 flex items-start gap-2 min-w-0">
      <CmpState state={t.state} />
      <span className="text-[11px] text-ink leading-snug min-w-0 break-words">{t.detail}</span>
    </div>
  );
  const lsCell = (ls) => (
    <div className="rounded-lg bg-panel-2/40 ring-1 ring-line px-2.5 py-2 min-w-0">
      {ls.status === "ok"
        ? <p className="text-[11px] text-ink"><span className={`font-mono text-sm font-semibold ${lsTone(ls.pct)}`}>{ls.pct}%</span> of similar IPOs listed 5%+ up</p>
        : <p className="text-[11px] text-subtle">{ls.reason}</p>}
    </div>
  );
  return (
    <div className="p-4 sm:p-5 border-b border-line">
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="text-sm font-semibold text-ink flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg flex items-center justify-center bg-gradient-to-br from-emerald-500 to-teal-500 text-white"><ShieldCheck size={14} /></span>
          Score comparison
        </p>
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full ring-1 ring-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">Premium</span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {head(ipo1, A, lead === 1)}
        {head(ipo2, B, lead === 2)}
        {A.tests.map((t, i) => (
          <React.Fragment key={t.key}>
            <p className="col-span-2 mt-2 text-[11px] text-muted"><span className="font-semibold text-ink">{t.label}</span> · {t.rule}</p>
            {cell(t)}
            {cell(B.tests[i])}
          </React.Fragment>
        ))}
        <p className="col-span-2 mt-2 text-[11px] text-muted"><span className="font-semibold text-ink">Listing Strength</span> · how similar past IPOs listed</p>
        {lsCell(A.ls)}
        {lsCell(B.ls)}
      </div>
      <p className="mt-4 text-xs text-ink leading-relaxed rounded-lg bg-panel-2/50 ring-1 ring-line px-3 py-2.5">
        {same ? "Pick two different IPOs to compare."
          : lead === 0 ? `Both score ${A.score}/100 (${A.passed} of 3 tests each).`
          : `${lead === 1 ? nameA : nameB} scores higher: ${Math.max(A.score, B.score)}/100 vs ${Math.min(A.score, B.score)}/100 (${lead === 1 ? A.passed : B.passed} of 3 tests vs ${lead === 1 ? B.passed : A.passed}).`}
        {provisional && !same && <span className="text-muted"> Provisional: subscription is still coming in.</span>}
      </p>
      <p className="mt-2 text-[10px] text-subtle">Educational, not investment advice.</p>
    </div>
  );
}

// ── Est. listing gain (Premium) ──
// Hidden for now (owner decision 2026-12-18). Flip to true to show it again.
const SHOW_EST_LISTING_GAIN = false;
// Model estimate of the NSE listing-day gain %, from final subscription, issue
// size and financials. Trees + walk-forward backtest: public/listing-model.json
// (scripts/backtest/listing-model.py). Shown only for mainboard IPOs after
// bidding closes and before listing. Always labelled "est.".
export function estListingGain(ipo, model) {
  if (!ipo || !model) return { status: "na" };
  if (ipo.type !== "Mainboard") return { status: "na", reason: "Not modelled for SME IPOs" };
  if (getComputedStatus(ipo) === "Listed") return { status: "na", reason: "Already listed" };
  if (!isFinalScoreReady(ipo)) return { status: "pending", reason: "Shown after bidding closes" };
  const d = subscriptionDemand(ipo);
  if (d.qib == null || d.nii == null || d.retail == null || d.total == null) return { status: "na", reason: "Subscription data incomplete" };
  const raw = predictListingGain(model, listingFeatures({ ...d, issueSize: ipo.issueSize, fin: ipo.fin, priceMax: ipo.priceMax }));
  if (!Number.isFinite(raw)) return { status: "na", reason: "Not enough data" };
  return { status: "ok", pct: Math.round(raw), band: bandFor(model, raw) };
}
const estSign = (v) => (v > 0 ? "+" : v < 0 ? "−" : "");
const estTone = (v) => (v >= 10 ? "text-up" : v >= 0 ? "text-warn" : "text-down");

function EstListingGainRow({ ipo, compact = false }) {
  const model = useListingModel();
  if (!model || !ipo || ipo.type !== "Mainboard") return null;
  const e = estListingGain(ipo, model);
  if (e.status === "na" && (e.reason === "Already listed" || !e.reason)) return null;
  const bt = model.backtest;
  const tip = e.status === "ok"
    ? `Estimate only, not a guarantee. Usually within ±${bt.medianError}%. Past IPOs estimated ${e.band?.label} listed 5%+ up ${e.band?.listedUp5Pct}% of the time.`
    : e.reason;
  return (
    <div className={`rounded-xl ring-1 ring-line bg-panel-2/50 ${compact ? "px-2.5 py-2" : "px-3 py-2.5"} w-full`} title={tip}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 min-w-0">
          <span className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 bg-amber-500/10 text-amber-600 dark:text-amber-400"><TrendingUp size={13} strokeWidth={2.2} /></span>
          <span className="text-[11px] text-muted whitespace-nowrap">Est. listing gain</span>
        </span>
        {e.status === "ok" ? (
          <span className={`font-mono text-[13px] font-semibold tabular-nums ${estTone(e.pct)}`}>{estSign(e.pct)}{Math.abs(e.pct)}% <span className="text-[10px] font-sans font-medium text-subtle">est.</span></span>
        ) : (
          <span className="text-[11px] text-subtle text-right">{e.reason}</span>
        )}
      </div>
      {e.status === "ok" && !compact && (
        <p className="text-[10.5px] text-subtle leading-snug mt-1.5">
          Est. only, usually within ±{bt.medianError}%. Past IPOs with a similar estimate: {e.band?.listedUp5Pct}% listed 5%+ up. Not a guarantee.
        </p>
      )}
      {e.status === "ok" && compact && (
        <p className="text-[10px] text-subtle mt-1">Usually within ±{bt.medianError}% · {e.band?.listedUp5Pct}% of similar listed 5%+ up</p>
      )}
    </div>
  );
}

// ── CalmCapital Score presentation (shared by the score page and IPO detail) ──
function scoreTone(score, finalReady) {
  if (!finalReady) return { text: "text-brand", soft: "bg-brand/10 text-brand", stroke: "var(--cc-brand)", label: "Provisional" };
  if (score >= 80) return { text: "text-up", soft: "bg-up/10 text-up", stroke: "var(--cc-up)", label: "Strong" };
  if (score >= 50) return { text: "text-warn", soft: "bg-warn/10 text-warn", stroke: "var(--cc-warn)", label: "Moderate" };
  return { text: "text-down", soft: "bg-down/10 text-down", stroke: "var(--cc-down)", label: "High risk" };
}

function ScoreRing({ score, tone, size = 52 }) {
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, score || 0));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} aria-label={`Score ${pct}%`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="4" style={{ stroke: "rgb(var(--cc-line))" }} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="4" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)}
          style={{ stroke: `rgb(${tone.stroke})`, transition: "stroke-dashoffset 600ms ease" }}
        />
      </svg>
      <span className={`absolute inset-0 flex items-center justify-center font-mono font-semibold ${tone.text}`} style={{ fontSize: Math.max(9, Math.round(size * 0.27)) }}>{pct}</span>
    </div>
  );
}

function ScoreParams({ breakdown, finalReady }) {
  const items = [
    {
      label: "NII/Retail",
      icon: TrendingUp,
      state: breakdown.demandPassed ? "pass" : !finalReady ? "pending" : "fail",
      value: breakdown.demandNii != null || breakdown.demandRetail != null
        ? `${breakdown.demandNii ?? "–"}× / ${breakdown.demandRetail ?? "–"}×`
        : !finalReady ? "Live" : "Low",
    },
    {
      label: "Fin & P/E",
      icon: BarChart3,
      state: breakdown.finPassed ? "pass" : breakdown.finPending ? "pending" : "fail",
      value: breakdown.finPassed ? (breakdown.peVal ? `${breakdown.peVal}x` : "Pass") : breakdown.finPending ? "Pending" : breakdown.peVal ? `${breakdown.peVal}x` : "Weak",
    },
    {
      label: "QIB",
      icon: Building2,
      state: breakdown.qibPassed ? "pass" : !finalReady ? "pending" : "fail",
      value: breakdown.qibVal > 0 ? `${breakdown.qibVal}×` : !finalReady ? "Live" : "Low",
    },
  ];
  return (
    <div className="grid grid-cols-3 gap-2">
      {items.map((it) => {
        const Icon = it.icon;
        const toneCls = it.state === "pass" ? "bg-up/10 text-up" : it.state === "pending" ? "bg-brand/10 text-brand" : "bg-panel-2 text-subtle";
        const ringCls = it.state === "pass" ? "ring-up/25 bg-up/[0.04]" : it.state === "pending" ? "ring-brand/25 bg-brand/[0.04]" : "ring-line bg-panel-2/50";
        return (
        <div key={it.label} className={`rounded-xl ring-1 px-2.5 py-2.5 min-w-0 ${ringCls}`} title={it.label}>
          <div className="flex flex-col items-start gap-1.5 min-w-0">
            <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${toneCls}`}><Icon size={14} strokeWidth={2.2} /></span>
            <p className="text-[11px] text-muted whitespace-nowrap">{it.label}</p>
          </div>
          <p className="mt-1.5 flex items-center gap-1 font-mono text-[13px] font-semibold text-ink truncate">
            {it.state === "pass" ? <CheckCircle size={11} className="text-up shrink-0" />
              : it.state === "pending" ? <Clock size={11} className="text-brand shrink-0" />
              : <X size={11} className="text-subtle shrink-0" />}
            {it.value}
          </p>
        </div>
        );
      })}
    </div>
  );
}

const CalmCapitalScoreCard = React.memo(function CalmCapitalScoreCard({ ipo }) {
  const { locked } = usePremium();
  if (locked) return <div className="mx-6 my-3"><ScoreLockPanel /></div>;
  const { score, breakdown } = calculateCalmCapitalScore(ipo);
  const finalReady = isFinalScoreReady(ipo);
  const tone = scoreTone(score, finalReady);
  return (
    <div className="mx-6 my-3 rounded-2xl p-4 border border-line bg-panel space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-ink">CalmCapital Score</h4>
          <p className="text-[11px] text-muted mt-0.5">
            {finalReady ? "Final rating" : "Provisional · final after QIB bids, last day 3:00 PM IST"}
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${tone.soft}`}>{tone.label}</span>
          <ScoreRing score={score} tone={tone} size={46} />
        </div>
      </div>
      <ScoreParams breakdown={breakdown} finalReady={finalReady} />
      <ListingStrengthRow ipo={ipo} />
      {SHOW_EST_LISTING_GAIN && <EstListingGainRow ipo={ipo} />}
    </div>
  );
});

const CalmCapitalScoreBadge = React.memo(function CalmCapitalScoreBadge({ ipo }) {
  const { locked } = usePremium();
  if (locked) return <ScoreLockBadge />;
  const { score } = calculateCalmCapitalScore(ipo);
  const finalReady = isFinalScoreReady(ipo);

  const colorClass = !finalReady
    ? "bg-[#1c9bda]/15 text-[#1c9bda] dark:text-[#52b1e4] border-[#1c9bda]/30"
    : score >= 80
    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
    : score >= 50
    ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30"
    : "bg-slate-200 dark:bg-slate-800 text-slate-500 border-slate-300 dark:border-slate-700";

  return (
    <span className={`inline-flex items-center gap-1 font-mono text-[10px] font-black px-2.5 py-0.5 rounded-full border ${colorClass}`}>
      <ShieldCheck size={10} />
      <span>Score: {score}% {!finalReady ? "(Prov)" : ""}</span>
    </span>
  );
});

/* =====================================================================
   CALMCAPITAL SCORE DASHBOARD & MAIN PAGE SHOWCASE
   Quantitative Rating Engine
===================================================================== */
const SCORE_STATUS_PRIORITY = {
  Open: 1,
  Closed: 2,
  Upcoming: 3,
  Listed: 4
};

function CalmCapitalScoreSection({ allIpos, dark, onOpen, navigateToTab }) {
  const { locked } = usePremium();
  const [marketFilter, setMarketFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [tierFilter, setTierFilter] = useState("All");
  const [searchTerm, setSearchTerm] = useState("");
  const deferredSearchTerm = useDeferredValue(searchTerm);

  // Pre-calculate quantitative scores once per allIpos change (NOT on every keystroke!)
  // Filter rules:
  // - Open: All included
  // - Closed: Included
  // - Recent Upcoming: Only if coming in next 7 days
  // - Listed: Remove listed IPOs listed more than 15 days ago
  const allScored = useMemo(() => {
    // Day counts in IST (users abroad were off by a day near the cut-offs).
    const todayYmd = istTodayYmd();
    const ymd = (s) => (/^\d{4}-\d{2}-\d{2}/.test(String(s || "")) ? String(s).slice(0, 10) : null);

    return (allIpos || [])
      .map((ipo) => {
        const { score, breakdown } = calculateCalmCapitalScore(ipo);
        const finalReady = isFinalScoreReady(ipo);
        const computedStatus = getComputedStatus(ipo);
        const searchKey = `${ipo.name || ""} ${ipo.company || ""} ${ipo.sector || ""}`.toLowerCase();
        return { ipo, score, breakdown, finalReady, computedStatus, searchKey };
      })
      .filter(({ ipo, computedStatus }) => {
        // Recent upcoming: only if opening in next 7 days
        if (computedStatus === "Upcoming") {
          const openYmd = ymd(ipo.open);
          if (!openYmd) return false;
          const diffDays = daysBetweenYmd(todayYmd, openYmd);
          if (diffDays < 0 || diffDays > 7) return false;
        }

        // Listed: remove if listed more than 15 days ago
        if (computedStatus === "Listed") {
          const listYmd = ymd(ipo.listing || ipo.close);
          if (!listYmd) return false;
          if (daysBetweenYmd(listYmd, todayYmd) > 15) return false;
        }

        return true;
      });
  }, [allIpos]);

  const scoredIpos = useMemo(() => {
    const q = deferredSearchTerm.trim().toLowerCase();
    return allScored
      .filter(({ ipo, score, finalReady, computedStatus, searchKey }) => {
        if (marketFilter !== "All" && ipo.type !== marketFilter) return false;
        if (statusFilter !== "All" && computedStatus !== statusFilter) return false;
        // Same buckets as the rating tiles and the label on each card
        if (tierFilter !== "All") {
          const tier = !finalReady ? "Provisional" : score >= 80 ? "Strong" : score >= 50 ? "Moderate" : "Risk";
          if (tier !== tierFilter) return false;
        }
        if (q) return searchKey.includes(q);
        return true;
      })
      .sort((a, b) => {
        // 1. Status Priority: Open (1) -> Closed (2) -> Upcoming (3) -> Listed (4)
        const pA = SCORE_STATUS_PRIORITY[a.computedStatus] || 99;
        const pB = SCORE_STATUS_PRIORITY[b.computedStatus] || 99;
        if (pA !== pB) return pA - pB;

        // 2. Mainboard before SME
        const smeA = a.ipo.type === "SME" ? 1 : 0;
        const smeB = b.ipo.type === "SME" ? 1 : 0;
        if (smeA !== smeB) return smeA - smeB;

        // 3. For Open: score descending, then total subscription, then offer close date
        if (a.computedStatus === "Open") {
          if (b.score !== a.score) return b.score - a.score;
          const subDiff = (subscriptionDemand(b.ipo).total || 0) - (subscriptionDemand(a.ipo).total || 0);
          if (subDiff !== 0) return subDiff;
          const da = a.ipo.close || a.ipo.open || "";
          const db = b.ipo.close || b.ipo.open || "";
          return da.localeCompare(db);
        }

        // 4. For Closed: most recently closed first, then score, then subscription
        if (a.computedStatus === "Closed") {
          const da = a.ipo.close || "";
          const db = b.ipo.close || "";
          if (da !== db) return db.localeCompare(da);
          if (b.score !== a.score) return b.score - a.score;
          return (subscriptionDemand(b.ipo).total || 0) - (subscriptionDemand(a.ipo).total || 0);
        }

        // 5. For Upcoming (next 7 days): opening soonest first, then score, then subscription
        if (a.computedStatus === "Upcoming") {
          const da = a.ipo.open || "";
          const db = b.ipo.open || "";
          if (da !== db) return da.localeCompare(db);
          if (b.score !== a.score) return b.score - a.score;
          return (subscriptionDemand(b.ipo).total || 0) - (subscriptionDemand(a.ipo).total || 0);
        }

        // 6. For Listed (last 15 days): most recently listed first, then score, then subscription
        if (a.computedStatus === "Listed") {
          const dateA = a.ipo.listing || a.ipo.close || "";
          const dateB = b.ipo.listing || b.ipo.close || "";
          if (dateA !== dateB) return dateB.localeCompare(dateA);
          if (b.score !== a.score) return b.score - a.score;
          return (subscriptionDemand(b.ipo).total || 0) - (subscriptionDemand(a.ipo).total || 0);
        }

        if (b.score !== a.score) return b.score - a.score;
        return (subscriptionDemand(b.ipo).total || 0) - (subscriptionDemand(a.ipo).total || 0);
      });
  }, [allScored, marketFilter, statusFilter, tierFilter, deferredSearchTerm]);

  // Rating of one scored IPO, matching the label on its card.
  const tierOf = (r) => (!r.finalReady ? "Provisional" : r.score >= 80 ? "Strong" : r.score >= 50 ? "Moderate" : "Risk");
  // Everything matching market/status/search (not the rating filter) — drives the summary.
  const pool = useMemo(() => {
    const q = deferredSearchTerm.trim().toLowerCase();
    return allScored.filter((r) =>
      (marketFilter === "All" || r.ipo.type === marketFilter) &&
      (statusFilter === "All" || r.computedStatus === statusFilter) &&
      (!q || r.searchKey.includes(q)));
  }, [allScored, marketFilter, statusFilter, deferredSearchTerm]);
  const tierCounts = useMemo(() => {
    const c = { Strong: 0, Moderate: 0, Risk: 0, Provisional: 0 };
    pool.forEach((r) => { c[tierOf(r)]++; });
    return c;
  }, [pool]); // eslint-disable-line react-hooks/exhaustive-deps
  const avgScore = pool.length ? Math.round(pool.reduce((s, r) => s + r.score, 0) / pool.length) : 0;
  const passes = {
    demand: pool.filter((r) => r.breakdown.demandPassed).length,
    fin: pool.filter((r) => r.breakdown.finPassed).length,
    qib: pool.filter((r) => r.breakdown.qibPassed).length,
  };
  const TIERS = [
    { id: "Strong", label: "Strong", hint: "80 and above", icon: Award, tile: "bg-up/10 text-up", bar: "bg-up", ring: "ring-up/40" },
    { id: "Moderate", label: "Moderate", hint: "50 to 79", icon: Activity, tile: "bg-warn/10 text-warn", bar: "bg-warn", ring: "ring-warn/40" },
    { id: "Risk", label: "High risk", hint: "Below 50", icon: AlertTriangle, tile: "bg-down/10 text-down", bar: "bg-down", ring: "ring-down/40" },
    { id: "Provisional", label: "Provisional", hint: "Bidding still open", icon: Clock, tile: "bg-brand/10 text-brand", bar: "bg-brand", ring: "ring-brand/40" },
  ];
  const avgTone = scoreTone(avgScore, true);

  return (
    <div className="space-y-5">
      {/* ── Premium header ── */}
      <div className="relative overflow-hidden rounded-2xl border border-line bg-panel p-5 sm:p-7">
        <div aria-hidden="true" className="pointer-events-none absolute -top-32 -right-24 w-[26rem] h-[26rem] rounded-full" style={{ background: "radial-gradient(closest-side, rgb(var(--cc-brand) / 0.14), transparent)" }} />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-36 left-10 w-80 h-80 rounded-full" style={{ background: "radial-gradient(closest-side, rgb(139 92 246 / 0.10), transparent)" }} />
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-px" style={{ background: "linear-gradient(90deg, transparent, rgb(var(--cc-brand) / 0.6), rgb(139 92 246 / 0.5), transparent)" }} />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start gap-4 min-w-0">
            <span className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 text-white bg-gradient-to-br from-brand to-violet-500 shadow-[0_8px_20px_rgb(var(--cc-brand)/0.35)]">
              <ShieldCheck size={22} strokeWidth={2.1} />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-2xl md:text-[28px] font-semibold text-ink tracking-tight">CalmCapital Score</h2>
              <p className="text-sm text-muted max-w-xl leading-relaxed mt-1">
                Every IPO rated out of 100 on three equally weighted tests. Ratings stay provisional until QIB bids are in — last offer day, 3:00 PM IST.
              </p>
            </div>
          </div>

          {locked ? (
            <div className="shrink-0 w-full sm:w-80 self-start lg:self-auto"><ScoreLockPanel compact title="Unlock all scores" /></div>
          ) : (
          <div className="flex items-center gap-4 shrink-0 w-full sm:w-auto self-start lg:self-auto rounded-2xl bg-panel-2/70 ring-1 ring-line px-4 py-3">
            <ScoreRing score={avgScore} tone={avgTone} size={68} />
            <div>
              <p className="text-[11px] text-muted">Average score</p>
              <p className="font-display text-xl font-semibold text-ink tabular-nums leading-tight">{avgScore}<span className="text-sm text-subtle font-normal"> / 100</span></p>
              <p className="text-[11px] text-subtle mt-0.5"><span className="font-semibold text-ink tabular-nums">{pool.length}</span> rated IPOs</p>
            </div>
          </div>
          )}
        </div>

        {/* Rating mix: tiles double as filters */}
        {!locked && (
        <div className="relative mt-6">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-medium text-muted">Rating mix</p>
            {tierFilter !== "All" && (
              <button type="button" onClick={() => setTierFilter("All")} className="text-xs font-medium text-brand hover:underline cursor-pointer">Show all ratings</button>
            )}
          </div>
          <div className="flex h-2 rounded-full overflow-hidden bg-line mb-3">
            {TIERS.map((t) => (
              <div key={t.id} className={`${t.bar} transition-all duration-500`} style={{ width: pool.length ? `${(tierCounts[t.id] / pool.length) * 100}%` : 0 }} />
            ))}
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {TIERS.map((t) => {
              const active = tierFilter === t.id;
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTierFilter(active ? "All" : t.id)}
                  aria-pressed={active}
                  className={`text-left rounded-xl p-3.5 flex items-center gap-3 transition-all cursor-pointer ring-1 ${
                    active ? `bg-panel shadow-card ${t.ring} ring-2` : "bg-panel-2/60 ring-line hover:bg-panel hover:shadow-card"
                  } ${tierFilter !== "All" && !active ? "opacity-60" : ""}`}
                >
                  <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${t.tile}`}><Icon size={18} strokeWidth={2.1} /></span>
                  <span className="min-w-0">
                    <span className="block text-[11px] text-muted truncate">{t.label}</span>
                    <span className="block font-display text-xl font-semibold text-ink tabular-nums leading-tight">{tierCounts[t.id]}</span>
                    <span className="block text-[10px] text-subtle truncate">{t.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        )}
      </div>

      {/* ── How the score works (live pass rates) ── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {[
          { key: "demand", icon: TrendingUp, grad: "from-emerald-500 to-teal-500", glow: "16 185 129", title: "Investor demand: NII ≥ 25x, retail ≥ 10x", body: "Official exchange subscription: HNIs bid 25x or more and retail 10x or more." },
          { key: "fin", icon: BarChart3, grad: "from-sky-500 to-brand", glow: "28 155 218", title: "Financials & valuation", body: "Profitable, ROE ≥ 12% or margin ≥ 8%, and P/E ≤ 45x." },
          { key: "qib", icon: Building2, grad: "from-violet-500 to-fuchsia-500", glow: "139 92 246", title: "QIB demand ≥ 50x", body: "Institutions bid 50x or more. Final when bidding closes on the last day." },
        ].map((t, i) => {
          const Icon = t.icon;
          const pct = pool.length ? Math.round((passes[t.key] / pool.length) * 100) : 0;
          return (
            <div key={t.key} className="relative overflow-hidden rounded-2xl border border-line bg-panel p-4 sm:p-5">
              <div aria-hidden="true" className="pointer-events-none absolute -top-16 -right-12 w-44 h-44 rounded-full" style={{ background: `radial-gradient(closest-side, rgb(${t.glow} / ${dark ? 0.16 : 0.10}), transparent)` }} />
              <div className="relative flex items-start justify-between gap-3">
                <span className={`w-10 h-10 rounded-xl flex items-center justify-center text-white bg-gradient-to-br ${t.grad}`} style={{ boxShadow: `0 6px 16px rgb(${t.glow} / 0.30)` }}><Icon size={18} strokeWidth={2.1} /></span>
                <span className="text-[11px] font-medium text-muted px-2 py-0.5 rounded-full ring-1 ring-line">Test {i + 1} · 33.3%</span>
              </div>
              <p className="relative text-sm font-semibold text-ink mt-3">{t.title}</p>
              <p className="relative text-xs text-muted mt-1 leading-relaxed">{t.body}</p>
              <div className="relative mt-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-muted">Passing now</span>
                  <span className="font-semibold text-ink tabular-nums">{passes[t.key]} of {pool.length}</span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-line overflow-hidden">
                  <div className={`h-full rounded-full bg-gradient-to-r ${t.grad} transition-all duration-700`} style={{ width: `${Math.max(pct, pool.length ? 3 : 0)}%` }} />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ── Listing Strength: what the tests meant historically (Premium) ── */}
      {locked ? <ScoreLockPanel title="Listing Strength % backtest" /> : <div className="rounded-2xl border border-line bg-panel p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-violet-500/10 text-violet-500"><Target size={18} strokeWidth={2.1} /></span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">Listing Strength %: how past IPOs listed</p>
            <p className="text-xs text-muted mt-1 leading-relaxed">
              Share of past mainboard IPOs whose NSE listing-day close was at least 5% above the issue price, grouped by how many of the three tests they passed. Shown on each IPO once bidding closes.
            </p>
          </div>
        </div>
        <div className="mt-4 space-y-2">
          {[3, 2, 1, 0].map((k) => {
            const r = LISTING_STRENGTH[k];
            return (
              <div key={k} className="flex items-center gap-3 text-xs">
                <span className="w-20 shrink-0 text-muted">{k} of 3 tests</span>
                <div className="flex-1 h-2 rounded-full bg-line overflow-hidden">
                  <div className={`h-full rounded-full ${r.pct >= 80 ? "bg-up" : r.pct >= 50 ? "bg-warn" : "bg-down"}`} style={{ width: `${r.pct}%` }} />
                </div>
                <span className={`w-12 text-right font-mono font-semibold tabular-nums ${lsTone(r.pct)}`}>{r.pct}%</span>
                <span className="w-16 text-right text-subtle tabular-nums">{r.n} IPOs</span>
              </div>
            );
          })}
        </div>
        <p className="text-[11px] text-subtle mt-3 leading-relaxed">
          Past results don't guarantee future listings. Not investment advice.
        </p>
      </div>}

      {/* ── Filters ── */}
      <div className="rounded-2xl border border-line bg-panel p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="inline-flex p-1 rounded-xl bg-panel-2 border border-line">
            {["All", "Mainboard", "SME"].map((m) => (
              <button key={m} type="button" onClick={() => setMarketFilter(m)}
                className={`px-3.5 py-1 text-xs font-medium rounded-lg transition-colors border-0 cursor-pointer ${marketFilter === m ? "bg-panel text-ink shadow-card ring-1 ring-line" : "text-muted hover:text-ink"}`}>{m}</button>
            ))}
          </div>
          <div className="inline-flex p-1 rounded-xl bg-panel-2 border border-line overflow-x-auto max-w-full whitespace-nowrap no-scrollbar">
            {[
              { id: "All", label: "All" },
              { id: "Open", label: "Open" },
              { id: "Closed", label: "Closed" },
              { id: "Upcoming", label: "Upcoming (≤7d)" },
              { id: "Listed", label: "Listed (≤15d)" },
            ].map((s) => (
              <button key={s.id} type="button" onClick={() => setStatusFilter(s.id)}
                className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors border-0 cursor-pointer shrink-0 ${statusFilter === s.id ? "bg-panel text-ink shadow-card ring-1 ring-line" : "text-muted hover:text-ink"}`}>{s.label}</button>
            ))}
          </div>
        </div>
        <div className="relative w-full lg:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
          <input
            type="text"
            placeholder="Search company or sector"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-8 py-2 rounded-xl text-xs bg-panel-2 border border-line text-ink placeholder:text-subtle focus:outline-none focus:border-brand"
          />
          {searchTerm && (
            <button type="button" onClick={() => setSearchTerm("")} title="Clear"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-subtle hover:text-ink cursor-pointer border-0 bg-transparent flex items-center justify-center">
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Grid of Scored IPO Cards */}
      {scoredIpos.length === 0 ? (
        <div className="text-center py-12 border rounded-2xl border-dashed border-slate-250 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.01]">
          <ShieldCheck size={36} className="mx-auto text-[#1c9bda] mb-2 opacity-60" />
          <p className="text-xs font-extrabold text-slate-700 dark:text-slate-300">No IPOs matched your search filter.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 pt-2">
          {scoredIpos.map(({ ipo, score, breakdown, finalReady }) => {
            const status = getComputedStatus(ipo);

            const tone = scoreTone(score, finalReady);
            const st = CARD_TONE[status] || CARD_TONE.Listed;

            return (
              <button
                type="button"
                key={ipo.id}
                onClick={() => onOpen(ipo, "modal")}
                className="group relative overflow-hidden text-left p-5 rounded-2xl border border-line bg-panel shadow-card flex flex-col gap-4 cursor-pointer transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-0.5 hover:shadow-pop hover:border-brand/30"
              >
                <span aria-hidden="true" className="pointer-events-none absolute -top-24 -right-20 w-60 h-60 rounded-full opacity-70 group-hover:opacity-100 transition-opacity" style={{ background: `radial-gradient(closest-side, rgb(${tone.stroke} / ${dark ? 0.18 : 0.12}), transparent)` }} />
                <span aria-hidden="true" className="absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, rgb(${st.rgb} / 0.55), transparent)` }} />
                <div className="relative flex items-start justify-between gap-3 w-full">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="rounded-xl ring-1 ring-line bg-panel shadow-card p-0.5 shrink-0">
                      <CompanyAvatar name={ipo.company || ipo.name} logoUrl={ipo.logoUrl} size={40} website={ipo.website} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-[15px] font-semibold text-ink truncate group-hover:text-brand transition-colors">{ipo.name}</h3>
                      <div className="flex items-center gap-1.5 mt-1.5 min-w-0">
                        <span className={`inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full ring-1 whitespace-nowrap ${st.chip}`}>
                          <span className="w-1.5 h-1.5 rounded-full bg-current" />{status}
                        </span>
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full ring-1 ring-line text-muted whitespace-nowrap">{ipo.type}</span>
                      </div>
                    </div>
                  </div>
                  {locked ? <ScoreLockBadge className="shrink-0" /> : <ScoreRing score={score} tone={tone} size={56} />}
                </div>

                {locked ? <ScoreLockPanel compact /> : (<>
                <ScoreParams breakdown={breakdown} finalReady={finalReady} />
                <ListingStrengthRow ipo={ipo} compact />
                {SHOW_EST_LISTING_GAIN && <EstListingGainRow ipo={ipo} compact />}
                </>)}

                <div className="flex items-center justify-between pt-3 border-t border-line text-xs w-full mt-auto">
                  <span className="flex items-center gap-1.5 min-w-0">
                    {!locked && <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${tone.soft}`}>{tone.label}</span>}
                    <span className="text-[11px] text-subtle truncate">{locked ? "Premium" : finalReady ? "Final" : "Final when bidding closes"}</span>
                  </span>
                  <span className="text-xs font-medium text-brand flex items-center gap-0.5 shrink-0">
                    Analyse <ChevronRight size={13} />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* =====================================================================
   MULTI-SOURCE VERIFICATION
   Hard facts (price band, lot, issue size, dates, ...) are cross-checked
   across independent sources by the scraper. Each field carries a status in
   `ipo.verification[field]`: verified (>=2 sources agree), conflict (sources
   disagree), unverified (single source / pre-existing), or pending (withheld
   until confirmed). The UI reflects that trust level.
===================================================================== */
const SOURCE_LABEL = { nse: "NSE", bse: "BSE", chittorgarh: "Chittorgarh", investorgain: "InvestorGain", existing: "prior data" };
const labelSources = (arr) => (arr || [])
  .filter((s) => s !== "chittorgarh" && s !== "investorgain")
  .map((s) => SOURCE_LABEL[s] || s)
  .join(", ");

const _priceBandCache = new Map();
const formatPriceBand = (min, max) => {
  if (min == null && max == null) return "—";
  const key = `${min}:${max}`;
  let c = _priceBandCache.get(key);
  if (c !== undefined) return c;
  if (min == null) c = `₹${max}`;
  else if (max == null) c = `₹${min}`;
  else if (min === max) c = `₹${max}`;
  else c = `₹${min}–₹${max}`;
  if (_priceBandCache.size < 2000) _priceBandCache.set(key, c);
  return c;
};

const fieldVerification = (ipo, field) => (ipo && ipo.verification && ipo.verification[field]) || null;
const isPending = (ipo, field) => {
  if (field === "issueSize" && (ipo?.issueSize != null || ipo?.freshIssue != null)) return false;
  const v = fieldVerification(ipo, field);
  return !!v && v.status === "pending";
};

// Renders the display value for a gated field, substituting a "Pending
// verification" note while the value is still withheld.
const gatedText = (ipo, field, formatted) => (isPending(ipo, field) ? "Pending verification" : formatted);

// Small inline trust marker shown next to a gated value.
function VerifyMark({ ipo, field }) {
  const v = fieldVerification(ipo, field);
  if (!v) return null;
  if (v.status === "verified") {
    const visible = (v.sources || []).filter((s) => s !== "chittorgarh" && s !== "investorgain");
    const titleText = visible.length > 0 ? `Verified: ${labelSources(visible)} agree` : "Verified";
    return (
      <span title={titleText} className="inline-flex items-center align-middle ml-1 text-emerald-600 dark:text-emerald-400">
        <ShieldCheck size={12} />
      </span>
    );
  }
  if (v.status === "sourced") {
    const titleText = `From the offer document (RHP)${v.note ? ` — ${v.note}` : ""}`;
    return (
      <span title={titleText} className="inline-flex items-center align-middle ml-1 text-brand">
        <ShieldCheck size={12} />
      </span>
    );
  }
  if (v.status === "conflict") {
    const visibleCandidates = Object.entries(v.candidates || {})
      .map(([val, srcs]) => {
        const visibleSrcs = (srcs || []).filter((s) => s !== "chittorgarh" && s !== "investorgain");
        return [val, visibleSrcs];
      })
      .filter(([val, srcs]) => srcs.length > 0);
    
    let titleText;
    if (visibleCandidates.length > 0) {
      const parts = visibleCandidates
        .map(([val, srcs]) => `${val} (${labelSources(srcs)})`)
        .join("  vs  ");
      titleText = `Sources disagree - ${parts}`;
    } else {
      titleText = "Conflict";
    }
    return (
      <span title={titleText} className="inline-flex items-center align-middle ml-1 text-amber-500">
        <AlertTriangle size={12} />
      </span>
    );
  }
  if (v.status === "unverified") {
    const visible = (v.sources || []).filter((s) => s !== "chittorgarh" && s !== "investorgain");
    const srcs = labelSources(visible);
    const titleText = srcs 
      ? `Unverified - only ${srcs} so far. Awaiting a second source.`
      : "Unverified. Awaiting verification.";
    return (
      <span title={titleText} className="inline-flex items-center align-middle ml-1 text-slate-400 dark:text-slate-500">
        <Clock size={12} />
      </span>
    );
  }
  return null;
}

function FieldHelp({ label }) {
  const definitions = {
    "Price band": "The price range set by the company for bidding. It includes a floor price and a cap price.",
    "Lot size": "The minimum number of shares an investor must bid for. All bids must be in multiples of this quantity.",
    "Issue size": "The total monetary value of shares offered to the public in this IPO issue.",
    "Face value": "The nominal value of a single share as recorded in the company's financial books.",
    "Min. investment": "The minimum amount of money needed to buy one lot of shares (Price Cap × Lot Size).",
    "Fresh issue": "New shares issued by the company to raise fresh capital. The funds go directly to the company.",
    "OFS": "Offer for Sale. Shares sold by existing promoters/shareholders. The proceeds go to the sellers, not the company."
  };
  const desc = definitions[label];
  if (!desc) return null;
  return (
    <span title={desc} className="inline-flex items-center align-middle ml-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-help">
      <HelpCircle size={12} />
    </span>
  );
}

// A few SME IPOs don't have a confirmed direct SEBI/exchange document URL yet —
// for those we link to the exchange's official offer-documents portal instead
// of a third-party aggregator. This flags that case so the button can say so
// honestly rather than implying it's the exact filing.
const PORTAL_URLS = new Set([
  "https://www.nseindia.com/companies-listing/corporate-filings-offer-documents",
  "https://www.bsesme.com/PublicIssues/PublicIssues.aspx?id=1",
]);
const isPortalLink = (url) => PORTAL_URLS.has(url);

// Computes the IPO's status live from today's date instead of a fixed field,
// so "Open"/"Upcoming"/"Closed"/"Listed" is always correct for whatever day
// the dashboard is opened on — not just the day the data was last refreshed.
function liveStatus(ipo, today) {
  const d = (s) => new Date(s + "T00:00:00+05:30"); // dates are IST

  // 1. If open date is not set, it is Upcoming (DRHP filed)
  if (!ipo.open) return "Upcoming";
  const open = d(ipo.open);
  // If open date is in the future, it is Upcoming
  if (today < open) return "Upcoming";
  
  // 2. If close date is not set, it is Open
  if (!ipo.close) return "Open";
  const closeDeadline = new Date(ipo.close + "T16:50:00+05:30");
  // If close deadline is in the future, it is Open
  if (today < closeDeadline) return "Open";
  
  // 3. If listing date is not set, it is Closed
  if (!ipo.listing) return "Closed";
  const listingTime = new Date(ipo.listing + "T10:00:00+05:30");
  // If listing time is in the future, it is Closed
  if (today < listingTime) return "Closed";
  
  // 4. Default to Listed once listing date arrives or if listed price flags are set
  return "Listed";
}

function getComputedStatus(ipo, now) {
  if (!ipo) return "Upcoming";
  if (!now && ipo.status) return ipo.status;
  return liveStatus(ipo, now || new Date());
}



/** IST calendar Y-M-D parts for a Date. */
function istYmdParts(date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const get = (t) => {
      const found = parts.find((p) => p.type === t);
      return found ? Number(found.value) : null;
    };
    const y = get("year");
    const m = get("month");
    const d = get("day");
    if (y !== null && m !== null && d !== null) {
      return { y, m, d };
    }
  } catch (e) {
    console.warn("istYmdParts failed, falling back to local time:", e);
  }
  return {
    y: date.getFullYear(),
    m: date.getMonth() + 1,
    d: date.getDate(),
  };
}

/** True for Sat/Sun in the Asia/Kolkata calendar (IPO bidding holidays). */
function isIstWeekend(y, m, d) {
  // noon UTC avoids DST edge cases; India has no DST
  const dow = new Date(Date.UTC(y, m - 1, d, 6, 30)).getUTCDay();
  return dow === 0 || dow === 6;
}

/**
 * IPO bidding day number counting only Mon–Fri (skip Sat/Sun).
 * Example: open Friday → Fri=1, Mon=2, Tue=3.
 */
function getIpoBiddingDay(ipo, now = new Date()) {
  if (!ipo?.open || getComputedStatus(ipo, now) !== "Open") return null;
  const openParts = String(ipo.open).split("-").map(Number);
  if (openParts.length !== 3 || openParts.some((n) => !Number.isFinite(n))) return null;
  const [oy, om, od] = openParts;
  const today = istYmdParts(now);

  let day = 0;
  let y = oy;
  let m = om;
  let d = od;
  // Walk inclusive from open date → today IST, count weekdays only
  for (let guard = 0; guard < 60; guard++) {
    if (!isIstWeekend(y, m, d)) day += 1;
    if (y === today.y && m === today.m && d === today.d) break;
    // past today? (open in future shouldn't happen when status is Open)
    const openKey = y * 10000 + m * 100 + d;
    const todayKey = today.y * 10000 + today.m * 100 + today.d;
    if (openKey > todayKey) return null;
    // next calendar day
    const next = new Date(Date.UTC(y, m - 1, d + 1));
    y = next.getUTCFullYear();
    m = next.getUTCMonth() + 1;
    d = next.getUTCDate();
  }
  return Math.max(1, day);
}

// Holds the most recent investorgain.com scrape result (see LiveDataBadge).
// Populated by fetchLiveData() below; getLiveIPOS() overlays it onto the
// verified baseline so every part of the app reads through one function.
let _liveOverlay = { updatedAt: null, byId: {} };
let _realtimePrices = {}; // Stores ticking price, prev price, and last tick direction/timestamp for animations

// ── getLiveIPOS() cache ──────────────────────────────────────────────
// getLiveIPOS() is called 24+ times per render cycle across the app.
// Caching avoids rebuilding the full merged/deduped list each time.
let _liveIposCache = null;        // cached result of getLiveIPOS()
let _liveIposCacheVersion = 0;    // last version we computed for
let _liveDataVersion = 0;         // bumped when overlay, base, or prices change
function invalidateLiveIposCache() { _liveDataVersion++; _liveIposCache = null; }

// Financials extracted from each IPO's RHP/DRHP (public/financials.json, built by
// scripts/financials/build-financials.mjs). When a verified record exists it is
// the source of truth and replaces the legacy scraped `fin`.
let _finDocs = {};

function applyDocFinancials(ipo) {
  const rec = _finDocs[ipo.id];
  if (!rec || rec.status !== "verified" || rec.latestFullYear == null || !rec.periods) return ipo;
  const i = rec.latestFullYear;
  const v = (k) => {
    const x = rec.values?.[k]?.[i];
    return typeof x === "number" ? x : null;
  };
  const round2 = (n) => (n == null || !isFinite(n) ? null : Math.round(n * 100) / 100);
  const revenue = v("revenueOps") ?? v("totalIncome");
  const pat = v("pat");
  const netWorth = v("netWorth");
  const debt = v("borrowings");
  const eps = v("epsBasic") ?? v("eps");
  const roe = v("ronw") ?? (pat != null && netWorth > 0 ? round2((pat / netWorth) * 100) : null);
  const priceRef = ipo.priceMax || ipo.priceMin;
  const fin = {
    revenue,
    pat,
    ebitda: v("ebitda"),
    netWorth,
    debt,
    eps,
    roe,
    roce: null,
    // P/E only means something for profitable companies
    pe: eps != null && eps > 0 && priceRef ? round2(priceRef / eps) : null,
    patMargin: revenue ? round2((pat / revenue) * 100) : null,
    de: debt != null && netWorth > 0 ? round2(debt / netWorth) : null,
  };
  const period = rec.periods[i];
  const finMeta = {
    status: "Verified",
    method: "Offer document summary table",
    sourceDoc: rec.source?.docType || "RHP",
    sourceUrl: rec.source?.pdfUrl || rec.source?.pageUrl || null,
    sourcePage: rec.source?.pageUrl || null,
    filingDate: rec.source?.filedDate || null,
    fy: period?.fy || period?.label,
    period: period?.fy || period?.label,
    pageNum: null,
    verifiedAt: rec.extractedAt,
  };
  return { ...ipo, fin, finMeta, finDoc: rec };
}

async function fetchFinancialDocs() {
  try {
    const res = await fetch(`/financials.json?t=${Math.floor(Date.now() / 600000)}`);
    if (!res.ok) return false;
    const data = await res.json();
    if (data && data.items && typeof data.items === "object") {
      _finDocs = data.items;
      invalidateLiveIposCache();
      return true;
    }
  } catch (err) {
    console.warn("financials.json not loaded:", err?.message);
  }
  return false;
}

// Validates financial data objects to ensure accuracy and consistency.
// Returns a validated fin object, or null (N/A) if verification fails.
function validateFinancials(ipo) {
  if (!ipo.fin) return null;
  const f = ipo.fin;

  // 0. Verify audit metadata exists and is validated
  if (!ipo.finMeta || ipo.finMeta.status !== "Verified") {
    console.warn(`Financial validation failed for ${ipo.company}: missing or unverified source metadata.`);
    return null;
  }

  // 1. Required fields
  if (f.revenue === undefined || f.pat === undefined) {
    console.warn(`Financial validation failed for ${ipo.company}: missing required fields.`);
    return null;
  }

  // 2. Reject impossible values (PAT cannot be greater than Revenue)
  if (f.revenue !== null && f.pat !== null && f.pat > f.revenue) {
    console.warn(`Financial validation failed for ${ipo.company}: PAT (${f.pat}) exceeds Revenue (${f.revenue}).`);
    return null;
  }

  // 3. Verify ROE is in a logical percentage range
  if (f.roe !== null && f.roe !== undefined) {
    if (typeof f.roe !== "number" || f.roe < -100 || f.roe > 200) {
      console.warn(`Financial validation failed for ${ipo.company}: ROE (${f.roe}%) is outside logical range.`);
      return null;
    }
  }

  // 4. Verify P/E ratio aligns with price and EPS (with 5% tolerance for rounding differences)
  if (f.pe !== null && f.pe !== undefined) {
    if (typeof f.pe !== "number" || f.pe <= 0) {
      console.warn(`Financial validation failed for ${ipo.company}: P/E (${f.pe}) must be positive.`);
      return null;
    }
    const pMax = ipo.priceMax;
    if (pMax && f.eps) {
      const calculatedPE = pMax / f.eps;
      const diff = Math.abs(f.pe - calculatedPE);
      if (diff / calculatedPE > 0.05) {
        console.warn(`Financial validation failed for ${ipo.company}: P/E (${f.pe}) is inconsistent with Price/EPS (${calculatedPE.toFixed(2)}).`);
        return null;
      }
    }
  }

  return f;
}

/** Significant name tokens for fuzzy company matching (drops ltd/and/etc.). */
function companyTokens(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/\b(limited|ltd|pvt|private|and|&|the|of|india|co|company|corporation|corp)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

/** True when two IPO names refer to the same company (prevents DRHP stub duplicates). */
function isSameCompanyName(a, b) {
  const ta = companyTokens(a);
  const tb = companyTokens(b);
  if (!ta.length || !tb.length) return false;
  if (ta[0] !== tb[0]) return false;
  if (!ta[1] || !tb[1]) return ta[0] === tb[0];
  return ta[1] === tb[1];
}

/**
 * Drop incomplete DRHP/Upcoming stubs that duplicate a richer IPO already in the list
 * (e.g. caliber-mining-and-logistics stub vs caliber-mining open issue).
 */
function dedupeIpoList(ipos) {
  // 1. Strict deduplication by unique ID / slug first
  const seenIds = new Set();
  const strictUnique = [];
  for (const ipo of ipos) {
    const key = ipo.id || ipo.slug;
    if (key && !seenIds.has(key)) {
      seenIds.add(key);
      strictUnique.push(ipo);
    }
  }

  // 2. Score entries and drop duplicate stubs with same company name
  const scored = strictUnique.map((ipo, idx) => {
    let score = 0;
    if (ipo.open) score += 8;
    if (ipo.close) score += 4;
    if (ipo.listing) score += 2;
    if (ipo.sub) score += 2;
    if (ipo.priceMax) score += 1;
    if (ipo.rhp) score += 1;
    const status = getComputedStatus(ipo);
    if (status === "Open" || status === "Closed" || status === "Listed") score += 10;
    return { ipo, idx, score, status };
  });

  const drop = new Set();
  for (let i = 0; i < scored.length; i++) {
    if (drop.has(scored[i].ipo.id)) continue;
    for (let j = i + 1; j < scored.length; j++) {
      if (drop.has(scored[j].ipo.id)) continue;
      const a = scored[i];
      const b = scored[j];
      if (!isSameCompanyName(a.ipo.company || a.ipo.name, b.ipo.company || b.ipo.name)) continue;
      if (a.ipo.id === b.ipo.id) {
        drop.add(b.ipo.id);
        continue;
      }
      if (a.score >= b.score) drop.add(b.ipo.id);
      else drop.add(a.ipo.id);
    }
  }

  return strictUnique.filter((ipo) => !drop.has(ipo.id));
}

/* Allotment chance (application-wise).
 * • After allotment: official Basis of Allotment (ipo.allotmentBasis, from
 *   scripts/sync-allotment-basis.mjs) → applications ÷ allottees. Exact.
 * • During bidding: application counts are not published, so we estimate the
 *   application-wise figure from live share subscription × a factor measured
 *   on real Basis-of-Allotment results (Aug–Dec 2026; scratch analysis):
 *     Mainboard Retail 0.82 (0.80–0.85) · sNII 0.96 (0.91–0.97) · bNII 0.20 (0.16–0.21)
 *     SME Retail 1.00 (each applicant bids exactly 2 lots) · sNII 0.96 · bNII 0.37 (0.28–0.42)
 *   Spill-over from undersubscribed categories can only improve the odds.
 *   Always labelled "Est." until the official basis replaces it. */
const BOA_KEY = { Retail: "retail", sNII: "snii", bNII: "bnii", Employee: "employee", Shareholder: "shareholder", Policyholder: "policyholder" };
const APP_FACTOR = {
  Mainboard: { Retail: 0.82, sNII: 0.96, bNII: 0.2 },
  SME: { Retail: 1.0, sNII: 0.96, bNII: 0.37 },
};
const fmtOdds = (r) => (r >= 100 ? Math.round(r).toLocaleString("en-IN") : r.toFixed(r >= 10 ? 1 : 2).replace(/\.?0+$/, ""));

function allotmentChance(ipo, label, sharesSub) {
  const b = ipo?.allotmentBasis?.categories?.[BOA_KEY[label]];
  if (b && b.applications > 0 && b.allottees > 0) {
    const ratio = b.applications / b.allottees;
    const detail = `${b.allottees.toLocaleString("en-IN")} of ${b.applications.toLocaleString("en-IN")} applicants got shares`;
    if (b.allottees >= b.applications) return { final: true, appsX: ratio, text: "Every applicant allotted", detail };
    return { final: true, appsX: ratio, text: `1 in ${fmtOdds(ratio)}`, detail };
  }
  const factor = APP_FACTOR[ipo?.type === "SME" ? "SME" : "Mainboard"][label];
  if (!factor || sharesSub == null || !(Number(sharesSub) > 0)) return null;
  const x = Number(sharesSub);
  if (x <= 1) return { final: false, appsX: x, text: "Everyone gets shares", detail: "Category is under 1× subscribed so far" };
  const appsX = x * factor;
  if (appsX <= 1) return { final: false, appsX, text: "Almost everyone gets shares", detail: "Estimated from live bids · exact after the basis of allotment" };
  return { final: false, appsX, text: `≈1 in ${fmtOdds(appsX)}`, detail: "Estimated from live bids · exact after the basis of allotment" };
}

function getLiveIPOS() {
  // Return cached result if data hasn't changed since last computation
  if (_liveIposCache && _liveIposCacheVersion === _liveDataVersion) {
    return _liveIposCache;
  }

  const today = new Date();
  const baseMap = new Map();

  // 1. Baseline IPOs
  IPOS_BASE.forEach((ipo) => {
    if (ipo && (ipo.id || ipo.slug)) {
      const key = ipo.id || ipo.slug;
      baseMap.set(key, ipo);
    }
  });

  // 2. Overlay live scraped items (includes dynamic SME IPOs not yet in baseline)
  if (_liveOverlay && _liveOverlay.byId) {
    Object.entries(_liveOverlay.byId).forEach(([id, patch]) => {
      if (!id || !patch) return;
      const existing = baseMap.get(id);
      if (existing) {
        let merged = { ...existing, ...patch };
        merged.company = cleanCompanyName(merged.company);
        merged.name = cleanCompanyName(merged.name);
        if (patch.sub) {
          merged.sub = { ...(existing.sub || {}), ...patch.sub };
        }
        baseMap.set(id, merged);
      } else if (IPOS_BASE.length > 0) {
        // Only once /ipos.json is in: before that every IPO would land here
        // and be shown with a guessed type (mainboard IPOs labelled SME).
        let merged = { id, company: patch.company || patch.name || id, type: patch.type || "SME", ...patch };
        merged.company = cleanCompanyName(merged.company);
        merged.name = cleanCompanyName(merged.name);
        baseMap.set(id, merged);
      }
    });
  }

  // 3. Apply realtime prices, status and validate financials
  const mergedList = Array.from(baseMap.values()).map((merged) => {
    let finalIpo = merged;
    if (_realtimePrices[merged.id]) {
      finalIpo = { ...finalIpo, currentPrice: _realtimePrices[merged.id].price };
    }
    finalIpo = applyDocFinancials({ ...finalIpo, status: liveStatus(finalIpo, today) });
    if (finalIpo.status !== "Listed") {
      finalIpo.listedAt = null;
      finalIpo.currentPrice = null;
    }
    // Raw GMP fields are never used. Market Demand is shown only as the
    // pipeline's consensus (3+ of 5 trackers agree), only while fresh, and
    // never once listed.
    finalIpo.gmp = null;
    finalIpo.estListing = null;
    finalIpo.gmpHistory = [];
    finalIpo.marketDemand = validMarketDemand(finalIpo);
    if (finalIpo.fin) {
      finalIpo.fin = validateFinancials(finalIpo);
    }
    return finalIpo;
  });

  // Only show what's actionable now (see isIpoVisible in seo.js):
  // upcoming within 30 days, open/closed, and listed for 7 days.
  const result = dedupeIpoList(mergedList.filter((ipo) => isIpoVisible(ipo, today)));
  _liveIposCache = result;
  _liveIposCacheVersion = _liveDataVersion;
  return result;
}

export function normalizeIPO(raw) {
  if (!raw) return null;
  const company = cleanCompanyName(raw.company || raw.name || raw.id || "IPO");
  const type = String(raw.type || "Mainboard").toUpperCase().includes("SME") ? "SME" : "Mainboard";
  const status = getComputedStatus(raw);
  const id = String(raw.id || "").toLowerCase().trim();
  const slug = String(raw.slug || id).toLowerCase().trim();

  return {
    ...raw,
    id,
    slug,
    company,
    name: displayIpoName(raw),
    type,
    status,
    strengths: Array.isArray(raw.strengths) ? raw.strengths : [],
    risks: Array.isArray(raw.risks) ? raw.risks : [],
    gmpHistory: [],
    about: typeof raw.about === "string" ? raw.about : "",
    priceMin: raw.priceMin != null ? Number(raw.priceMin) : null,
    priceMax: raw.priceMax != null ? Number(raw.priceMax) : null,
    lot: raw.lot != null ? Number(raw.lot) : null,
    gmp: null,
    estListing: null,
    issueSize: raw.issueSize != null ? Number(raw.issueSize) : (raw.freshIssue != null ? Number(raw.freshIssue) + Number(raw.ofs || 0) : null),
    freshIssue: raw.freshIssue != null ? Number(raw.freshIssue) : null,
    ofs: raw.ofs != null ? Number(raw.ofs) : null,
    sub: raw.sub && typeof raw.sub === "object" ? raw.sub : null,
    fin: raw.fin && typeof raw.fin === "object" ? raw.fin : null,
  };
}

function findIpoByIdOrSlug(idOrSlug) {
  if (!idOrSlug) return null;
  try {
    const all = getLiveIPOS();
    const target = String(idOrSlug).toLowerCase().trim();

    const match = all.find((i) => {
      if (!i) return false;
      const id = String(i.id || "").toLowerCase();
      const slug = String(i.slug || "").toLowerCase();
      if (id === target || slug === target) return true;
      const cleanId = id.replace(/-(limited|ltd|bse-sme|nse-sme|sme|mainboard)$/g, "");
      const cleanTarget = target.replace(/-(limited|ltd|bse-sme|nse-sme|sme|mainboard)$/g, "");
      if (cleanId === cleanTarget) return true;
      
      const iTokens = companyTokens(i.company || i.name);
      const targetTokens = companyTokens(target);
      if (iTokens.length > 0 && targetTokens.length > 0 && iTokens.join("-") === targetTokens.join("-")) {
        return true;
      }
      return false;
    });

    return match ? normalizeIPO(match) : null;
  } catch (err) {
    console.error("Error finding IPO by ID/slug:", err);
    return null;
  }
}

const STATUS_PRIORITY_MAP = {
  Open: 1,
  Upcoming: 2,
  Closed: 3,
  Listed: 4
};

const sortIposLogically = (ipos) => {
  return [...ipos].sort((a, b) => {
    const statusA = a.status || getComputedStatus(a);
    const statusB = b.status || getComputedStatus(b);
    const pA = STATUS_PRIORITY_MAP[statusA] || 99;
    const pB = STATUS_PRIORITY_MAP[statusB] || 99;
    if (pA !== pB) return pA - pB;

    if (statusA === "Open") {
      if (!a.close && !b.close) return 0;
      if (!a.close) return 1;
      if (!b.close) return -1;
      return a.close.localeCompare(b.close);
    }
    if (statusA === "Upcoming") {
      if (!a.open && !b.open) return 0;
      if (!a.open) return 1;
      if (!b.open) return -1;
      return a.open.localeCompare(b.open);
    }
    if (statusA === "Closed") {
      if (!a.close && !b.close) return 0;
      if (!a.close) return 1;
      if (!b.close) return -1;
      return b.close.localeCompare(a.close);
    }
    if (statusA === "Listed") {
      if (!a.listing && !b.listing) return 0;
      if (!a.listing) return 1;
      if (!b.listing) return -1;
      return b.listing.localeCompare(a.listing);
    }
    return 0;
  });
};

const sortDocumentsLogically = (ipos) => {
  const statusPriority = {
    Open: 1,
    Upcoming: 2,
    Closed: 3,
    Listed: 4
  };

  return [...ipos].sort((a, b) => {
    const pA = statusPriority[a.status] || 99;
    const pB = statusPriority[b.status] || 99;
    if (pA !== pB) return pA - pB;

    if (a.status === "Open") {
      if (!a.open && !b.open) return 0;
      if (!a.open) return 1;
      if (!b.open) return -1;
      return b.open.localeCompare(a.open); // latest opening first
    }
    if (a.status === "Upcoming") {
      if (!a.open && !b.open) return 0;
      if (!a.open) return 1;
      if (!b.open) return -1;
      return a.open.localeCompare(b.open); // nearest upcoming first
    }
    if (a.status === "Closed") {
      if (!a.close && !b.close) return 0;
      if (!a.close) return 1;
      if (!b.close) return -1;
      return b.close.localeCompare(a.close); // most recently closed first
    }
    if (a.status === "Listed") {
      if (!a.listing && !b.listing) return 0;
      if (!a.listing) return 1;
      if (!b.listing) return -1;
      return b.listing.localeCompare(a.listing); // most recently listed first
    }
    return 0;
  });
};

/* =====================================================================
   NOTIFICATIONS — auto-generated from live IPO data (dates + doc links),
   persisted in localStorage, refreshed when IPO/live data changes (not
   on price ticks). Fired-id ledger prevents mobile re-fires on reload.
===================================================================== */
const NOTIF_STORAGE_KEY = "calmcapital-notifications";
const SEEN_PIPELINE_KEY = "calmcapital-notif-seen-pipeline";
const SEEN_REALTIME_KEY = "calmcapital-notif-seen-realtime";
const FIRED_NOTIF_IDS_KEY = "calmcapital-notif-fired-ids";
/** In-memory for the current SPA session — covers mobile Safari storage hiccups. */
const _sessionFiredNotifs = new Set();

function loadFiredNotifIds() {
  const fired = new Set(_sessionFiredNotifs);
  try {
    const raw = localStorage.getItem(FIRED_NOTIF_IDS_KEY);
    if (raw) JSON.parse(raw).forEach((id) => { if (id) fired.add(id); });
  } catch { /* ignore */ }
  return fired;
}

function markNotifFired(id, firedSet) {
  if (!id) return;
  firedSet.add(id);
  _sessionFiredNotifs.add(id);
  try {
    localStorage.setItem(FIRED_NOTIF_IDS_KEY, JSON.stringify([...firedSet].slice(-500)));
  } catch { /* private mode / quota — session set still guards this tab */ }
}

function persistFiredNotifIds(firedSet) {
  try {
    localStorage.setItem(FIRED_NOTIF_IDS_KEY, JSON.stringify([...firedSet].slice(-500)));
  } catch { /* ignore */ }
}

function loadSeenPipelineIds() {
  const seen = new Set();
  try {
    const raw = localStorage.getItem(SEEN_PIPELINE_KEY);
    if (raw) JSON.parse(raw).forEach((id) => { if (id) seen.add(id); });
  } catch { /* ignore */ }
  return seen;
}

function saveSeenPipelineIds(seen) {
  try {
    localStorage.setItem(SEEN_PIPELINE_KEY, JSON.stringify([...seen]));
  } catch { /* storage unavailable */ }
}

const NOTIF_ALLOWED_TYPES = new Set([
  "open", "opens-tomorrow", "close", "listing-tomorrow", "listing",
  "pipeline-new", "announced", "drhp", "rhp",
]);

function hydrateNotificationsFromStorage() {
  try {
    const raw = localStorage.getItem(NOTIF_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed
      .filter((n) => n && n.id && NOTIF_ALLOWED_TYPES.has(n.type) && n.title && n.message)
      .filter((n) => n.type !== "announced" && n.type !== "drhp")
      .map((n) => ({
        ...n,
        createdAt: isRealtimeNotifType(n.type)
          ? n.createdAt
          : n.date
            ? notificationStampAt(n.date)
            : n.createdAt,
      }));
    const fired = loadFiredNotifIds();
    const seenPipeline = loadSeenPipelineIds();
    parsed.forEach((n) => {
      if (n?.id) fired.add(n.id);
      if (n?.ipoId && (n.type === "announced" || n.type === "drhp" || n.type === "pipeline-new")) {
        seenPipeline.add(n.ipoId);
      }
    });
    _sessionFiredNotifs.clear();
    fired.forEach((id) => _sessionFiredNotifs.add(id));
    persistFiredNotifIds(fired);
    saveSeenPipelineIds(seenPipeline);

    return valid;
  } catch {
    return [];
  }
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function ymd(d = new Date()) {
  if (!d) return "";
  if (typeof d === "string") return d.slice(0, 10);
  const p = istClockParts(d);
  return `${p.y}-${pad2(p.m)}-${pad2(p.d)}`;
}

function addDays(dateStr, days) {
  return addCalendarDaysYmd(dateStr, days);
}

/** IST calendar parts for a Date. */
function istClockParts(date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
    const get = (t) => {
      const found = parts.find((p) => p.type === t);
      return found ? Number(found.value) : null;
    };
    const y = get("year");
    const m = get("month");
    const d = get("day");
    const h = get("hour");
    const mi = get("minute");
    if (y !== null && m !== null && d !== null && h !== null && mi !== null) {
      return { y, m, d, h, mi };
    }
  } catch (e) {
    console.warn("istClockParts failed, falling back to local time:", e);
  }
  return {
    y: date.getFullYear(),
    m: date.getMonth() + 1,
    d: date.getDate(),
    h: date.getHours(),
    mi: date.getMinutes(),
  };
}

function addCalendarDaysYmd(ymdStr, days) {
  if (!ymdStr) return null;
  const [y, m, d] = ymdStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/**
 * Notification "day" rolls at 10:00 AM IST.
 * Before 10 AM, the active notification day is still yesterday.
 */
function getNotificationDayStr(now = new Date()) {
  const p = istClockParts(now);
  let day = `${p.y}-${pad2(p.m)}-${pad2(p.d)}`;
  if (p.h < 10) day = addCalendarDaysYmd(day, -1);
  return day;
}

/** Stable timestamp: event date at 10:00 AM IST (schedule alerts only). */
function notificationStampAt(dateStr) {
  if (!dateStr) return Date.now();
  return new Date(`${dateStr}T10:00:00+05:30`).getTime();
}

function isRealtimeNotifType(type) {
  return type === "pipeline-new" || type === "announced" || type === "drhp" || type === "rhp";
}

/** When a pipeline IPO was first discovered (server-side auditTrail / discoveredAt). */
function getPipelineDiscoveredMs(ipo) {
  if (ipo?.discoveredAt) {
    const ms = Date.parse(ipo.discoveredAt);
    if (Number.isFinite(ms)) return ms;
  }
  const created = ipo?.auditTrail?.find((a) => a.action === "created");
  if (created?.timestamp) {
    const ms = Date.parse(created.timestamp);
    if (Number.isFinite(ms)) return ms;
  }
  return null;
}

/** Upcoming pipeline IPO with DRHP filed — belongs in Upcoming tab. */
function isPipelineIpo(ipo) {
  const status = getComputedStatus(ipo);
  if (status !== "Upcoming" || ipo.open) return false;
  return Boolean(ipo.drhp) || ipo.status === "DRHP Filed";
}

function ymdFromMs(ms) {
  if (!Number.isFinite(ms)) return null;
  const p = istYmdParts(new Date(ms));
  return `${p.y}-${pad2(p.m)}-${pad2(p.d)}`;
}

function resolveNotifCreatedAt(cand, existing, clock = Date.now()) {
  // Never reset an existing stamp — stops "Just now" on every visit
  if (existing?.createdAt) return existing.createdAt;
  // DRHP / new IPO: real discovery time (verifiedAt if known, else when first seen)
  if (isRealtimeNotifType(cand.type)) {
    if (cand.createdAtHint && Number.isFinite(cand.createdAtHint)) return cand.createdAtHint;
    return clock;
  }
  // Open / close / listing batch: always 10 AM IST on the event day
  return notificationStampAt(cand.date);
}

function daysBetweenYmd(a, b) {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  const ms = Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad);
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

function computeAllNotifications(ipos, now = new Date()) {
  const notifDay = getNotificationDayStr(now);
  const tomorrow = addCalendarDaysYmd(notifDay, 1);
  const ist = istClockParts(now);
  const calendarToday = `${ist.y}-${pad2(ist.m)}-${pad2(ist.d)}`;
  const candidates = [];

  // Keep a short feed history (event days within last 5 notif-days)
  const stillVisible = (eventDay) => {
    if (!eventDay) return false;
    const diff = daysBetweenYmd(eventDay, notifDay);
    return diff >= 0 && diff <= 5;
  };

  for (const ipo of ipos) {
    const status = String(ipo.status || "");

    // ── Realtime: New pipeline IPO (DRHP filed → Upcoming tab) — ONE alert per IPO ever
    const discoveredMs = getPipelineDiscoveredMs(ipo);
    if (isPipelineIpo(ipo) && discoveredMs) {
      const eventDay = ymdFromMs(discoveredMs) || calendarToday;
      if (stillVisible(eventDay)) {
        candidates.push({
          id: `${ipo.id}-pipeline-new`,
          type: "pipeline-new",
          ipoId: ipo.id,
          title: `New IPO: ${ipo.company}`,
          message: `DRHP filed — added to Upcoming. Subscription dates to be announced.`,
          date: eventDay,
          realtime: true,
          createdAtHint: discoveredMs,
        });
      }
    }

    if (ipo.rhp && (status === "Upcoming" || status === "Open" || getComputedStatus(ipo) === "Upcoming" || getComputedStatus(ipo) === "Open")) {
      const verifiedMs = ipo.finMeta?.verifiedAt ? Date.parse(ipo.finMeta.verifiedAt) : NaN;
      const filingDate = ipo.finMeta?.filingDate || null;
      const rhpDay = filingDate || (ipo.open ? addCalendarDaysYmd(ipo.open, -3) : null);
      if (rhpDay && stillVisible(rhpDay)) {
        candidates.push({
          id: `${ipo.id}-rhp`,
          type: "rhp",
          ipoId: ipo.id,
          title: `${ipo.company}: RHP Filed`,
          message: `Red Herring Prospectus filed${
            ipo.priceMin != null || ipo.priceMax != null ? `. Price set at ${formatPriceBand(ipo.priceMin, ipo.priceMax)}` : ""
          }.`,
          date: rhpDay,
          realtime: true,
          createdAtHint: Number.isFinite(verifiedMs) ? verifiedMs : null,
        });
      }
    }

    // ── 10 AM IST daily batch ──

    // Opens today (notification day)
    if (ipo.open && stillVisible(ipo.open) && ipo.open === notifDay) {
      candidates.push({
        id: `${ipo.id}-open-${ipo.open}`,
        type: "open",
        ipoId: ipo.id,
        title: `${ipo.company} Opens Today`,
        message: `Subscription window is now active. Price: ${formatPriceBand(ipo.priceMin, ipo.priceMax)}.`,
        date: ipo.open,
      });
    } else if (ipo.open && stillVisible(ipo.open) && ipo.open < notifDay) {
      candidates.push({
        id: `${ipo.id}-open-${ipo.open}`,
        type: "open",
        ipoId: ipo.id,
        title: `${ipo.company} Opened`,
        message: `Subscription opened on ${formatDate(ipo.open)}. Price: ${formatPriceBand(ipo.priceMin, ipo.priceMax)}.`,
        date: ipo.open,
      });
    }

    // Opens tomorrow
    if (ipo.open && ipo.open === tomorrow) {
      candidates.push({
        id: `${ipo.id}-opens-tomorrow-${ipo.open}`,
        type: "opens-tomorrow",
        ipoId: ipo.id,
        title: `${ipo.company} Opens Tomorrow`,
        message: `Subscription starts tomorrow, ${formatDate(ipo.open)}. Price: ${formatPriceBand(ipo.priceMin, ipo.priceMax)}.`,
        date: notifDay,
      });
    }

    // Last Day to Apply — on close notification-day, hidden after 4:50 PM IST on that calendar day
    if (ipo.close && ipo.close === notifDay) {
      const pastCloseDeadline =
        calendarToday > ipo.close || (calendarToday === ipo.close && (ist.h > 16 || (ist.h === 16 && ist.mi >= 50)));
      if (!pastCloseDeadline) {
        candidates.push({
          id: `${ipo.id}-close-${ipo.close}`,
          type: "close",
          ipoId: ipo.id,
          title: `Last Day to Apply: ${ipo.company}`,
          message: `Subscription closes today. Price: ${formatPriceBand(ipo.priceMin, ipo.priceMax)}.`,
          date: ipo.close,
        });
      }
    }

    // Lists tomorrow
    if (ipo.listing) {
      const eve = addCalendarDaysYmd(ipo.listing, -1);
      if (eve && stillVisible(eve) && (eve === notifDay || eve < notifDay)) {
        if (ipo.listing > calendarToday || (ipo.listing === calendarToday && ist.h < 10)) {
          candidates.push({
            id: `${ipo.id}-listing-tomorrow-${eve}`,
            type: "listing-tomorrow",
            ipoId: ipo.id,
            title: `${ipo.company} Lists Tomorrow`,
            message: `Shares will list on the exchange on ${formatDate(ipo.listing)}.`,
            date: eve,
          });
        }
      }
    }

    // Listed today (from 10 AM batch on listing day)
    if (ipo.listing && stillVisible(ipo.listing)) {
      const issuePrice = ipo.priceMax || ipo.priceMin;
      let title = `${ipo.company} Listed Today`;
      let message = `Shares have officially listed and are now trading on ${formatDate(ipo.listing)}.`;

      if (ipo.listedAt && issuePrice) {
        const gainPct = ((ipo.listedAt - issuePrice) / issuePrice) * 100;
        const gainVal = Math.abs(gainPct).toFixed(1).replace(/\.0$/, "");
        let performanceStr = "";
        if (gainPct > 0) performanceStr = `listed at a ${gainVal}% premium`;
        else if (gainPct < 0) performanceStr = `listed at a ${gainVal}% discount`;
        else performanceStr = `listed flat (0%)`;
        title = `${ipo.company} ${performanceStr}.`;
        const statusLabel = gainPct > 0 ? "Premium" : gainPct < 0 ? "Discount" : "Flat";
        const sign = gainPct > 0 ? "+" : "";
        const formattedGain = sign + gainPct.toFixed(1).replace(/\.0$/, "");
        message = `Listing Price: ₹${ipo.listedAt} | Issue Price: ₹${issuePrice} | Listing Gain/Loss: ${formattedGain}% | Status: ${statusLabel} | Listing Date: ${formatDate(ipo.listing)}.`;
      }

      if (ipo.listing <= notifDay) {
        candidates.push({
          id: `${ipo.id}-listing-${ipo.listing}`,
          type: "listing",
          ipoId: ipo.id,
          title: ipo.listing === notifDay ? title : `${ipo.company} Listed`,
          message,
          date: ipo.listing,
        });
      }
    }
  }

  return candidates;
}

function useNotifications(liveDataVersion) {
  const [notifications, setNotifications] = useState(() => hydrateNotificationsFromStorage());
  const [open, setOpen] = useState(false);

  const ALLOWED = NOTIF_ALLOWED_TYPES;

  useEffect(() => {
    const ipos = getLiveIPOS();
    if (!ipos.length) return;

    const now = new Date();
    const candidates = computeAllNotifications(ipos, now);
    const candidateIds = new Set(candidates.map((c) => c.id));

    setNotifications((prev) => {
      const retentionMs = 5 * 24 * 60 * 60 * 1000;
      const clock = Date.now();
      const prevById = new Map(prev.map((n) => [n.id, n]));

      let seenRealtime = new Set();
      try {
        const rawSeen = localStorage.getItem(SEEN_REALTIME_KEY);
        if (rawSeen) seenRealtime = new Set(JSON.parse(rawSeen));
      } catch { /* ignore */ }

      const firedIds = loadFiredNotifIds();
      const seenPipeline = loadSeenPipelineIds();

      prev.forEach((n) => {
        if (n?.id) firedIds.add(n.id);
        if (n?.ipoId && (n.type === "pipeline-new" || n.type === "announced" || n.type === "drhp")) {
          seenPipeline.add(n.ipoId);
        }
      });

      const activePrev = prev.filter((n) => {
        if (!n || !ALLOWED.has(n.type)) return false;
        if (n.type === "announced" || n.type === "drhp") return false;
        if (!candidateIds.has(n.id)) {
          if (n.ipoId && n.type === "pipeline-new") seenPipeline.add(n.ipoId);
          return false;
        }
        const stamp = isRealtimeNotifType(n.type)
          ? n.createdAt
          : n.date
            ? notificationStampAt(n.date)
            : n.createdAt;
        if (stamp && clock - stamp > retentionMs) {
          if (n.ipoId && n.type === "pipeline-new") seenPipeline.add(n.ipoId);
          return false;
        }
        return true;
      });

      const existingIds = new Set(activePrev.map((n) => n.id));
      const nextList = activePrev.map((n) => ({
        ...n,
        createdAt: resolveNotifCreatedAt(n, n, clock),
      }));

      for (const cand of candidates) {
        if (existingIds.has(cand.id)) continue;
        // Never re-fire an alert that already fired on this device (mobile-safe ledger)
        if (firedIds.has(cand.id) || _sessionFiredNotifs.has(cand.id)) continue;

        if (cand.type === "pipeline-new") {
          if (seenPipeline.has(cand.ipoId)) {
            markNotifFired(cand.id, firedIds);
            continue;
          }
          // Mark fired synchronously BEFORE state update — stops Strict Mode / mobile double-fire
          markNotifFired(cand.id, firedIds);
          seenPipeline.add(cand.ipoId);
          saveSeenPipelineIds(seenPipeline);

          const createdAt = resolveNotifCreatedAt(cand, prevById.get(cand.id), clock);
          nextList.push({ ...cand, read: false, createdAt });
          existingIds.add(cand.id);
          continue;
        }

        if (isRealtimeNotifType(cand.type) && seenRealtime.has(cand.id)) continue;

        const createdAt = resolveNotifCreatedAt(cand, prevById.get(cand.id), clock);
        if (isRealtimeNotifType(cand.type) && createdAt && clock - createdAt > retentionMs) {
          seenRealtime.add(cand.id);
          markNotifFired(cand.id, firedIds);
          continue;
        }

        markNotifFired(cand.id, firedIds);
        nextList.push({ ...cand, read: false, createdAt });
        existingIds.add(cand.id);
        if (isRealtimeNotifType(cand.type)) seenRealtime.add(cand.id);
      }

      nextList.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

      try {
        localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(nextList));
        localStorage.setItem(SEEN_REALTIME_KEY, JSON.stringify([...seenRealtime]));
        persistFiredNotifIds(firedIds);
        saveSeenPipelineIds(seenPipeline);
      } catch { /* storage unavailable */ }

      return nextList;
    });
  }, [liveDataVersion, ALLOWED]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const markAllRead = useCallback(() => {
    setNotifications((prev) => {
      if (prev.every((n) => n.read)) return prev;
      const updated = prev.map((n) => ({ ...n, read: true }));
      try { localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(updated)); } catch { /* storage unavailable */ }
      return updated;
    });
  }, []);

  const toggleOpen = useCallback(() => {
    setOpen((o) => {
      const next = !o;
      if (next) markAllRead();
      return next;
    });
  }, [markAllRead]);

  return { notifications, unreadCount, open, setOpen, toggleOpen };
}

const NOTIF_ICON = { open: TrendingUp, close: Clock, listing: Activity, "listing-tomorrow": Calendar, doc: FileText };
const NOTIF_COLOR = { open: BRAND.green, close: "#F0A202", listing: BRAND.blue, "listing-tomorrow": "#8b5cf6", doc: "#64748b" };

function NotificationBell({ hook, onOpenIpo }) {
  const { notifications, unreadCount, open, toggleOpen, setOpen } = hook;
  const panelRef = useRef(null);
  const [timeTick, setTimeTick] = useState(0);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e) => { if (panelRef.current && !panelRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open, setOpen]);

  useEffect(() => {
    if (!open) return;
    const interval = setInterval(() => {
      setTimeTick((t) => t + 1);
    }, 10000);
    return () => clearInterval(interval);
  }, [open]);

  // Relative-time formatter
  const relTime = (createdAt) => {
    if (!createdAt) return "";
    const diffMs = Date.now() - createdAt;
    if (diffMs < 0) return "Just now";
    
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins} min ago`;
    
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) {
      if (hrs === 1) return "1 hour ago";
      return `${hrs} hours ago`;
    }
    
    const days = Math.floor(hrs / 24);
    if (days === 1) return "Yesterday";
    return `${days} days ago`;
  };

  // Icon + color config per notification type
  const iconConfig = {
    "pipeline-new":     { Icon: PlusCircle,  bg: "rgba(28,155,218,0.2)",  color: BRAND.blue },
    announced:          { Icon: PlusCircle,  bg: "rgba(28,155,218,0.2)",  color: BRAND.blue },
    drhp:               { Icon: FileText,    bg: "rgba(100,116,139,0.2)", color: "#64748b" },
    rhp:                { Icon: FileText,    bg: "rgba(100,116,139,0.2)", color: "#64748b" },
    open:               { Icon: TrendingUp,  bg: "rgba(16,185,129,0.2)",  color: "#10b981" },
    "opens-tomorrow":   { Icon: Calendar,    bg: "rgba(28,155,218,0.2)",  color: BRAND.blue },
    close:              { Icon: Clock,       bg: "rgba(239,68,68,0.2)",   color: "#ef4444" },
    "listing-tomorrow": { Icon: Calendar,    bg: "rgba(245,158,11,0.2)",  color: "#f59e0b" },
    listing:            { Icon: Activity,    bg: "rgba(16,185,129,0.2)",  color: "#10b981" },
  };

  return (
    <div className="relative" ref={panelRef}>
      {/* Bell button */}
      <button
        onClick={toggleOpen}
        className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/30 dark:bg-panel/30 hover:border-slate-300 dark:hover:border-slate-700 flex items-center justify-center text-slate-500 hover:text-slate-700 relative shadow-sm"
      >
        <Bell size={14} />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-blue-500 ring-2 ring-white dark:ring-canvas" />
        )}
      </button>

      {/* Dropdown panel */}
      {open && (
        <div
          className="fixed sm:absolute top-[72px] sm:top-12 left-4 right-4 sm:left-auto sm:right-0 w-auto sm:w-96 rounded-2xl overflow-hidden z-30 shadow-2xl"
          style={{ background: "rgba(17,24,39,0.97)", border: "1px solid rgba(255,255,255,0.1)", backdropFilter: "blur(24px)" }}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: "rgba(255,255,255,0.07)" }}>
            <p className="text-base font-bold text-white">Notifications</p>
            {notifications.length > 0 && (
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full" style={{ background: "rgba(52,74,97,0.9)", color: "#8EA1B7" }}>
                {notifications.length} total
              </span>
            )}
          </div>

          {/* Notification list */}
          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <Bell size={24} className="mx-auto mb-3" style={{ color: "#374151" }} />
                <p className="text-sm" style={{ color: "#64748b" }}>No notifications yet — IPO opens, closes and listings will appear here.</p>
              </div>
            ) : (
              notifications.map((n, idx) => {
                const defaultCfg = { Icon: FileText, bg: "rgba(100,116,139,0.2)", color: "#64748b" };
                const cfg = iconConfig[n.type] || defaultCfg;
                const Icon = cfg.Icon || FileText;
                return (
                  <button
                    key={n.id}
                    onClick={() => onOpenIpo?.(n.ipoId)}
                    className="w-full flex items-start gap-3.5 px-5 py-4 text-left transition-colors last:pb-5"
                    style={{ borderBottom: idx < notifications.length - 1 ? "1px solid rgba(255,255,255,0.05)" : "none" }}
                    onMouseEnter={(e) => e.currentTarget.style.background = "rgba(255,255,255,0.04)"}
                    onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
                  >
                    {/* Icon circle */}
                    <div
                      className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5"
                      style={{ background: cfg.bg }}
                    >
                      <Icon size={15} style={{ color: cfg.color }} />
                    </div>

                    {/* Text */}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold leading-snug text-white">{n.title}</p>
                      <p className="text-xs mt-0.5" style={{ color: "#64748b" }}>
                        {n.message}
                        {n.createdAt ? ` · ${relTime(n.createdAt)}` : ""}
                      </p>
                    </div>

                    {/* Unread dot */}
                    {!n.read && (
                      <span className="w-2 h-2 rounded-full mt-1.5 shrink-0" style={{ background: BRAND.blue }} />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// Pulls the investorgain.com scrape result your GitHub Action publishes
// (see public/live-data.json in the automation repo) and overlays it onto
// the baseline data. Call this from App on load, hourly, and on manual
// refresh. Returns true/false so the caller can show sync status.
async function fetchLiveData(rawUrl) {
  if (!rawUrl) return false;
  try {
    // no-cache = always revalidate, but an unchanged file comes back as a tiny 304.
    const res = await fetch(rawUrl, { cache: "no-cache" });
    if (!res.ok) return false;
    const json = await res.json();
    if (!json || typeof json.ipos !== "object") return false;
    // An empty/seed file (updatedAt still null, or no IPOs yet) means the
    // GitHub Action hasn't completed a real scrape yet — treat that as "not
    // synced" rather than fabricating a fresh timestamp.
    if (!json.updatedAt || Object.keys(json.ipos).length === 0) return false;
    // Extra sanity check: a scrape can "succeed" (valid JSON, real
    // timestamp, non-empty ipos object) while every entry is still missing
    // real data (subscription, status or dates) — e.g. a column-mapping bug in the scraper. That's
    // not a real sync even though nothing technically errored, so don't
    // report it as one.
    const hasRealData = Object.values(json.ipos).some((patch) => patch && ((patch.sub && typeof patch.sub === "object" && Object.values(patch.sub).some((v) => typeof v === "number")) || typeof patch.status === "string" || typeof patch.open === "string"));
    if (!hasRealData) return false;
    _liveOverlay = { updatedAt: json.updatedAt, byId: json.ipos };
    invalidateLiveIposCache();
    return true;
  } catch {
    return false;
  }
}

// Single source of truth for "how fresh is this data" — read live everywhere
// it's displayed (sidebar footer, AI assistant) instead of ever hardcoding a date.
function formatDataAsOf() {
  return _liveOverlay.updatedAt
    ? new Date(_liveOverlay.updatedAt).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : DATA_AS_OF;
}

const STATUS_COLOR = { Open: BRAND.green, Closed: "#94A3B8", Upcoming: "#F0A202", Listed: BRAND.blue };
const TrendIcon = ({ trend, size = 13 }) =>
  trend === "up" ? <TrendingUp size={size} style={{ color: BRAND.green }} /> :
  trend === "down" ? <TrendingDown size={size} className="text-rose-500" /> :
  <Minus size={size} className="text-slate-400" />;

/* =====================================================================
   PERSISTENT WATCHLIST (survives reloads via browser localStorage)
===================================================================== */
function useWatchlist() {
  const [ids, setIds] = useState([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("ipo-watchlist");
      const parsed = raw ? JSON.parse(raw) : [];
      // A corrupt value (e.g. null) used to crash every .includes() call.
      if (Array.isArray(parsed)) setIds(parsed.filter((x) => typeof x === "string" || typeof x === "number"));
    } catch { /* no saved watchlist yet, or storage unavailable (e.g. private browsing) */ }
    setReady(true);
  }, []);

  // Keep several open tabs in step (otherwise the last tab to write wins).
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== "ipo-watchlist") return;
      try {
        const v = JSON.parse(e.newValue || "[]");
        if (Array.isArray(v)) setIds(v);
      } catch { /* ignore */ }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const toggle = useCallback((id) => {
    setIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try { localStorage.setItem("ipo-watchlist", JSON.stringify(next)); } catch { /* storage unavailable */ }
      return next;
    });
  }, []);

  return useMemo(() => ({ ids, toggle, ready }), [ids, toggle, ready]);
}

/* =====================================================================
   IPO PROFIT / LOSS CALCULATOR
===================================================================== */
const STATUS_ORDER = ["Open", "Upcoming", "Closed", "Listed"];
let _sortedCalcIposCache = null;
let _sortedCalcIposVersion = -1;

function sortedCalcIpos() {
  if (_sortedCalcIposCache && _sortedCalcIposVersion === _liveDataVersion) {
    return _sortedCalcIposCache;
  }
  const all = getLiveIPOS();
  const sorted = [...all].sort((a, b) => {
    const statusA = a.status || getComputedStatus(a);
    const statusB = b.status || getComputedStatus(b);
    const si = STATUS_ORDER.indexOf(statusA);
    const sj = STATUS_ORDER.indexOf(statusB);
    if (si !== sj) return si - sj;
    // Within same status: Mainboard IPOs first, then SME
    const isSmeA = a.type === "SME" ? 1 : 0;
    const isSmeB = b.type === "SME" ? 1 : 0;
    if (isSmeA !== isSmeB) return isSmeA - isSmeB;
    // Within same status and type: newest open/close date first
    const da = a.open || a.close || "";
    const db = b.open || b.close || "";
    return db.localeCompare(da);
  });
  _sortedCalcIposCache = sorted;
  _sortedCalcIposVersion = _liveDataVersion;
  return sorted;
}

function SectionSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-40 rounded-2xl bg-panel border border-line cc-shimmer" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-20 rounded-2xl bg-panel border border-line cc-shimmer" />)}
      </div>
      <div className="h-72 rounded-2xl bg-panel border border-line cc-shimmer" />
    </div>
  );
}

const CalculatorTab = React.memo(function CalculatorTab({ tick, onOpen }) {
  const allIpos = useMemo(() => {
    return sortedCalcIpos();
  }, [tick]);
  const [ipoId, setIpoId] = useState(() => {
    const openMainboard = allIpos.find((i) => i.status === "Open" && i.type !== "SME");
    if (openMainboard) return openMainboard.id;
    const openAny = allIpos.find((i) => i.status === "Open");
    if (openAny) return openAny.id;
    return allIpos[0]?.id || "";
  });
  const [lots, setLots] = useState(1);
  const [assumed, setAssumed] = useState("");
  useEffect(() => { setAssumed(""); }, [ipoId]);
  const [search, setSearch] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const [calcFilter, setCalcFilter] = useState(null); // null = All

  const ipo = allIpos.find((i) => i.id === ipoId) || allIpos[0] || null;

  const statusColors = {
    Open:     { bg: "rgba(16,185,129,0.12)", color: "#10b981", dot: "bg-emerald-500" },
    Upcoming: { bg: "rgba(240,162,2,0.12)",  color: "#d97706", dot: "bg-amber-500" },
    Closed:   { bg: "rgba(148,163,184,0.10)", color: "#64748b", dot: "bg-slate-400" },
    Listed:   { bg: "rgba(28,155,218,0.10)", color: BRAND.blue, dot: "bg-blue-400" },
  };

  const deferredSearch = useDeferredValue(search);

  const filtered = useMemo(() => {
    if (!listOpen) return [];
    const q = deferredSearch.trim().toLowerCase();
    return allIpos.filter((i) => {
      const matchSearch = !q || (i.company || i.name || "").toLowerCase().includes(q);
      const matchFilter = !calcFilter || i.status === calcFilter;
      return matchSearch && matchFilter;
    });
  }, [allIpos, deferredSearch, calcFilter, listOpen]);

  // Group filtered results by status in the correct display order in a single pass
  const grouped = useMemo(() => {
    if (!listOpen) return [];
    const groups = { Open: [], Upcoming: [], Closed: [], Listed: [] };
    for (const i of filtered) {
      const s = i.status || "Closed";
      if (groups[s]) groups[s].push(i);
    }
    return STATUS_ORDER.map((s) => ({
      status: s,
      items: groups[s] || [],
    })).filter((g) => g.items.length > 0);
  }, [filtered, listOpen]);

  if (!ipo) {
    return (
      <div className="bg-panel border border-slate-200 dark:border-white/5 rounded-3xl p-12 text-center shadow-sm">
        <CalcIcon size={48} className="mx-auto mb-4 text-slate-300 dark:text-slate-700" />
        <h2 className="text-lg font-bold text-slate-800 dark:text-white mb-2">Calculator Unavailable</h2>
        <p className="text-slate-500 text-sm max-w-sm mx-auto">
          No IPO database records are loaded. Please try reloading or check your connection.
        </p>
      </div>
    );
  }

  const p = price(ipo);
  const shares = (ipo.lot || 0) * lots;
  const inv = p * shares;
  const actualListing = ipo.listedAt && p ? Number(ipo.listedAt) : null;
  const assumedNum = Number(String(assumed).replace(/,/g, ""));
  const listingPrice = actualListing || (assumedNum > 0 ? assumedNum : null);
  const estListingValue = listingPrice != null ? listingPrice * shares : null;
  const profit = estListingValue != null ? estListingValue - inv : 0;
  const roi = inv ? (profit / inv) * 100 : 0;
  const breakeven = p;


  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-500/10 flex items-center justify-center text-teal-600 dark:text-teal-400">
          <CalcIcon size={16} />
        </div>
        <div>
          <h1 className="text-base font-extrabold text-[#0B1F33] dark:text-white tracking-tight">IPO Profit Calculator</h1>
          <p className="text-[11px] text-slate-455 dark:text-slate-500">Work out your investment, and profit or loss at any listing price</p>
        </div>
      </div>
      
      <div className="grid md:grid-cols-2 gap-6 items-start">
        {/* ── Input Card ── */}
        <div className="bg-panel border border-slate-200 dark:border-white/5 rounded-3xl p-6 shadow-sm dark:shadow-xl space-y-5">
          
          {/* IPO Selector */}
          <div>
            <div className="flex justify-between items-center mb-3">
              <p className="text-[11px] text-slate-450 dark:text-slate-500 font-bold">Select IPO</p>
              {onOpen && (
                <button
                  onClick={() => onOpen(ipo)}
                  className="text-[10px] text-blue-500 hover:text-blue-600 font-bold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  View Details <ExternalLink size={10} />
                </button>
              )}
            </div>
 
            {/* Selected IPO preview pill */}
            <button
              onClick={() => setListOpen((v) => !v)}
              className="w-full flex items-center gap-3 p-3 rounded-2xl border transition-all text-left"
              style={{
                background: listOpen ? "rgba(28,155,218,0.05)" : "transparent",
                borderColor: listOpen ? "rgba(28,155,218,0.4)" : "rgba(148,163,184,0.2)"
              }}
            >
              <CompanyAvatar name={ipo.company} logoUrl={ipo.logoUrl} size={36} website={ipo.website} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-slate-800 dark:text-white truncate">{ipo.company}</p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: statusColors[ipo.status]?.color || "#64748b" }}></span>
                  <span className="text-[10px] font-semibold mr-1" style={{ color: statusColors[ipo.status]?.color || "#64748b" }}>{ipo.status}</span>
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                    ipo.type === "SME"? "bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20"
                      : "bg-amber-500/10 text-amber-600 dark:text-amber-450 border border-amber-500/20"
                  }`}>
                    {ipo.type}
                  </span>
                </div>
              </div>
              <ChevronRight size={14} className={`text-slate-400 transition-transform shrink-0 ${listOpen ? "rotate-90" : ""}`} />
            </button>

            {/* Dropdown panel */}
            {listOpen && (
              <div className="mt-2 rounded-2xl border border-slate-200 dark:border-white/5 bg-panel shadow-xl overflow-hidden flex flex-col" style={{ maxHeight: "340px" }}>

                {/* ── Sticky header: filter tabs + search ── */}
                <div className="sticky top-0 z-20 bg-panel border-b border-line">

                  {/* Filter tabs */}
                  <div className="flex gap-1 p-2.5 pb-2">
                    {[null, "Open", "Upcoming", "Closed", "Listed"].map((f) => {
                      const label = f ?? "All";
                      const isActive = calcFilter === f;
                      return (
                        <button
                          key={label}
                          onClick={() => { setCalcFilter(f); setSearch(""); }}
                          className="flex-1 text-[10px] font-bold rounded-lg py-1 transition-all"
                          style={{
                            background: isActive ? BRAND.blue : "transparent",
                            color: isActive ? "#fff" : "#8EA1B7",
                            border: isActive ? `1px solid ${BRAND.blue}` : "1px solid transparent",
                          }}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Search */}
                  <div className="px-2.5 pb-2.5">
                    <div className="relative">
                      <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={calcFilter ? `Search ${calcFilter} IPOs…` : "Search all IPOs…"}
                        className="w-full bg-slate-50 dark:bg-panel border border-slate-200 dark:border-white/5 rounded-xl pl-8 pr-3 py-2 text-base md:text-xs outline-none text-slate-700 dark:text-slate-200 placeholder:text-slate-400"
                      />
                    </div>
                  </div>
                </div>

                {/* ── Scrollable IPO list ── */}
                <div className="overflow-y-auto flex-1">
                  {grouped.map((group) => (
                    <div key={group.status}>
                      {/* Only show group header when showing All */}
                      {!calcFilter && (
                        <div className="px-3 py-1.5">
                          <span
                            className="text-[11px] font-bold px-2 py-0.5 rounded-full"
                            style={{ background: statusColors[group.status]?.bg, color: statusColors[group.status]?.color }}
                          >
                            {group.status}
                          </span>
                        </div>
                      )}
                      {group.items.map((i) => (
                        <button
                          key={i.id}
                          onClick={() => { setIpoId(i.id); setListOpen(false); setSearch(""); }}
                          className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors text-left"
                          style={{
                            background: i.id === ipoId ? "rgba(28,155,218,0.06)" : "transparent",
                            contentVisibility: "auto",
                            containIntrinsicSize: "1px 48px"
                          }}
                        >
                          <CompanyAvatar name={i.company} logoUrl={i.logoUrl} size={30} website={i.website} />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">{i.company}</p>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className={`text-[11px] font-semibold px-1.5 py-0.2 rounded-full ${
                                i.type === "SME"? "bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20"
                                  : "bg-amber-500/10 text-amber-600 dark:text-amber-450 border border-amber-500/20"
                              }`}>
                                {i.type}
                              </span>
                              <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                · {i.priceMin || i.priceMax ? formatPriceBand(i.priceMin, i.priceMax) : "TBA"}
                              </span>
                            </div>
                          </div>
                          {i.id === ipoId && (
                            <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                          )}
                        </button>
                      ))}
                    </div>
                  ))}
                  {grouped.length === 0 && (
                    <p className="text-xs text-slate-400 text-center py-6">No IPOs found</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Key Info */}
          <div className="border-t border-slate-150 dark:border-slate-800 pt-4 space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-slate-550 dark:text-slate-400">Price band</span>
              <span className="font-mono text-slate-805 dark:text-slate-200 font-bold">{formatPriceBand(ipo.priceMin, ipo.priceMax)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-550 dark:text-slate-400">Lot size</span>
              <span className="font-mono text-slate-805 dark:text-slate-200 font-bold">{ipo.lot ? `${ipo.lot} shares` : "—"}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-550 dark:text-slate-400">Subscription (total)</span>
              <span className="font-mono text-slate-805 dark:text-slate-200 font-bold">{(ipo.sub?.overall ?? ipo.sub?.total) != null ? `${formatDecimal(ipo.sub?.overall ?? ipo.sub?.total)}×` : "—"}</span>
            </div>
          </div>

          {/* Lot counter */}
          <div className="border-t border-slate-150 dark:border-slate-800 pt-4">
            <p className="text-[11px] text-slate-450 dark:text-slate-500 font-bold mb-3">Number of Lots</p>
            <div className="flex items-center gap-4">
              <button 
                onClick={() => setLots((l) => Math.max(1, l - 1))} 
                className="w-12 h-12 rounded-xl border border-blue-500/40 text-blue-500 bg-slate-50 dark:bg-panel hover:bg-slate-100 dark:hover:bg-panel/80 flex items-center justify-center text-lg font-bold transition-all shadow-[0_0_10px_rgba(59,130,246,0.15)] focus:outline-none"
              >
                <Minus size={16} />
              </button>
              <div className="flex-1 bg-slate-50 dark:bg-panel border border-slate-200 dark:border-slate-800 rounded-xl h-12 flex items-center justify-center font-mono text-xl font-bold text-slate-800 dark:text-white">
                {lots}
              </div>
              <button 
                onClick={() => setLots((l) => l + 1)} 
                className="w-12 h-12 rounded-xl border border-blue-500/40 text-blue-500 bg-slate-50 dark:bg-panel hover:bg-slate-100 dark:hover:bg-panel/80 flex items-center justify-center text-lg font-bold transition-all shadow-[0_0_10px_rgba(59,130,246,0.15)] focus:outline-none"
              >
                <span className="text-xl">+</span>
              </button>
            </div>
          </div>

          {/* Listing price to test (no estimate is shown: GMP is no longer published) */}
          <div className="border-t border-slate-150 dark:border-slate-800 pt-4">
            {actualListing ? (
              <p className="text-sm text-slate-600 dark:text-slate-300">Listed at <span className="font-mono font-bold">{rupee(actualListing)}</span>. Results below use the actual listing price.</p>
            ) : (
              <label className="block">
                <span className="text-[11px] text-slate-450 dark:text-slate-500 font-bold">Listing price to test (₹ per share)</span>
                <input
                  type="number" inputMode="decimal" min="0" step="0.05"
                  value={assumed}
                  onChange={(e) => setAssumed(e.target.value)}
                  placeholder={p ? `e.g. ${Math.round(p * 1.1)}` : "Enter a price"}
                  className="mt-2 w-full h-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-panel px-4 font-mono text-lg text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
                <span className="block text-[10px] text-slate-400 dark:text-slate-500 mt-1.5">Your own assumption — we don't predict listing prices.</span>
              </label>
            )}
          </div>
        </div>

        {/* ── Result Card ── */}
        <div className="bg-panel border border-slate-200 dark:border-white/5 rounded-3xl p-6 shadow-sm dark:shadow-xl flex flex-col justify-between min-h-[340px]">
          <div className="space-y-4">
            <p className="text-[11px] text-slate-450 dark:text-slate-500 font-bold mb-1">Result</p>
            {[
              ["Shares allotted", shares.toLocaleString("en-IN")],
              ["Investment amount", rupee(inv)],
              ["Break-even price / share", rupee(breakeven)],
              [actualListing ? "Listing price / share" : "Your listing price / share", listingPrice != null ? rupee(listingPrice) : "—"],
              ["Value at that price", estListingValue != null ? rupee(estListingValue) : "—"],
            ].map(([l, v]) => (
              <div key={l} className="flex justify-between text-sm pb-3 border-b border-slate-150/60 dark:border-slate-800/60 last:border-b-0 last:pb-0">
                <span className="text-slate-550 dark:text-slate-400">{l}</span>
                <span className="font-mono text-slate-800 dark:text-slate-200 font-semibold">{v}</span>
              </div>
            ))}
          </div>
          
          <div className="border-t border-slate-150 dark:border-slate-800 pt-4 mt-6">
            <p className={`font-bold text-lg tracking-tight ${profit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-500 dark:text-red-400"}`}>
              {listingPrice == null ? "Enter a listing price to see profit or loss" : profit >= 0 ? `${actualListing ? "Listing" : "Profit"} gain: +${rupee(profit)} (+${roi.toFixed(1)}%)` : `${actualListing ? "Listing" : ""} Loss: ${rupee(profit)} (${roi.toFixed(1)}%)`.trim()}
            </p>
            <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-2 font-medium leading-relaxed">
              {actualListing ? "Based on the official listing price on listing day, before brokerage and taxes." : "Calculated from the price you enter — not a prediction. Brokerage and taxes not included."}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
});

/* =====================================================================
   LOGO REGISTRY — curated direct logo URLs for every IPO + broker.
   Priority order: direct CDN → Clearbit → Google favicon → initials.
   Only add entries where a reliable, high-quality logo URL is known.
===================================================================== */
const LOGO_REGISTRY = {
  // ── Brokers ──────────────────────────────────────────────────────────
  "upstox":          "https://logo.clearbit.com/upstox.com",
  "angel one":       "https://logo.clearbit.com/angelone.in",

  // ── Mainboard IPOs ───────────────────────────────────────────────────
  "sbi funds management": "https://logo.clearbit.com/sbimf.com",
  "sbi funds":            "https://logo.clearbit.com/sbimf.com",
  "cult.fit":             "https://logo.clearbit.com/cult.fit",
  "cultfit":              "https://logo.clearbit.com/cult.fit",
  "cube highways":        "https://logo.clearbit.com/cubehighways.com",
  "knack packaging":      "https://logo.clearbit.com/knackpackaging.com",
  "kusumgar":             "https://logo.clearbit.com/kusumgar.com",
  "aastha spintex":       "https://logo.clearbit.com/aasthaspintex.com",
  "csm technologies":     "https://logo.clearbit.com/csmtechnologies.com",
  "caliber mining":       "https://logo.clearbit.com/calibermining.com",
  "ratnadeep retail":     "https://logo.clearbit.com/ratnadeep.com",

  // ── SME IPOs (only those with a publicly reachable website logo) ─────
  "kratikal tech":        "https://logo.clearbit.com/kratikal.com",
  "kratikal":             "https://logo.clearbit.com/kratikal.com",
  "ic electricals":       "https://logo.clearbit.com/icelectricals.com",
  "sampark india logistics": "https://logo.clearbit.com/samparklogistics.com",
  "sampark logistics":    "https://logo.clearbit.com/samparklogistics.com",
  "devson catalyst":      "https://logo.clearbit.com/devson.in",
  "sotefin bharat":       "https://logo.clearbit.com/sotefin.com",
};

const _logoRegistryKeys = Object.keys(LOGO_REGISTRY);
const _logoUrlCache = new Map();

// Returns the best matching logo URL for a given display name.
function getLogoUrl(name) {
  if (!name) return null;
  const n = String(name).toLowerCase().trim();
  if (_logoUrlCache.has(n)) return _logoUrlCache.get(n);
  if (LOGO_REGISTRY[n]) {
    _logoUrlCache.set(n, LOGO_REGISTRY[n]);
    return LOGO_REGISTRY[n];
  }
  const firstWord = n.split(" ")[0];
  for (const key of _logoRegistryKeys) {
    if (n.includes(key) || (firstWord && key.includes(firstWord))) {
      _logoUrlCache.set(n, LOGO_REGISTRY[key]);
      return LOGO_REGISTRY[key];
    }
  }
  _logoUrlCache.set(n, null);
  return null;
}

/* =====================================================================
   COMPANY AVATAR — official logo with graceful initials fallback
===================================================================== */
const _avatarSourcesCache = new Map();
const _avatarMetaCache = new Map();

function getAvatarMeta(safeName) {
  if (_avatarMetaCache.has(safeName)) return _avatarMetaCache.get(safeName);
  const words = safeName.replace(/Ltd\.|Limited|Pvt\.|Private|Co\./gi, "").trim().split(/\s+/);
  const initials = words.slice(0, 2).map((w) => w[0] || "").join("").toUpperCase();
  const colors = ["#1c9bda", "#8b5cf6", "#f59e0b", "#10b981", "#ef4444", "#3b82f6", "#ec4899"];
  const colorIdx = safeName.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0) % colors.length;
  const meta = { initials, bg: colors[colorIdx] };
  _avatarMetaCache.set(safeName, meta);
  return meta;
}

function getAvatarSources(safeName, logoUrl, website) {
  const cacheKey = `${safeName || ""}|${logoUrl || ""}|${website || ""}`;
  if (_avatarSourcesCache.has(cacheKey)) return _avatarSourcesCache.get(cacheKey);

  const list = [];
  if (logoUrl && !logoUrl.includes("dummy-logo")) {
    list.push(logoUrl);
  }
  if (safeName) {
    const primaryUrl = getLogoUrl(safeName);
    if (primaryUrl) {
      list.push(primaryUrl);
      const domain = primaryUrl.replace("https://logo.clearbit.com/", "");
      list.push(`https://www.google.com/s2/favicons?sz=128&domain=${domain}`);
    }
  }
  if (website) {
    let domain = "";
    if (website.includes("://")) {
      const match = website.match(/:\/\/([^/:]+)/);
      if (match) domain = match[1].replace(/^www\./, "");
    } else {
      domain = website.split("/")[0].replace(/^www\./, "");
    }
    if (domain) {
      list.push(`https://logo.clearbit.com/${domain}`);
      list.push(`https://www.google.com/s2/favicons?sz=128&domain=${domain}`);
      list.push(`https://icons.duckduckgo.com/ip2/${domain}.ico`);
    }
  }

  _avatarSourcesCache.set(cacheKey, list);
  return list;
}

const CompanyAvatar = React.memo(function CompanyAvatar({ name = "", logoUrl = null, size = 40, website: websiteProp = null }) {
  const [srcIndex, setSrcIndex] = useState(0);
  const prevPropRef = useRef(name + (logoUrl || ""));

  if (prevPropRef.current !== name + (logoUrl || "")) {
    prevPropRef.current = name + (logoUrl || "");
    if (srcIndex !== 0) setSrcIndex(0);
  }

  const safeName = String(name || "").trim();
  const { initials, bg } = getAvatarMeta(safeName);
  const sources = getAvatarSources(safeName, logoUrl, websiteProp);
  const currentSrc = sources[srcIndex];

  if (currentSrc) {
    return (
      <div
        className="rounded-xl shrink-0 overflow-hidden bg-white dark:bg-white/5 border border-slate-100 dark:border-white/8 flex items-center justify-center"
        style={{ width: size, height: size }}
      >
        <img
          src={currentSrc}
          alt={`${safeName} logo`}
          width={Math.round(size * 0.78)}
          height={Math.round(size * 0.78)}
          loading="lazy"
          decoding="async"
          onError={() => setSrcIndex((i) => i + 1)}
          style={{ width: size * 0.78, height: size * 0.78, objectFit: "contain" }}
          className="select-none"
        />
      </div>
    );
  }

  // All sources exhausted (or none mapped) → show initials
  return (
    <div
      className="rounded-xl flex items-center justify-center shrink-0 font-bold text-white select-none"
      style={{ width: size, height: size, background: bg, fontSize: size * 0.35 }}
    >
      {initials}
    </div>
  );
});

/* =====================================================================
   IPO CARD
===================================================================== */
// ── IPO card helpers ────────────────────────────────────────────────────
const CARD_TONE = {
  Open:     { rgb: "var(--cc-up)",    chip: "bg-up/10 text-up ring-up/25",         label: "Open now" },
  Upcoming: { rgb: "var(--cc-brand)", chip: "bg-brand/10 text-brand ring-brand/25", label: "Upcoming" },
  Closed:   { rgb: "var(--cc-warn)",  chip: "bg-warn/10 text-warn ring-warn/25",    label: "Closed" },
  Listed:   { rgb: "var(--cc-muted)", chip: "bg-panel-2 text-muted ring-line",      label: "Listed" },
};

const istDay = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400e3);


function IpoTimeline({ ipo }) {
  const today = istDay();
  const steps = [
    ["Opens", ipo.open, CalendarCheck],
    ["Closes", ipo.close, Lock],
    ["Allotment", ipo.allotment, Award],
    ["Listing", ipo.listing, Rocket],
  ];
  const done = steps.filter(([, d]) => d && d <= today).length; // stages reached
  const pct = done === 0 ? 0 : Math.min(100, ((done - 1) / (steps.length - 1)) * 100);
  const last = steps.length - 1;
  const R = 14; // half of the 28px icon node
  return (
    <div className="relative h-[64px]">
      <div className="absolute h-[2px] rounded-full bg-line" style={{ left: R, right: R, top: R - 1 }} />
      <div className="absolute h-[2px] rounded-full bg-gradient-to-r from-brand to-up transition-all duration-500" style={{ left: R, top: R - 1, width: `calc((100% - ${2 * R}px) * ${pct / 100})` }} />
      {steps.map(([label, date, Icon], i) => {
        const reached = i < done;
        const current = i === done - 1;
        const align = i === 0 ? "items-start text-left" : i === last ? "items-end text-right" : "items-center text-center";
        const shift = i === 0 ? "0%" : i === last ? "-100%" : "-50%";
        return (
          <div
            key={label}
            className={`absolute top-0 flex flex-col ${align}`}
            style={{ left: `calc(${R}px + (100% - ${2 * R}px) * ${i / last})`, transform: `translateX(calc(${shift} + ${i === 0 ? -R : i === last ? R : 0}px))` }}
          >
            <span
              className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                reached ? "bg-brand text-white shadow-[0_2px_8px_rgb(var(--cc-brand)/0.35)]" : "bg-panel text-subtle ring-1 ring-line"
              } ${current ? "ring-4 ring-brand/20" : ""}`}
            >
              <Icon size={13} strokeWidth={2.2} />
            </span>
            <p className={`text-[10px] mt-1.5 leading-none whitespace-nowrap ${reached ? "text-muted" : "text-subtle"}`}>{label}</p>
            <p className={`text-[11px] font-medium mt-1 whitespace-nowrap ${reached ? "text-ink" : "text-muted"}`}>{date ? formatDate(date).replace(/\s\d{4}$/, "") : "TBA"}</p>
          </div>
        );
      })}
    </div>
  );
}

const IPOCard = React.memo(function IPOCard({ ipo, onOpen, watchlist, dark }) {
  const { locked: scoreLocked } = usePremium();
  const watched = watchlist.ids.includes(ipo.id);
  const isListed = ipo.status === "Listed";
  const tone = CARD_TONE[ipo.status] || CARD_TONE.Listed;
  const today = istDay();

  const demand = subscriptionDemand(ipo);
  const sign = (v) => (v > 0 ? "+" : v < 0 ? "−" : "");
  const fx = (v) => (v == null ? "—" : `${v >= 100 ? Math.round(v) : v.toFixed(2)}×`);

  const listGain = isListed && ipo.listedAt ? listingGainPct(ipo) : null;
  const listPnl = isListed && ipo.listedAt ? listingProfitLossPerLot(ipo) : null;
  const curRet = isListed ? currentReturnPct(ipo) : null;

  const minInvest = ipo.lot && ipo.priceMax ? ipo.lot * ipo.priceMax : null;
  const subX = Number(ipo.sub?.overall ?? ipo.sub?.total);
  const hasSub = Number.isFinite(subX) && subX > 0;
  const subPct = hasSub ? Math.min(100, (Math.log10(1 + subX) / Math.log10(101)) * 100) : 0;

  const { score } = calculateCalmCapitalScore(ipo);
  const finalReady = isFinalScoreReady(ipo);
  const sTone = scoreTone(score, finalReady);

  // One line of live context under the headline number
  let context = null;
  if (ipo.status === "Upcoming" && ipo.open) {
    const d = daysBetween(today, ipo.open);
    context = <span className="text-muted">{d <= 0 ? "Opens today" : d === 1 ? "Opens tomorrow" : `Opens in ${d} days`}</span>;
  } else if (ipo.status === "Open" && ipo.close) {
    const d = daysBetween(today, ipo.close);
    context = <span className="text-muted">{d <= 0 ? "Last day to apply" : d === 1 ? "Closes tomorrow" : `Closes in ${d} days`}</span>;
  } else if (ipo.status === "Closed" && ipo.listing) {
    const d = daysBetween(today, ipo.listing);
    context = <span className="text-muted">{d <= 0 ? "Lists today" : d === 1 ? "Lists tomorrow" : `Lists in ${d} days`}</span>;
  }

  return (
    <div
      className="group relative h-full flex flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-card transition-[transform,box-shadow,border-color] duration-300 ease-out hover:-translate-y-0.5 hover:shadow-pop hover:border-brand/30"
      style={{ contentVisibility: "auto", containIntrinsicSize: "1px 340px" }}
    >
      {/* Ambient status glow + hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-20 w-64 h-64 rounded-full opacity-70 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: `radial-gradient(closest-side, rgb(${tone.rgb} / ${dark ? 0.16 : 0.10}), transparent)` }}
      />
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, rgb(${tone.rgb} / 0.55), transparent)` }} />

      {/* Whole-card link (bookmark sits above it) */}
      <a
        href={ipoPath(ipo.id)}
        aria-label={`View ${ipo.company} IPO details`}
        className="absolute inset-0 z-0 rounded-2xl"
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          onOpen(ipo);
        }}
      />

      <div className="relative z-[1] pointer-events-none flex flex-col h-full p-5 gap-4">
        {/* Header */}
        <div className="flex items-start gap-3">
          <div className="rounded-xl ring-1 ring-line bg-panel shadow-card p-0.5 shrink-0">
            <CompanyAvatar name={ipo.company} logoUrl={ipo.logoUrl} size={42} website={ipo.website} />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-[16px] font-semibold text-ink leading-snug truncate group-hover:text-brand transition-colors" title={ipo.company}>
              {ipo.company}
            </h3>
            <div className="flex items-center gap-1.5 mt-1.5 min-w-0">
              <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full ring-1 whitespace-nowrap shrink-0 ${tone.chip}`}>
                <span className="relative flex w-1.5 h-1.5">
                  {ipo.status === "Open" && <span className="absolute inline-flex h-full w-full rounded-full bg-current opacity-60 animate-ping" />}
                  <span className="relative inline-flex w-1.5 h-1.5 rounded-full bg-current" />
                </span>
                {tone.label}
              </span>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full ring-1 ring-line text-muted whitespace-nowrap shrink-0">{ipo.type === "SME" ? "SME" : "Mainboard"}</span>
              {ipo.sector && ipo.sector !== "General" && <span className="text-xs text-subtle truncate">{ipo.sector}</span>}
            </div>
          </div>
          <button
            type="button"
            aria-label={watched ? "Remove from watchlist" : "Add to watchlist"}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); watchlist.toggle(ipo.id); }}
            className="pointer-events-auto relative z-[2] -mr-1.5 -mt-1 w-8 h-8 flex items-center justify-center rounded-lg text-subtle hover:text-ink hover:bg-panel-2 transition-colors cursor-pointer"
          >
            {watched ? <BookmarkCheck size={17} className="text-brand" /> : <Bookmark size={17} />}
          </button>
        </div>

        {/* Headline: listing result (listed) or exchange subscription demand */}
        <div className="rounded-xl bg-gradient-to-br from-panel-2 to-panel ring-1 ring-line px-4 py-3">
          {isListed && ipo.listedAt ? (
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] text-muted flex items-center gap-2"><span className="w-6 h-6 rounded-lg bg-brand/10 text-brand flex items-center justify-center shrink-0"><Rocket size={13} strokeWidth={2.2} /></span>Listing gain · listed at ₹{formatDecimal(ipo.listedAt)}</p>
                <p className={`font-display text-2xl font-semibold tabular-nums mt-0.5 ${listGain > 0 ? "text-up" : listGain < 0 ? "text-down" : "text-ink"}`}>
                  {sign(listGain)}{Math.abs(listGain ?? 0).toFixed(2)}%
                </p>
              </div>
              <div className="text-right shrink-0">
                {listPnl != null && ipo.lot > 0 && (
                  <p className={`text-xs font-medium tabular-nums ${listPnl >= 0 ? "text-up" : "text-down"}`}>{sign(listPnl)}{rupee(Math.abs(listPnl))} / lot</p>
                )}
                {curRet != null && (
                  <p className="text-[11px] text-muted mt-0.5">Now {sign(curRet)}{Math.abs(curRet).toFixed(1)}%</p>
                )}
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] text-muted flex items-center gap-2"><span className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 bg-brand/10 text-brand"><Users size={13} strokeWidth={2.2} /></span>Investor demand</p>
                  {hasSub ? (
                    <p className="mt-0.5 flex items-baseline gap-2 tabular-nums">
                      <span className="font-display text-2xl font-semibold text-ink">{fx(subX)}</span>
                      <span className="text-xs text-muted">subscribed</span>
                    </p>
                  ) : (
                    <p className="font-display text-lg font-semibold text-subtle mt-0.5">{ipo.status === "Upcoming" ? "Bidding not open yet" : "Awaiting figures"}</p>
                  )}
                </div>
                {hasSub && (
                  <span className={`shrink-0 text-[10px] font-semibold px-2 py-1 rounded-md ring-1 ${demand.passed ? "bg-up/10 text-up ring-up/25" : "bg-panel-2 text-muted ring-line"}`} title={`Demand test: NII ≥ ${DEMAND_NII_MIN}× and Retail ≥ ${DEMAND_RETAIL_MIN}×`}>
                    {demand.passed ? "Strong demand" : ipo.status === "Open" ? "Building" : "Below test"}
                  </span>
                )}
              </div>
              {hasSub && (
                <>
                  <div className="mt-2 h-1.5 rounded-full bg-line overflow-hidden">
                    <div className="h-full rounded-full bg-gradient-to-r from-brand to-up" style={{ width: `${Math.max(4, subPct)}%` }} />
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
                    {[["QIB", demand.qib], ["NII", demand.nii], ["Retail", demand.retail]].map(([k, v]) => (
                      <div key={k} className="rounded-md bg-panel ring-1 ring-line px-1.5 py-1">
                        <p className="text-[10px] text-subtle">{k}</p>
                        <p className="text-xs font-semibold text-ink tabular-nums">{fx(v)}</p>
                      </div>
                    ))}
                  </div>
                </>
              )}
              {ipo.marketDemand && (() => {
                const md = ipo.marketDemand;
                const up = md.value >= 0;
                const tone = md.value > 0 ? "text-up" : md.value < 0 ? "text-down" : "text-muted";
                return (
                  <div className="mt-3 pt-3 border-t border-line">
                    <div className="flex items-end justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[11px] text-muted flex items-center gap-2">
                          <span className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${up ? "bg-up/10 text-up" : "bg-down/10 text-down"}`}>{up ? <TrendingUp size={13} strokeWidth={2.2} /> : <TrendingDown size={13} strokeWidth={2.2} />}</span>
                          Market Demand <span className="text-subtle">· unofficial</span>
                        </p>
                        <p className="mt-0.5 flex items-baseline gap-2 tabular-nums">
                          <span className={`font-display text-xl font-semibold ${tone}`}>{mdSign(md.value)}₹{formatDecimal(Math.abs(md.value))}</span>
                          {md.pct != null && <span className={`text-xs font-semibold ${tone}`}>{mdSign(md.pct)}{Math.abs(md.pct).toFixed(2)}%</span>}
                        </p>
                      </div>
                      {md.estListing != null && (
                        <div className="text-right shrink-0">
                          <p className="text-[11px] text-subtle">Est. listing</p>
                          <p className="text-sm font-semibold text-ink tabular-nums">₹{formatDecimal(md.estListing)}</p>
                        </div>
                      )}
                    </div>
                    {md.value !== 0 && md.lotProfit != null && (
                      <div className={`mt-2.5 flex items-center justify-between gap-3 rounded-lg px-3 py-2 ring-1 ${up ? "bg-up/[0.07] ring-up/20" : "bg-down/[0.07] ring-down/20"}`}>
                        <span className="flex items-center gap-2 min-w-0">
                          <span className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${up ? "bg-up/15 text-up" : "bg-down/15 text-down"}`}><CircleDollarSign size={13} strokeWidth={2.2} /></span>
                          <span className="text-xs font-medium text-ink whitespace-nowrap">{up ? "Est. profit" : "Est. loss"} / lot</span>
                          <span className="text-[11px] text-subtle truncate">{md.lot.toLocaleString("en-IN")} shares</span>
                        </span>
                        <span className={`font-display text-base font-semibold tabular-nums whitespace-nowrap ${up ? "text-up" : "text-down"}`}>{mdSign(md.lotProfit)}{rupee(Math.abs(md.lotProfit))}</span>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* Live context: subscription meter (listed) or countdown */}
          {((hasSub && isListed) || context) && (
            <div className="mt-3 pt-3 border-t border-line">
              {hasSub && isListed ? (
                <div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted flex items-center gap-1.5"><Users size={13} className="text-brand" />Subscribed{context ? <> · {context}</> : null}</span>
                    <span className="font-semibold text-ink tabular-nums">{subX.toFixed(2)}×</span>
                  </div>
                  <div className="mt-1.5 h-1.5 rounded-full bg-line overflow-hidden">
                    <div className="h-full rounded-full bg-gradient-to-r from-brand to-up" style={{ width: `${Math.max(4, subPct)}%` }} />
                  </div>
                </div>
              ) : (
                <p className="text-[11px] flex items-center gap-1.5"><Clock size={13} className="text-brand" />{context}</p>
              )}
            </div>
          )}
        </div>

        {/* Key numbers */}
        <div className="grid grid-cols-3 divide-x divide-line">
          <div className="pr-3 min-w-0">
            <p className="text-[11px] text-muted flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-1.5"><span className="w-6 h-6 rounded-lg bg-brand/10 text-brand flex items-center justify-center shrink-0"><Tag size={13} strokeWidth={2.2} /></span><span className="inline-flex items-center whitespace-nowrap">Price<VerifyMark ipo={ipo} field="priceMax" /></span></p>
            <p className="text-[13px] font-semibold text-ink tabular-nums mt-0.5 truncate">
              {isPending(ipo, "priceMax") ? <span className="text-xs italic font-normal text-subtle">Pending</span> : formatPriceBand(ipo.priceMin, ipo.priceMax)}
            </p>
          </div>
          <div className="px-3 min-w-0">
            <p className="text-[11px] text-muted flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-1.5"><span className="w-6 h-6 rounded-lg bg-violet-500/10 text-violet-500 flex items-center justify-center shrink-0"><Wallet size={13} strokeWidth={2.2} /></span><span className="inline-flex items-center whitespace-nowrap">Min. invest<VerifyMark ipo={ipo} field="lot" /></span></p>
            <p className="text-[13px] font-semibold text-ink tabular-nums mt-0.5 truncate">{minInvest ? rupee(minInvest) : "—"}</p>
            {ipo.lot ? <p className="text-[10px] text-subtle mt-0.5">{ipo.lot.toLocaleString("en-IN")} shares</p> : null}
          </div>
          <div className="pl-3 min-w-0">
            <p className="text-[11px] text-muted flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-1.5"><span className="w-6 h-6 rounded-lg bg-warn/10 text-warn flex items-center justify-center shrink-0"><Layers size={13} strokeWidth={2.2} /></span><span className="inline-flex items-center whitespace-nowrap">Issue size<VerifyMark ipo={ipo} field="issueSize" /></span></p>
            <p className="text-[13px] font-semibold text-ink tabular-nums mt-0.5 truncate">{ipo.issueSize ? cr(ipo.issueSize) : "—"}</p>
          </div>
        </div>

        {/* Timeline */}
        <div className="mt-auto pt-4 border-t border-line">
          <IpoTimeline ipo={ipo} />
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between -mb-1">
          <div className="flex items-center gap-2 min-w-0">
            {scoreLocked ? (
              <span className="w-[34px] h-[34px] rounded-full flex items-center justify-center shrink-0 bg-amber-500/10 text-amber-600 dark:text-amber-400 ring-1 ring-amber-500/30"><Lock size={14} strokeWidth={2.4} /></span>
            ) : <ScoreRing score={score} tone={sTone} size={34} />}
            <div className="min-w-0 leading-tight">
              <p className="text-[11px] font-medium text-ink">CalmCapital Score</p>
              {scoreLocked ? <p className="text-[10px] text-amber-600 dark:text-amber-400">Premium</p> : <p className={`text-[10px] ${sTone.text}`}>{sTone.label}</p>}
            </div>
          </div>
          <span className="flex items-center gap-1 text-xs font-medium text-brand">
            Details
            <ChevronRight size={14} className="transition-transform duration-300 group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </div>
  );
}, (prev, next) => {
  return prev.ipo === next.ipo &&
         prev.dark === next.dark &&
         prev.onOpen === next.onOpen &&
         prev.watchlist.ids.includes(prev.ipo.id) === next.watchlist.ids.includes(next.ipo.id);
});


/* =====================================================================
   LISTED IPO CARD — specialized card matching reference image
===================================================================== */
const ListedIPOCard = React.memo(function ListedIPOCard({ ipo, onOpen, watchlist }) {
  const watched = watchlist.ids.includes(ipo.id);
  const gain = listingGainPct(ipo);
  const pnl = listingProfitLossPerLot(ipo);
  const currentRet = currentReturnPct(ipo);
  const sign = gain > 0 ? "+" : gain < 0 ? "" : "";
  const perfLabel = gain > 0 ? "premium" : gain < 0 ? "discount" : "flat";

  // Three-state listing gain color
  let gainColor = "#64748b";
  if (gain > 0) gainColor = "#16a34a";
  else if (gain < 0) gainColor = "#e11d48";

  // Three-state current return since listing color
  let currentColor = "#64748b";
  if (currentRet > 0) currentColor = "#16a34a";
  else if (currentRet < 0) currentColor = "#e11d48";

  return (
    <Card3DTilt className="h-full" maxTilt={6} scale={1.015}>
      <div className="card-3d-luxury bg-panel border border-line rounded-2xl shadow-sm transition-all overflow-hidden relative h-full flex flex-col justify-between" style={{ contentVisibility: "auto", containIntrinsicSize: "1px 260px" }}>
        <a
          href={ipoPath(ipo.id)}
          aria-label={`View ${ipo.company} IPO details`}
          className="absolute inset-0 z-0"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onOpen(ipo);
          }}
        />
        <div className="p-5 relative z-[1] pointer-events-none">
          {/* Header: Avatar + Company + Type badge */}
        <div className="flex items-center gap-3 mb-1">
          <CompanyAvatar name={ipo.company} logoUrl={ipo.logoUrl} size={44} website={ipo.website} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-bold text-slate-850 dark:text-white text-[15px] leading-snug">{ipo.company}</h3>
              <span
                className="text-[11px] px-2 py-0.5 rounded-full font-bold text-white"
                style={{ background: ipo.type === "Mainboard" ? BRAND.blue : "#8b5cf6" }}
              >
                {ipo.type}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{ipo.sector}</p>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              watchlist.toggle(ipo.id);
            }}
            className="pointer-events-auto relative z-[2] text-slate-400 hover:text-amber-500 transition-colors shrink-0"
          >
            {watched ? <BookmarkCheck size={16} style={{ color: BRAND.blue }} /> : <Bookmark size={16} />}
          </button>
        </div>

        {/* Big listing gain headline */}
        <div className="mt-4 mb-4">
          {ipo.listedAt && gain != null ? (
            <>
              <p className="text-xl sm:text-2xl font-black tracking-tight leading-tight" style={{ color: gainColor }}>
                Listed @ ₹{formatDecimal(ipo.listedAt)} · {sign}{gain.toFixed(1)}% {perfLabel}
              </p>
              {pnl != null && ipo.lot > 0 && (
                <p className="text-sm font-bold font-mono mt-1.5" style={{ color: gainColor }}>
                  {pnl >= 0 ? `+${rupee(pnl)}` : rupee(pnl)} per lot · Issue ₹{ipo.priceMax}
                </p>
              )}
            </>
          ) : (
            <p className="text-2xl font-extrabold tracking-tight text-slate-500 dark:text-slate-400">
              Listed — awaiting listing price
            </p>
          )}
        </div>

        {/* Row 1: Listing Price | Listing Gain % | Current Gain Since Listing */}
        <div className="grid grid-cols-3 gap-3 text-xs mb-4">
          <div>
            <p className="text-slate-500 dark:text-slate-400 mb-1">Listing Price:</p>
            <p className="font-mono font-bold text-slate-800 dark:text-slate-100 text-sm">
              {ipo.listedAt ? `₹${formatDecimal(ipo.listedAt)}` : "—"}
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400 mb-1">Listing Gain %</p>
            <p
              className="font-mono font-bold text-sm flex items-center gap-0.5"
              style={{ color: gainColor }}
            >
              {gain != null && gain > 0 && <ArrowUpRight size={13} />}
              {gain != null && gain < 0 && <ArrowDownRight size={13} />}
              {gain != null ? `${gain.toFixed(1)}%` : "—"}
            </p>
          </div>
          {(() => {
            const tData = _realtimePrices[ipo.id];
            const isFreshTick = tData && (Date.now() - tData.tickTime < 1200);
            const animClass = isFreshTick ? (tData.lastTick === "up" ? "animate-tick-up" : "animate-tick-down") : "";
            return (
              <div className={`p-1 rounded-xl transition-all ${animClass}`}>
                <p className="text-slate-500 dark:text-slate-400 mb-1">Current Return</p>
                <p
                  className="font-mono font-bold text-sm flex items-center gap-0.5"
                  style={{ color: currentColor }}
                >
                  {currentRet != null && currentRet > 0 && <ArrowUpRight size={13} />}
                  {currentRet != null && currentRet < 0 && <ArrowDownRight size={13} />}
                  {currentRet != null ? `${currentRet.toFixed(1)}%` : "—"}
                </p>
              </div>
            );
          })()}
        </div>

        {/* Divider */}
        <div className="border-t border-line mb-4" />

        {/* Row 2: Price | Lot | Issue size */}
        <div className="grid grid-cols-3 gap-3 text-xs mb-4">
          <div>
            <p className="text-slate-500 dark:text-slate-400 mb-0.5 flex items-center">Price<VerifyMark ipo={ipo} field="priceMax" /></p>
            <p className="font-mono font-bold text-slate-800 dark:text-slate-100">
              {isPending(ipo, "priceMax") ? <span className="text-[11px] italic font-medium text-slate-400">Pending</span> : formatPriceBand(ipo.priceMin, ipo.priceMax)}
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400 mb-0.5 flex items-center">Lot<VerifyMark ipo={ipo} field="lot" /></p>
            <p className="font-mono font-bold text-slate-800 dark:text-slate-100">{isPending(ipo, "lot") ? <span className="text-[11px] italic font-medium text-slate-400">Pending</span> : (ipo.lot || "—")}</p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400 mb-0.5 flex items-center">Issue size<VerifyMark ipo={ipo} field="issueSize" /></p>
            <p className="font-mono font-bold text-slate-800 dark:text-slate-100">
              {isPending(ipo, "issueSize") ? <span className="text-[11px] italic font-medium text-slate-400">Pending</span> : (ipo.issueSize ? `₹${Number(ipo.issueSize).toLocaleString("en-IN")} Cr` : "—")}
            </p>
          </div>
        </div>

        {/* Details link */}
        <div className="flex justify-end pt-2">
          <span className="flex items-center gap-1 text-xs font-semibold" style={{ color: BRAND.blue }}>
            Details <ChevronRight size={13} />
          </span>
        </div>
      </div>
    </div>
  </Card3DTilt>
  );
}, (prev, next) => {
  return prev.ipo === next.ipo &&
         prev.onOpen === next.onOpen &&
         prev.watchlist.ids.includes(prev.ipo.id) === next.watchlist.ids.includes(next.ipo.id);
});

/* =====================================================================
   IPO DETAIL MODAL (Quick Summary Preview Summary)
===================================================================== */
const IPODetail = React.memo(function IPODetail({ ipo, onClose, watchlist, dark, onOpen, onNavigateTab }) {
  if (!ipo) return null;

  const watched = watchlist.ids.includes(ipo.id);
  const status = getComputedStatus(ipo);
  const isOpen = status === "Open";
  const isUpcoming = status === "Upcoming";
  const isClosed = status === "Closed";
  const isListed = status === "Listed";

  const minInvestment = ipo.lot ? (price(ipo) * ipo.lot) : null;
  const cutoffPrice = ipo.priceMax || price(ipo);

  // Short company summary — truncate at word boundary, never mid-word
  const summaryText = (() => {
    const raw = ipo.about || "";
    if (!raw) return "No description available.";
    const LIMIT = 160;
    if (raw.length <= LIMIT) return raw;
    // Find last space before the limit to avoid cutting mid-word
    const cut = raw.lastIndexOf(" ", LIMIT);
    const end = cut > 80 ? cut : LIMIT;
    return raw.slice(0, end).trimEnd() + "…";
  })();

  return (
    <div
      className="fixed inset-0 z-40 bg-black/60 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl transition-colors border my-auto flex flex-col"
        style={{
          background: dark ? "rgb(var(--cc-panel-2))" : "#ffffff",
          borderColor: dark ? "rgba(52,74,97,0.9)" : "rgba(0,0,0,0.08)",
          color: dark ? "#ffffff" : "#1e293b"
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div
          className="sticky top-0 z-20 flex items-center justify-between px-6 pt-4 pb-3 backdrop-blur-md border-b shrink-0"
          style={{
            background: dark ? "rgba(23,36,55,0.92)" : "rgba(255,255,255,0.92)",
            borderColor: dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)"
          }}
        >
          <div className="flex items-center gap-2">
            <button
              onClick={() => watchlist.toggle(ipo.id)}
              className="w-9 h-9 rounded-xl flex items-center justify-center border transition-colors cursor-pointer"
              style={{
                background: dark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.03)",
                borderColor: dark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)",
                color: watched ? BRAND.blue : (dark ? "#8EA1B7" : "#475569")
              }}
            >
              {watched ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
            </button>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-xl flex items-center justify-center border transition-colors text-slate-400 dark:hover:text-white hover:text-slate-800 cursor-pointer"
              style={{
                background: dark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.03)",
                borderColor: dark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)"
              }}
            >
              <X size={16} />
            </button>
          </div>
          <span className="text-[11px] font-bold px-3 py-1 rounded-full" style={{ background: "rgba(28,155,218,0.12)", color: BRAND.blue }}>
            IPO Summary Preview
          </span>
        </div>

        {/* Company Info */}
        <div className="px-6 py-4 flex items-start gap-4">
          <CompanyAvatar name={ipo.company} logoUrl={ipo.logoUrl} size={48} website={ipo.website} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-extrabold tracking-tight text-slate-850 dark:text-white leading-tight">
                {ipo.company}
              </h2>
              <span
                className="text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0"
                style={
                  ipo.type === "Mainboard"
                    ? { background: "rgba(245,158,11,0.15)", color: "#f59e0b", borderColor: "rgba(245,158,11,0.25)" }
                    : { background: "rgba(139,92,246,0.15)", color: "#a78bfa", borderColor: "rgba(139,92,246,0.25)" }
                }
              >
                {ipo.type === "Mainboard" ? "Mainboard" : "SME"}
              </span>
              <span
                className="text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0"
                style={
                  isOpen
                    ? { background: "rgba(16,185,129,0.15)", color: "#10b981", borderColor: "rgba(16,185,129,0.25)" }
                    : isUpcoming
                    ? { background: "rgba(240,162,2,0.12)", color: "#d97706", borderColor: "rgba(240,162,2,0.25)" }
                    : isClosed
                    ? { background: "rgba(148,163,184,0.12)", color: "#64748b", borderColor: "rgba(148,163,184,0.25)" }
                    : { background: "rgba(28,155,218,0.12)", color: BRAND.blue, borderColor: "rgba(28,155,218,0.25)" }
                }
              >
                {status}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-semibold">
              {ipo.sector}
            </p>
          </div>
        </div>

        {/* CalmCapital Score Section */}
        <CalmCapitalScoreCard ipo={ipo} dark={dark} />

        {/* Basic Info Grid: Min. Investment and Cut-off Price */}
        <div className="grid grid-cols-2 gap-3 px-6 py-2 text-xs">
          <div className="border border-line rounded-xl p-3 bg-slate-50/50 dark:bg-white/[0.01]">
            <span className="text-slate-400 dark:text-slate-500 block font-medium">Min. Investment</span>
            <span className="font-mono font-black text-slate-850 dark:text-white mt-0.5 block">
              {minInvestment ? rupee(minInvestment) : "—"}
            </span>
          </div>
          <div className="border border-line rounded-xl p-3 bg-slate-50/50 dark:bg-white/[0.01]">
            <span className="text-slate-400 dark:text-slate-500 block font-medium">Cut-off Price</span>
            <span className="font-mono font-black text-slate-850 dark:text-white mt-0.5 block">
              {cutoffPrice ? `₹${cutoffPrice}` : "—"}
            </span>
          </div>
        </div>

        {/* About Company summary */}
        <div className="px-6 py-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          <p>{summaryText}</p>
        </div>

        {/* View Full Details CTA Button */}
        <div className="px-6 pt-3 pb-6 flex flex-col gap-2">
          <button
            onClick={() => onOpen(ipo, "full")}
            className="w-full py-3 bg-brand hover:bg-brand/90 text-white font-bold rounded-2xl flex items-center justify-center gap-2 shadow-md hover:scale-[1.01] active:scale-[0.98] transition-all cursor-pointer border-0 text-sm"
          >
            View Full IPO Details →
          </button>
        </div>
      </div>
    </div>
  );
});

/* =====================================================================
   ALLOCATION DONUT CHART COMPONENT
   Reusable donut chart for SEBI share allocation reservations.
   Accepts quotaReservations: [{short, desc, pct, value, color}]
===================================================================== */
const AllocationDonut = React.lazy(() => import("./components/charts/AllocationDonut.jsx"));

/* =====================================================================
   IPO FULL-PAGE RESEARCH VIEW
===================================================================== */
const IPODetailFullPage = React.memo(function IPODetailFullPage({ ipo, onClose, watchlist, dark, onOpen, onNavigateTab }) {
  const { locked: scoreLocked } = usePremium();
  if (!ipo) return null;

  const [expandedAbout, setExpandedAbout] = useState(false);
  const [showAllFinancials, setShowAllFinancials] = useState(false);
  const [selectedFinMetric, setSelectedFinMetric] = useState("revenue");
  const [activeFaqIndex, setActiveFaqIndex] = useState(null);

  const watched = watchlist.ids.includes(ipo.id);
  const status = getComputedStatus(ipo);
  const isOpen = status === "Open";
  const isUpcoming = status === "Upcoming";
  const isClosed = status === "Closed";
  const isListed = status === "Listed";
  const today = new Date();
  const biddingDay = getIpoBiddingDay(ipo, today);

  const minInvestment = ipo.lot ? (price(ipo) * ipo.lot) : null;
  const cutoffPrice = ipo.priceMax || price(ipo);

  // Derive timeline milestones
  const milestones = [
    { label: "IPO Opens", date: ipo.open },
    { label: "Last Day", date: ipo.close },
    { label: "Allotment", date: ipo.allotment },
    { label: "Refund", date: ipo.refund || (ipo.allotment ? addDays(ipo.allotment, 1) : null) },
    { label: "Listing", date: ipo.listing },
    { label: "Demat Credit", date: ipo.demat && ipo.listing && ipo.demat > ipo.listing ? ipo.demat : (ipo.listing ? addDays(ipo.listing, 1) : (ipo.allotment ? addDays(ipo.allotment, 2) : ipo.demat)) },
  ].filter(m => m.date);

  const isPast = (dateStr) => {
    if (!dateStr) return false;
    return new Date(dateStr + "T00:00:00+05:30") <= today;
  };

  // Quota reservations targets — dynamic from ipo.allocation if defined, or SEBI defaults by type
  const quotaReservations = useMemo(() => {
    const COLOR_MAP = {
      qib: "#1c9bda",
      nii: "#8b9fcf",
      hni: "#8b9fcf",
      retail: "#aed768",
      employee: "#f59e0b",
      shareholder: "#a78bfa",
      other: "#64748b"
    };

    if (ipo.allocation) {
      if (Array.isArray(ipo.allocation) && ipo.allocation.length > 0) {
        return ipo.allocation.map(a => ({
          label: a.label || a.short,
          short: a.short || a.label,
          desc: a.desc || a.label,
          pct: `${a.value}%`,
          value: Number(a.value),
          color: a.color || COLOR_MAP[String(a.short || a.label).toLowerCase()] || "#1c9bda"
        }));
      }
      if (typeof ipo.allocation === "object") {
        const entries = Object.entries(ipo.allocation)
          .filter(([, val]) => Number(val) >= 1)  // drop tiny preferential slices (< 1%)
          .sort(([, a], [, b]) => Number(b) - Number(a)); // largest first
        return entries.map(([key, val]) => {
          const k = key.toLowerCase();
          let short = key.toUpperCase();
          let desc = key;
          if (k === "qib") desc = "Qualified Institutional Buyers";
          else if (k === "nii" || k === "hni") desc = "Non-Institutional Investors";
          else if (k === "retail") desc = "Retail Individual Investors";
          else if (k === "employee") desc = "Eligible Employees";
          else if (k === "shareholder") desc = "Eligible Shareholders";
          return {
            label: desc,
            short,
            desc,
            pct: `${val}%`,
            value: Number(val),
            color: COLOR_MAP[k] || "#64748b"
          };
        });
      }
    }

    return ipo.type === "SME"
      ? [
          { label: "Retail Individual",  short: "Retail", desc: "Retail Individual Investors",   pct: "50%", value: 50, color: "#aed768" },
          { label: "Other / NII",         short: "NII",    desc: "Non-Institutional Investors",   pct: "50%", value: 50, color: "#8b9fcf" }
        ]
      : [
          { label: "Qualified Institutional (QIB)", short: "QIB",    desc: "Qualified Institutional Buyers",  pct: "50%", value: 50, color: "#1c9bda" },
          { label: "Non-Institutional (NII)",        short: "NII",    desc: "Non-Institutional Investors",     pct: "15%", value: 15, color: "#8b9fcf" },
          { label: "Retail Individual",              short: "Retail", desc: "Retail Individual Investors",     pct: "35%", value: 35, color: "#aed768" }
        ];
  }, [ipo]);

  // Derive similar IPOs
  const related = useMemo(() => {
    return similarIpos(ipo, getLiveIPOS(), 3).slice(0, 2);
  }, [ipo]);

  // Derive FAQs using actual data
  const faqs = buildIpoFaqs(ipo);

  // Financial summary numbers
  const hasFin = !!ipo.fin;
  const dataYear = ipo.finMeta?.fy || "Latest Restated";

  // Financial chart comparative mapping
  const chartData = useMemo(() => {
    if (!hasFin) return [];
    // Only map years that we have data for, other years remain empty/dash
    return [
      { name: dataYear, value: ipo.fin[selectedFinMetric] || 0 }
    ];
  }, [hasFin, dataYear, selectedFinMetric, ipo.fin]);

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      {/* ── Breadcrumb ── */}
      <div className="flex items-center justify-between">
        <button
          onClick={onClose}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink transition-colors cursor-pointer border-0 bg-transparent px-0"
        >
          <ArrowLeft size={15} /> IPOs
        </button>
        <button
          onClick={() => watchlist.toggle(ipo.id)}
          className={`h-9 px-3.5 rounded-lg border flex items-center gap-1.5 text-sm font-medium cursor-pointer transition-colors ${watched
            ? "border-brand/40 bg-brand/10 text-brand"
            : "border-line bg-panel text-muted hover:text-ink hover:border-subtle/50"
            }`}
        >
          {watched ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
          <span>{watched ? "Watchlisted" : "Watchlist"}</span>
        </button>
      </div>

      {/* ── Header ── */}
      <div className="flex items-start gap-4">
        <CompanyAvatar name={ipo.company} logoUrl={ipo.logoUrl} size={56} website={ipo.website} />
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] sm:text-[28px] font-semibold tracking-tight text-ink leading-tight">
            {ipo.company}
          </h1>
          <div className="flex items-center gap-2 flex-wrap mt-2">
            <span
              className={`text-xs font-medium px-2 py-0.5 rounded-md ${ipo.type === "Mainboard"
                ? "bg-brand/10 text-brand"
                : "bg-violet-500/10 text-violet-600 dark:text-violet-400"
                }`}
            >
              {ipo.type === "Mainboard" ? "Mainboard" : "SME"}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-md ${isOpen || (!isUpcoming && !isClosed)
                ? "bg-up/10 text-up"
                : isUpcoming
                  ? "bg-brand/10 text-brand"
                  : "bg-warn/10 text-warn"
                }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${isOpen ? "bg-up animate-pulse" : "bg-current opacity-70"}`} />
              {status}
            </span>
            <span className="text-sm text-muted">
              {ipo.sector}
              <span className="mx-1.5 text-subtle">·</span>
              {ipo.exchange || "BSE, NSE"}
            </span>
          </div>
        </div>
      </div>

      {/* ── Key numbers: one stat strip (Kite / Groww style) ── */}
      <div className="bg-panel border border-line rounded-2xl grid grid-cols-2 md:grid-cols-4 divide-line [&>*]:border-line md:divide-x">
        {[
          { label: "Price band", value: formatPriceBand(ipo.priceMin, ipo.priceMax) },
          { label: "Lot size", value: ipo.lot ? `${ipo.lot} shares` : "—" },
          { label: "Min. investment", value: minInvestment ? rupee(minInvestment) : "—" },
          { label: "Cut-off price", value: cutoffPrice ? `₹${cutoffPrice}` : "—" },
        ].map((s, i) => (
          <div
            key={s.label}
            className={`px-4 py-3.5 sm:px-5 sm:py-4 ${i < 2 ? "border-b md:border-b-0" : ""} ${i % 2 === 0 ? "border-r md:border-r-0" : ""}`}
          >
            <span className="block text-xs text-muted">{s.label}</span>
            <span className="block mt-1 font-mono text-lg sm:text-xl font-semibold text-ink whitespace-nowrap">{s.value}</span>
          </div>
        ))}
      </div>

      {/* ── 3. Demand & Overview Row ── */}
      <div className="grid md:grid-cols-12 gap-6">
        {/* Investor demand card (exchange subscription figures) */}
        <div className="md:col-span-6 bg-panel border border-line rounded-2xl p-5 sm:p-6 space-y-4">
          <h3 className="text-sm font-semibold text-ink flex items-center justify-between gap-2 pb-3 border-b border-line">
            <span className="flex items-center gap-2"><Users size={16} className="text-brand" /> Investor demand</span>
            <span className="text-[11px] font-normal text-subtle">Exchange subscription</span>
          </h3>

          {(() => {
            const d = subscriptionDemand(ipo);
            const fx = (v) => (v == null ? "—" : `${v >= 100 ? Math.round(v) : v.toFixed(2)}×`);
            const bar = (v) => (v == null ? 0 : Math.max(3, Math.min(100, (Math.log10(1 + v) / Math.log10(201)) * 100)));
            if (!d.has) {
              return (
                <div className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">
                  {getComputedStatus(ipo) === "Upcoming"
                    ? `Live subscription appears here once bidding opens${ipo.open ? ` on ${formatDate(ipo.open)}` : ""}.`
                    : "Subscription figures aren't available for this IPO yet."}
                </div>
              );
            }
            const rows = [
              ["QIB (institutions)", d.qib, "bg-violet-500"],
              ["NII (HNIs)", d.nii, "bg-brand"],
              ["Retail", d.retail, "bg-up"],
            ];
            const live = getComputedStatus(ipo) === "Open";
            return (
              <div className="space-y-4">
                <div className="flex items-end justify-between gap-3 flex-wrap">
                  <div>
                    <span className="block text-xs text-muted">Total subscribed{live ? " so far" : ""}</span>
                    <span className="block font-mono text-[28px] leading-none font-semibold text-ink mt-1">{fx(d.total)}</span>
                  </div>
                  {!scoreLocked && <span
                    className={`text-xs font-semibold px-2.5 py-1 rounded-md ring-1 ${d.passed ? "bg-up/10 text-up ring-up/25" : "bg-panel-2 text-muted ring-line"}`}
                    title={`Score test: NII ≥ ${DEMAND_NII_MIN}× and Retail ≥ ${DEMAND_RETAIL_MIN}×`}
                  >
                    {d.passed ? "Passes demand test" : live ? "Demand still building" : "Below demand test"}
                  </span>}
                </div>

                <div className="space-y-2.5">
                  {rows.map(([label, v, color]) => (
                    <div key={label}>
                      <div className="flex justify-between text-xs">
                        <span className="text-muted">{label}</span>
                        <span className="font-mono font-semibold text-ink">{fx(v)}</span>
                      </div>
                      <div className="mt-1 w-full h-1.5 bg-panel-2 rounded-full overflow-hidden">
                        <div className={`h-full rounded-full transition-all duration-500 ${color}`} style={{ width: `${bar(v)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>

                <p className="text-[11px] text-subtle leading-relaxed">
                  Times each category's reserved shares were bid for, from exchange bid data.{live ? " Figures update during bidding and are final after the issue closes." : ""} The demand test (NII ≥ {DEMAND_NII_MIN}× and retail ≥ {DEMAND_RETAIL_MIN}×) is one third of the CalmCapital Score.
                </p>
              </div>
            );
          })()}
          {ipo.marketDemand && (
            <div className="pt-3 border-t border-line space-y-1">
              <MarketDemandLine md={ipo.marketDemand} />
              {(ipo.marketDemand.estListing != null || ipo.marketDemand.lotProfit != null) && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {ipo.marketDemand.estListing != null && (
                    <div className="rounded-lg bg-panel-2/60 ring-1 ring-line px-2.5 py-2">
                      <p className="text-[10px] text-subtle">Est. listing price</p>
                      <p className="text-sm font-semibold text-ink tabular-nums">₹{formatDecimal(ipo.marketDemand.estListing)}</p>
                    </div>
                  )}
                  {ipo.marketDemand.lotProfit != null && (
                    <div className="rounded-lg bg-panel-2/60 ring-1 ring-line px-2.5 py-2">
                      <p className="text-[10px] text-subtle">Est. profit / lot ({ipo.marketDemand.lot} shares)</p>
                      <p className={`text-sm font-semibold tabular-nums ${ipo.marketDemand.lotProfit > 0 ? "text-up" : ipo.marketDemand.lotProfit < 0 ? "text-down" : "text-ink"}`}>{ipo.marketDemand.lotProfit > 0 ? "+" : ""}{rupee(ipo.marketDemand.lotProfit)}</p>
                    </div>
                  )}
                </div>
              )}
              <p className="text-[10px] text-subtle leading-relaxed">Unofficial premium from public IPO trackers. Estimates = issue price + Market Demand; profit = Market Demand × lot size. Not an exchange price, not a guarantee, and not used in the Calm Capital Score.</p>
            </div>
          )}
        </div>

        {/* At a Glance Summary Card */}
        <div className="md:col-span-6 bg-panel border border-line rounded-3xl p-6 flex flex-col justify-between">
          <div className="space-y-4">
            <h3 className="text-sm font-semibold dark: border-b pb-2 text-ink" style={{ borderColor: dark ? "rgb(var(--cc-line))" : "#D9E4EC" }}>
              {displayIpoName(ipo)} IPO At a Glance
            </h3>

            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-350">
              {ipo.company} is a {ipo.type} IPO operating in the {ipo.sector} sector.
            </p>

            {/* Structured Table summary */}
            <div className="border border-line rounded-2xl overflow-hidden text-xs bg-slate-50/20 dark:bg-white/[0.005]">
              <table className="w-full text-left border-collapse">
                <tbody>
                  <tr className="border-b border-line">
                    <td className="p-2.5 font-medium text-slate-500">IPO Window:</td>
                    <td className="p-2.5 font-bold text-slate-850 dark:text-white">{formatDate(ipo.open)} – {formatDate(ipo.close)}</td>
                  </tr>
                  <tr className="border-b border-line">
                    <td className="p-2.5 font-medium text-slate-500">Price Band:</td>
                    <td className="p-2.5 font-mono font-bold text-slate-850 dark:text-white">{formatPriceBand(ipo.priceMin, ipo.priceMax)}</td>
                  </tr>
                  <tr className="border-b border-line">
                    <td className="p-2.5 font-medium text-slate-500">Lot Size:</td>
                    <td className="p-2.5 font-mono font-bold text-slate-850 dark:text-white">{ipo.lot ? `${ipo.lot} Shares` : "—"}</td>
                  </tr>
                  <tr className="border-b border-line">
                    <td className="p-2.5 font-medium text-slate-500">Minimum Investment:</td>
                    <td className="p-2.5 font-mono font-bold text-slate-850 dark:text-white">{minInvestment ? rupee(minInvestment) : "—"}</td>
                  </tr>
                  <tr className="border-b border-line">
                    <td className="p-2.5 font-medium text-slate-500">Subscription:</td>
                    <td className="p-2.5 font-mono font-bold text-slate-850 dark:text-white">
                      {subscriptionDemand(ipo).total != null ? `${subscriptionDemand(ipo).total.toFixed(2)}×` : "—"}
                    </td>
                  </tr>
                  <tr>
                    <td className="p-2.5 font-medium text-slate-500">Expected Listing:</td>
                    <td className="p-2.5 font-bold text-slate-850 dark:text-white">{formatDate(ipo.listing)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* ── 4. About & Timeline ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
        {/* About the Company — rich multi-section layout using all available data */}
        <div className="h-full bg-panel border border-line rounded-3xl p-6 space-y-5 flex flex-col justify-between">

          {/* Section: About the Company */}
          <div>
            <h3 className="text-[11px] font-semibold text-slate-455 dark:text-slate-500 mb-2 flex items-center gap-1.5">
              <Building2 size={11} /> About the Company
            </h3>
            <div className="text-[13px] leading-relaxed text-slate-655 dark:text-slate-350 space-y-2">
              {ipo.about ? (
                <>
                  <p>{expandedAbout ? ipo.about : (() => {
                    const raw = ipo.about;
                    if (raw.length <= 220) return raw;
                    const cut = raw.lastIndexOf(" ", 220);
                    return raw.slice(0, cut > 100 ? cut : 220).trimEnd() + "…";
                  })()}</p>
                  {ipo.about.length > 220 && (
                    <button
                      onClick={() => setExpandedAbout(!expandedAbout)}
                      className="text-[#1c9bda] hover:text-blue-600 font-bold flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 text-xs mt-1"
                    >
                      {expandedAbout ? "Read less ↑" : "Read more ↓"}
                    </button>
                  )}
                </>
              ) : (
                <p className="text-slate-400 dark:text-slate-500 italic text-xs">Detailed company information is currently unavailable in our verified data sources.</p>
              )}
            </div>
          </div>

          {/* Sector + Exchange tags */}
          <div className="flex flex-wrap gap-2">
            {ipo.sector && ipo.sector !== "General" && (
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full" style={{ background: "rgba(28,155,218,0.1)", color: "#1c9bda" }}>
                {ipo.sector}
              </span>
            )}
            {ipo.type && (
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full" style={{ background: ipo.type === "Mainboard" ? "rgba(245,158,11,0.12)" : "rgba(139,92,246,0.12)", color: ipo.type === "Mainboard" ? "#f59e0b" : "#a78bfa" }}>
                {ipo.type}
              </span>
            )}
            {ipo.exchange && (
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/[0.05] text-slate-500 dark:text-slate-400">
                {ipo.exchange}
              </span>
            )}
          </div>

          {/* Business Highlights from strengths array */}
          {ipo.strengths && ipo.strengths.length > 0 && (
            <div>
              <h4 className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 mb-2.5 flex items-center gap-1.5">
                <CheckCircle size={11} /> Business Highlights
              </h4>
              <ul className="space-y-1.5">
                {ipo.strengths.slice(0, 4).map((s, i) => (
                  <li key={i} className="flex items-start gap-2 text-[12px] text-slate-655 dark:text-slate-350 leading-snug">
                    <span className="mt-0.5 shrink-0 w-4 h-4 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center font-black text-[9px]">•</span>
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Key Risks */}
          {ipo.risks && ipo.risks.length > 0 && (
            <div>
              <h4 className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 mb-2.5 flex items-center gap-1.5">
                <AlertTriangle size={11} /> Key Risks
              </h4>
              <ul className="space-y-1.5">
                {ipo.risks.slice(0, 3).map((r, i) => (
                  <li key={i} className="flex items-start gap-2 text-[12px] text-slate-655 dark:text-slate-350 leading-snug">
                    <span className="mt-0.5 shrink-0 w-4 h-4 rounded-full bg-amber-500/10 text-amber-500 flex items-center justify-center font-black text-[9px]">•</span>
                    {r}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* IPO & Business Context */}
          {(ipo.freshIssue || ipo.ofs || ipo.issueSize) && (
            <div className="rounded-xl border border-line bg-slate-50/50 dark:bg-white/[0.01] p-3.5 space-y-2">
              <h4 className="text-[11px] font-semibold text-[#1c9bda] mb-1 flex items-center gap-1.5">
                <Sparkles size={11} /> IPO & Business Context
              </h4>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                {ipo.issueSize && (
                  <div>
                    <span className="text-slate-400 dark:text-slate-500 block font-semibold">Total Issue Size</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-white">{cr(ipo.issueSize)}</span>
                  </div>
                )}
                {ipo.freshIssue != null && ipo.freshIssue > 0 && (
                  <div>
                    <span className="text-slate-400 dark:text-slate-500 block font-semibold">Fresh Issue</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-white">{cr(ipo.freshIssue)}</span>
                  </div>
                )}
                {ipo.ofs != null && ipo.ofs > 0 && (
                  <div>
                    <span className="text-slate-400 dark:text-slate-500 block font-semibold">Offer for Sale</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-white">{cr(ipo.ofs)}</span>
                  </div>
                )}
                {ipo.finDoc && ipo.fin?.revenue != null && (
                  <div>
                    <span className="text-slate-400 dark:text-slate-500 block font-semibold">Revenue{ipo.finMeta?.period ? ` (${ipo.finMeta.period})` : ""}</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-white">{cr(ipo.fin.revenue)}</span>
                  </div>
                )}
              </div>
              {ipo.freshIssue != null && ipo.freshIssue > 0 && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-1 border-t border-line mt-2">
                  The fresh issue component ({cr(ipo.freshIssue)}) represents new capital raised directly by the company. Proceeds are typically used for capital expenditure, working capital, debt repayment, and general corporate purposes as stated in the prospectus.
                </p>
              )}
            </div>
          )}

        </div>

        {/* IPO Timeline Events */}
        <div className="bg-panel border border-line rounded-3xl p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between border-b pb-2.5" style={{ borderColor: dark ? "rgb(var(--cc-line))" : "#D9E4EC" }}>
            <h3 className="text-sm font-semibold dark: flex items-center gap-1.5 text-ink">
              <Calendar size={13} className="text-[#1c9bda]" />
              IPO Schedule &amp; Important Dates
            </h3>
            {status && (
              <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                isOpen ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20":
                isUpcoming ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20" :
                isClosed ? "bg-slate-500/10 text-slate-500 dark:text-slate-400 border border-slate-500/20" :
                "bg-[#1c9bda]/10 text-[#1c9bda] border border-[#1c9bda]/20"
              }`}>
                {status}
              </span>
            )}
          </div>

          {/* CSS-grid schedule: [28px dot] [1fr label] [120px date] */}
          <div className="relative">
            {/* Vertical track line inside the 28px icon column */}
            <div
              className="absolute pointer-events-none bg-slate-200 dark:bg-slate-700"
              style={{ left: 13, top: 22, bottom: 22, width: 2 }}
            />
            {(() => {
              const todayYmd = ymd(today);
              let activeStageIdx = -1;
              milestones.forEach((m, idx) => {
                if (m.date && m.date <= todayYmd) activeStageIdx = idx;
              });
              return milestones.map((m, idx) => {
                const isCompleted = m.date < todayYmd || (isListed && m.date <= todayYmd);
                const isActiveStage = idx === activeStageIdx && !isCompleted && !isListed;
                return (
                  <div
                    key={m.label}
                    className={`relative flex items-center gap-2 py-1 ${isActiveStage ? "rounded-xl bg-[#1c9bda]/5 dark:bg-[#1c9bda]/10 border border-[#1c9bda]/20 px-1" : ""}`}
                    style={{ display: "grid", gridTemplateColumns: "28px minmax(0,1fr) 120px", alignItems: "center", zIndex: 1, minHeight: 46 }}
                  >
                    {/* Col 1: dot (28px) */}
                    <div className="flex items-center justify-center">
                      <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        isCompleted ? "bg-emerald-500 border-emerald-500" :
                        isActiveStage ? "bg-[#1c9bda] border-[#1c9bda] ring-4 ring-[#1c9bda]/20" :
                        "bg-panel border-slate-300 dark:border-slate-600"
                      }`}>
                        {isCompleted && <CheckCircle size={9} className="text-white" />}
                        {isActiveStage && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </span>
                    </div>
                    {/* Col 2: label + badges (flex-1) */}
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`text-[13px] font-semibold truncate ${
                        isCompleted ? "text-slate-800 dark:text-white font-bold" :
                        isActiveStage ? "text-[#1c9bda] font-extrabold" :
                        "text-slate-600 dark:text-slate-400"
                      }`}>{m.label}</span>
                      {isActiveStage && (
                        <span className="shrink-0 text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#1c9bda] text-white">Active</span>
                      )}
                      {isCompleted && (
                        <span className="shrink-0 text-[9px] font-bold text-emerald-500 dark:text-emerald-400">✓ Done</span>
                      )}
                    </div>
                    {/* Col 3: date (120px, right-aligned, fixed) */}
                    <span className={`text-right whitespace-nowrap font-mono text-[13px] ${
                      isActiveStage ? "text-[#1c9bda] font-extrabold" :
                      isCompleted ? "text-slate-700 dark:text-slate-300 font-bold" :
                      "text-slate-600 dark:text-slate-400 font-semibold"
                    }`}>{formatDate(m.date)}</span>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      </div>

            {/* ── 5. Subscription Tracker ── */}
      <div className="bg-panel border border-line rounded-3xl p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold dark: flex items-center gap-2 text-ink">
            <LayoutGrid size={14} className="text-[#1c9bda]" />
            Category Subscription Status
          </h3>
          {isOpen && biddingDay && (
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#1c9bda]/10 text-[#1c9bda] border border-[#1c9bda]/20 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#1c9bda] animate-ping"></span>
              Bidding Day {biddingDay} Active
            </span>
          )}
        </div>

        {isUpcoming ? (
          <div className="rounded-2xl border border-dashed border-line p-6 text-center text-xs text-slate-400 dark:text-slate-500">
            Subscription data will appear when the IPO opens for public bidding.
          </div>
        ) : ipo.sub ? (
          <div className="space-y-4">
            <div className="border border-line rounded-2xl overflow-x-auto text-xs">
              <table className="w-full min-w-[480px] sm:min-w-0 text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-white/[0.02] border-b border-line text-slate-500 font-bold">
                    <th className="px-2.5 py-3 sm:p-3">Category</th>
                    <th className={`px-2.5 py-3 sm:p-3 text-right whitespace-nowrap transition-colors ${isOpen && biddingDay === 1 ? "bg-[#1c9bda]/10 text-[#1c9bda] font-extrabold" : ""}`}>
                      Day 1 {isOpen && biddingDay === 1 && "•"}
                    </th>
                    <th className={`px-2.5 py-3 sm:p-3 text-right whitespace-nowrap transition-colors ${isOpen && biddingDay === 2 ? "bg-[#1c9bda]/10 text-[#1c9bda] font-extrabold" : ""}`}>
                      Day 2 {isOpen && biddingDay === 2 && "•"}
                    </th>
                    <th className={`px-2.5 py-3 sm:p-3 text-right whitespace-nowrap transition-colors ${isOpen && biddingDay === 3 ? "bg-[#1c9bda]/10 text-[#1c9bda] font-extrabold" : ""}`}>
                      Day 3 {isOpen && biddingDay === 3 && "•"}
                    </th>
                    <th className="px-2.5 py-3 sm:p-3 text-right whitespace-nowrap text-slate-800 dark:text-white font-extrabold">Final / Live</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-150 dark:divide-white/5">
                  {[
                    { key: "qib", label: "Qualified Institutional (QIB)" },
                    { key: "hni", label: "Non-Institutional (NII / HNI)" },
                    { key: "retail", label: "Retail Individual Investors" },
                    { key: "employee", label: "Employee Quota" },
                    { key: "overall", label: "Overall (Total Shares Bid)" }
                  ]
                  .filter(({ key }) => key === "overall" || ipo.sub[key] != null || ipo.sub.hni != null || ipo.sub.nii != null || ipo.sub.snii != null)
                  .map(({ key, label }) => {
                    const finalVal = key === "hni" ? (ipo.sub.hni ?? ipo.sub.nii ?? ipo.sub.snii) : ipo.sub[key];
                    const isTotal = key === "overall";

                    let d1 = ipo.sub?.day1?.[key];
                    let d2 = ipo.sub?.day2?.[key];
                    let d3 = ipo.sub?.day3?.[key];

                    if (finalVal != null) {
                      const isClosedOrListed = !isOpen || getComputedStatus(ipo) === "Closed" || getComputedStatus(ipo) === "Listed";
                      
                      // Only real numbers: the live cumulative figure belongs to the current
                      // bidding day (or the last day once closed). Earlier days stay "—"
                      // unless the day-wise figure was actually recorded.
                      if (isOpen) {
                        if (biddingDay === 1) d1 = d1 ?? finalVal;
                        else if (biddingDay === 2) d2 = d2 ?? finalVal;
                        else if (biddingDay >= 3) d3 = d3 ?? finalVal;
                      } else if (isClosedOrListed) {
                        d3 = d3 ?? finalVal;
                      }
                    }

                    return (
                      <tr key={key} className={isTotal ? "font-bold bg-slate-50/60 dark:bg-white/[0.02]" : ""}>
                        <td className="px-2.5 py-3 sm:p-3 font-semibold text-slate-700 dark:text-slate-200">{label}</td>
                        <td className={`px-2.5 py-3 sm:p-3 text-right font-mono whitespace-nowrap ${isOpen && biddingDay === 1 ? "bg-[#1c9bda]/5 font-bold text-[#1c9bda]" : "text-slate-500 dark:text-slate-400"}`}>
                          {d1 != null ? `${Number(d1).toFixed(2)}x` : "—"}
                        </td>
                        <td className={`px-2.5 py-3 sm:p-3 text-right font-mono whitespace-nowrap ${isOpen && biddingDay === 2 ? "bg-[#1c9bda]/5 font-bold text-[#1c9bda]" : "text-slate-500 dark:text-slate-400"}`}>
                          {d2 != null ? `${Number(d2).toFixed(2)}x` : "—"}
                        </td>
                        <td className={`px-2.5 py-3 sm:p-3 text-right font-mono whitespace-nowrap ${isOpen && biddingDay === 3 ? "bg-[#1c9bda]/5 font-bold text-[#1c9bda]" : "text-slate-500 dark:text-slate-400"}`}>
                          {d3 != null ? `${Number(d3).toFixed(2)}x` : "—"}
                        </td>
                        <td className="px-2.5 py-3 sm:p-3 text-right font-mono font-black whitespace-nowrap text-slate-855 dark:text-white">
                          {finalVal != null ? `${Number(finalVal).toFixed(2)}x` : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-[10px] text-slate-400 dark:text-slate-500 text-center font-medium italic mt-2">
              * Category values update live. Active bidding day is highlighted automatically.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-line p-6 text-center text-xs text-slate-400 dark:text-slate-550">
            No live subscription metrics recorded for this issue.
          </div>
        )}
      </div>

      {/* ── 6. Financials Section ── */}
      <div className="bg-panel border border-line rounded-3xl p-4 sm:p-6 space-y-4">
        {ipo.finDoc ? (
          <>
            <h3 className="text-sm font-semibold dark: pb-2 border-b border-line text-ink">
              Financials from the offer document
            </h3>
            <DocFinancials ipo={ipo} />
          </>
        ) : (
          <>
            <h3 className="text-sm font-semibold pb-2 border-b border-line text-ink">Financials</h3>
            <div className="rounded-xl border border-dashed border-line p-5 text-center">
              <p className="text-sm font-medium text-ink">Financials from the offer document aren't available yet</p>
              <p className="text-xs text-muted mt-1 max-w-md mx-auto">
                We only show figures read from the company's DRHP/RHP. This issue's financials will appear once its document has been read and checked.
              </p>
              {(ipo.rhp || ipo.drhp) && (
                <a href={ipo.rhp || ipo.drhp} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 mt-3 text-xs font-medium text-brand hover:underline">
                  Open the offer document <ExternalLink size={12} />
                </a>
              )}
            </div>
          </>
        )}
      </div>

      {/* ── 7. Issue Details ── */}
      <div className="bg-panel border border-line rounded-3xl p-6 space-y-4">
        <h3 className="text-sm font-semibold dark: text-ink">
          IPO Structure & Issue Details
        </h3>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <span className="text-slate-400 dark:text-slate-500 block font-semibold">Total Issue Size</span>
            <span className="font-mono font-bold text-slate-850 dark:text-white mt-1 block">
              {ipo.issueSize ? cr(ipo.issueSize) : "—"}
            </span>
          </div>
          <div>
            <span className="text-slate-400 dark:text-slate-500 block font-semibold">Fresh Issue</span>
            <span className="font-mono font-bold text-slate-850 dark:text-white mt-1 block">
              {ipo.freshIssue ? cr(ipo.freshIssue) : "None"}
            </span>
          </div>
          <div>
            <span className="text-slate-400 dark:text-slate-500 block font-semibold">Offer for Sale (OFS)</span>
            <span className="font-mono font-bold text-slate-850 dark:text-white mt-1 block">
              {ipo.ofs ? cr(ipo.ofs) : ipo.ofs === 0 ? "None" : "—"}
            </span>
          </div>
          <div>
            <span className="text-slate-400 dark:text-slate-500 block font-semibold">Face Value</span>
            <span className="font-mono font-bold text-slate-850 dark:text-white mt-1 block">
              {ipo.faceValue != null ? `₹${ipo.faceValue} per share` : "—"}
            </span>
          </div>
        </div>

        {/* Quotas — Premium Donut Chart + Legend */}
        <div className="pt-3 border-t border-line">
          <span className="text-slate-400 dark:text-slate-500 block text-[11px] font-bold mb-4">SEBI Share Allocation Reservations</span>

          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6">

            {/* Donut Chart */}
            <React.Suspense fallback={<div className="shrink-0 w-[160px] h-[160px] rounded-full border-[22px] border-line" aria-hidden="true" />}>
              <AllocationDonut data={quotaReservations} />
            </React.Suspense>

            {/* Legend */}
            <div className="flex-1 space-y-3 w-full">
              {quotaReservations.map((q) => (
                <div key={q.short} className="flex items-start gap-3">
                  {/* Colour dot */}
                  <span className="mt-1 shrink-0 w-3 h-3 rounded-full" style={{ background: q.color }} />
                  {/* Labels */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[13px] font-black text-slate-800 dark:text-white tracking-tight">{q.short}</span>
                      <span className="text-[18px] font-black font-mono leading-none" style={{ color: q.color }}>{q.pct}</span>
                    </div>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 font-medium mt-0.5 leading-snug">{q.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Registrar & Lead managers */}
        <div className="grid sm:grid-cols-2 gap-4 pt-3 border-t border-line text-xs">
          <div>
            <span className="text-slate-400 dark:text-slate-500 block font-semibold">Registrar</span>
            <span className="text-slate-850 dark:text-white font-bold mt-1 block">{ipo.registrar || "TBA"}</span>
          </div>
          <div>
            <span className="text-slate-400 dark:text-slate-500 block font-semibold">Lead Managers</span>
            <span className="text-slate-850 dark:text-white font-bold mt-1 block">{ipo.leadManager || "TBA"}</span>
          </div>
        </div>
      </div>
      {/* ── 9. Documents (DRHP/RHP) ── */}
      <div className="bg-panel border border-line rounded-3xl p-6 space-y-4">
        <h3 className="text-sm font-semibold dark: border-b pb-2 text-ink" style={{ borderColor: dark ? "rgb(var(--cc-line))" : "#D9E4EC" }}>
          Official Filings & Documents
        </h3>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 bg-slate-50/50 dark:bg-white/[0.01] rounded-2xl p-4 border border-line flex flex-col justify-between gap-3 text-xs">
            <div>
              <span className="font-bold text-slate-805 dark:text-white block">Draft Red Herring Prospectus (DRHP)</span>
              <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-1 block">Initial issue draft filed with SEBI.</span>
            </div>
            {ipo.drhp ? (
              <a
                href={ipo.drhp}
                target="_blank"
                rel="noreferrer"
                className="w-full py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-center font-bold text-slate-700 dark:text-slate-300 rounded-xl transition-colors border border-slate-200 dark:border-slate-700 no-underline cursor-pointer text-xs"
              >
                Open DRHP Document ↗
              </a>
            ) : (
              <span className="text-slate-400 dark:text-slate-500 italic block py-2 text-center bg-slate-100/30 dark:bg-white/[0.02] rounded-xl font-medium">Document currently unavailable</span>
            )}
          </div>

          <div className="flex-1 bg-slate-50/50 dark:bg-white/[0.01] rounded-2xl p-4 border border-line flex flex-col justify-between gap-3 text-xs">
            <div>
              <span className="font-bold text-slate-805 dark:text-white block">Red Herring Prospectus (RHP)</span>
              <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-1 block">Final issue structure prospectus filed with ROC.</span>
            </div>
            {ipo.rhp ? (
              <a
                href={ipo.rhp}
                target="_blank"
                rel="noreferrer"
                className="w-full py-2 bg-brand hover:bg-brand/90 text-center font-bold text-white rounded-xl transition-colors border-0 no-underline cursor-pointer text-xs shadow-sm hover:shadow-md hover:scale-[1.01] active:scale-[0.98]"
              >
                Open RHP Document ↗
              </a>
            ) : (
              <span className="text-slate-400 dark:text-slate-500 italic block py-2 text-center bg-slate-100/30 dark:bg-white/[0.02] rounded-xl font-medium">Document currently unavailable</span>
            )}
          </div>
        </div>
      </div>

      {/* ── 10. FAQs Section ── */}
      {faqs.length > 0 && (
        <div className="bg-panel border border-line rounded-3xl p-6 space-y-4">
          <h3 className="text-sm font-semibold dark: text-ink">
            Frequently Asked Questions (FAQs)
          </h3>

          <div className="space-y-2">
            {faqs.map((f, i) => {
              const isActive = activeFaqIndex === i;
              return (
                <div key={i} className="rounded-xl border border-line overflow-hidden">
                  <button
                    onClick={() => setActiveFaqIndex(isActive ? null : i)}
                    className="w-full flex items-center justify-between p-4 text-left font-bold text-xs bg-slate-50/50 dark:bg-white/[0.01] hover:bg-slate-100/50 dark:hover:bg-white/[0.02] border-0 cursor-pointer text-slate-805 dark:text-white"
                  >
                    <span>{f.question}</span>
                    <ChevronRight size={13} className={`transform transition-transform text-slate-400 ${isActive ? "rotate-90" : ""}`} />
                  </button>
                  {isActive && (
                    <div className="p-4 text-xs leading-relaxed border-t border-line text-slate-555 dark:text-slate-350 bg-panel-2">
                      {f.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── 11. Risk Warning Disclaimer ── */}
      <div className="bg-amber-50/60 dark:bg-amber-900/10 border border-amber-200/60 dark:border-amber-700/20 rounded-3xl px-6 py-6 md:px-8 md:py-7">
        <p className="font-bold mb-3 text-amber-700 dark:text-amber-400 flex items-center gap-2" style={{ fontSize: "13px" }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
          Calm Capital Risk Warning & SEBI Disclaimer
        </p>
        <p className="text-slate-600 dark:text-slate-350 leading-[1.75]" style={{ fontSize: "14px" }}>
          Calm Capital is a platform focused on making IPO information easy to understand. We are <strong>NOT</strong> a SEBI-registered investment adviser. Financial details and subscription multiples are collected from public records (company offer documents and NSE/BSE data) and compiled for educational purposes only. Subscription figures change during bidding and are final only after the issue closes. Before applying for any IPO, please review the complete Draft Red Herring Prospectus (DRHP) filed with the Securities and Exchange Board of India (SEBI) and consult with a certified financial advisor. Nothing on this platform constitutes investment advice or a recommendation.
        </p>
      </div>
    </div>
  );
});

function SectionLabel({ icon: Icon, children }) {
  return (
    <p className="text-xs text-slate-400 mb-2 flex items-center gap-1.5">
      {Icon && <Icon size={13} />} {children}
    </p>
  );
}

/* =====================================================================
   IPO COMPARISON TAB
===================================================================== */
const _compareStatusPriority = { Open: 1, Closed: 2, Upcoming: 3 };
const _compareCacheMap = new Map();
let _compareCacheVersion = -1;

function getEligibleCompareIPOS(marketType) {
  if (_compareCacheVersion !== _liveDataVersion) {
    _compareCacheMap.clear();
    _compareCacheVersion = _liveDataVersion;
  }
  if (_compareCacheMap.has(marketType)) {
    return _compareCacheMap.get(marketType);
  }

  const all = getLiveIPOS();

  const res = all
    .filter((ipo) => {
      if (!ipo || ipo.type !== marketType) return false;
      const s = ipo.status || getComputedStatus(ipo);
      if (s === "Open" || s === "Closed") return true;
      if (s === "Upcoming") {
        // Upcoming IPOs only once the price band is out (otherwise nothing to compare)
        return !!(ipo.priceMax || ipo.priceMin);
      }
      return false;
    })
    .sort((a, b) => {
      const sa = _compareStatusPriority[a.status || getComputedStatus(a)] || 99;
      const sb = _compareStatusPriority[b.status || getComputedStatus(b)] || 99;
      if (sa !== sb) return sa - sb;
      return (a.company || a.name || "").localeCompare(b.company || b.name || "");
    });

  _compareCacheMap.set(marketType, res);
  return res;
}

function getCompareAllotmentOdds(ipo) {
  const c = allotmentChance(ipo, "Retail", ipo?.sub?.retail);
  return c ? (c.final ? c.text : `${c.text} (est.)`) : "—";
}

function getCompareRetailIssueSize(ipo) {
  // Real figures only: retail quota differs by issue type (35% / 10% / SME),
  // so never assume a percentage.
  if (!ipo) return "—";
  if (ipo.retailIssueSize) return cr(ipo.retailIssueSize);
  const r = ipo.allotmentBasis?.categories?.retail;
  const px = ipo.priceMax || ipo.priceMin;
  if (r?.offered && px) return cr((r.offered * px) / 1e7);
  return "—";
}

const CompareTab = React.memo(function CompareTab({ onOpen, tick }) {
  const { locked: scoreLocked } = usePremium();
  const [market, setMarket] = useState("Mainboard");
  const [search1, setSearch1] = useState("");
  const [search2, setSearch2] = useState("");
  const [modalOpen1, setModalOpen1] = useState(false);
  const [modalOpen2, setModalOpen2] = useState(false);

  const eligibleList = useMemo(() => getEligibleCompareIPOS(market), [market, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const [selectedIds, setSelectedIds] = useState(() => {
    const list = getEligibleCompareIPOS("Mainboard");
    return { id1: list[0]?.id || "", id2: list[1]?.id || list[0]?.id || "" };
  });

  const setMarketType = useCallback((newMarket) => {
    setMarket(newMarket);
    const list = getEligibleCompareIPOS(newMarket);
    setSelectedIds({ id1: list[0]?.id || "", id2: list[1]?.id || list[0]?.id || "" });
  }, []);

  const id1 = selectedIds.id1;
  const id2 = selectedIds.id2;
  const setId1 = useCallback((nextId) => setSelectedIds((prev) => ({ ...prev, id1: nextId })), []);
  const setId2 = useCallback((nextId) => setSelectedIds((prev) => ({ ...prev, id2: nextId })), []);

  const ipo1 = eligibleList.find((i) => i.id === id1) || eligibleList[0] || null;
  const ipo2 = eligibleList.find((i) => i.id === id2) || eligibleList[1] || eligibleList[0] || null;

  const swapSelection = useCallback(() => {
    setSelectedIds((prev) => ({ id1: prev.id2, id2: prev.id1 }));
  }, []);

  const deferredSearch1 = useDeferredValue(search1);
  const deferredSearch2 = useDeferredValue(search2);

  const filtered1 = useMemo(() => {
    if (!modalOpen1) return [];
    const q = deferredSearch1.trim().toLowerCase();
    if (!q) return eligibleList;
    return eligibleList.filter((i) => (i.company || i.name || "").toLowerCase().includes(q) || (i.sector || "").toLowerCase().includes(q));
  }, [eligibleList, deferredSearch1, modalOpen1]);

  const filtered2 = useMemo(() => {
    if (!modalOpen2) return [];
    const q = deferredSearch2.trim().toLowerCase();
    if (!q) return eligibleList;
    return eligibleList.filter((i) => (i.company || i.name || "").toLowerCase().includes(q) || (i.sector || "").toLowerCase().includes(q));
  }, [eligibleList, deferredSearch2, modalOpen2]);

  // Determine financial comparison period
  const finPeriod = ipo1?.finMeta?.period || ipo1?.finYear || ipo2?.finMeta?.period || ipo2?.finYear || "FY2025–26";

  const renderMetricRow = (label, valA, valB, options = {}) => {
    const { rawA, rawB, higherIsBetter, lowerIsBetter, note } = options;
    let highlightA = false;
    let highlightB = false;

    if (rawA != null && rawB != null && typeof rawA === "number" && typeof rawB === "number" && !isNaN(rawA) && !isNaN(rawB)) {
      if (higherIsBetter) {
        if (rawA > rawB) highlightA = true;
        else if (rawB > rawA) highlightB = true;
      } else if (lowerIsBetter) {
        if (rawA > 0 && (rawB <= 0 || rawA < rawB)) highlightA = true;
        else if (rawB > 0 && (rawA <= 0 || rawB < rawA)) highlightB = true;
      }
    }

    return (
      <tr className="border-b border-line hover:bg-slate-50/50 dark:hover:bg-white/[0.015] transition-colors">
        <td className="py-3 px-4 text-xs font-bold text-slate-700 dark:text-slate-300 w-1/3 min-w-[140px]">
          <div className="flex flex-col">
            <span>{label}</span>
            {note && <span className="text-[10px] font-normal text-slate-400 dark:text-slate-500">{note}</span>}
          </div>
        </td>
        <td className={`py-3 px-4 text-xs font-mono font-bold w-1/3 text-center ${highlightA ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "text-slate-800 dark:text-slate-200"}`}>
          <div className="flex items-center justify-center gap-1">
            <span>{valA}</span>
            {highlightA && <span className="text-[11px] px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-semibold">Higher</span>}
          </div>
        </td>
        <td className={`py-3 px-4 text-xs font-mono font-bold w-1/3 text-center ${highlightB ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "text-slate-800 dark:text-slate-200"}`}>
          <div className="flex items-center justify-center gap-1">
            <span>{valB}</span>
            {highlightB && <span className="text-[11px] px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-semibold">Higher</span>}
          </div>
        </td>
      </tr>
    );
  };

  const renderSectionHeader = (title, icon, subtitle = null) => {
    const Icon = icon;
    return (
      <tr className="bg-slate-100/70 dark:bg-white/[0.04]">
        <td colSpan={3} className="py-2.5 px-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {Icon && <Icon size={14} className="text-[#1c9bda]" />}
              <span className="text-xs font-semibold text-[#0B1F33] dark:text-white">{title}</span>
            </div>
            {subtitle && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#1c9bda]/10 text-[#1c9bda] border border-[#1c9bda]/20">
                {subtitle}
              </span>
            )}
          </div>
        </td>
      </tr>
    );
  };

  if (!ipo1 || !ipo2) {
    return (
      <div className="rounded-2xl bg-panel border border-line p-10 text-center">
        <ArrowLeftRight size={28} className="mx-auto mb-3 text-subtle" />
        <p className="text-sm font-semibold text-ink">Nothing to compare yet</p>
        <p className="text-xs text-muted mt-1">IPO data is still loading, or there are not enough {market} IPOs to compare.</p>
        <button type="button" onClick={() => setMarketType(market === "Mainboard" ? "SME" : "Mainboard")} className="mt-4 h-9 px-4 rounded-lg bg-panel-2 border border-line text-xs font-medium text-ink hover:bg-panel cursor-pointer">Try {market === "Mainboard" ? "SME" : "Mainboard"}</button>
      </div>
    );
  }

  // Metrics extractors for IPO 1 and IPO 2
  const price1 = ipo1 ? (ipo1.priceMax || ipo1.priceMin) : null;
  const price2 = ipo2 ? (ipo2.priceMax || ipo2.priceMin) : null;

  const freshPct1 = ipo1?.freshIssue && ipo1?.issueSize ? (ipo1.freshIssue / ipo1.issueSize) * 100 : null;
  const freshPct2 = ipo2?.freshIssue && ipo2?.issueSize ? (ipo2.freshIssue / ipo2.issueSize) * 100 : null;


  return (
    <div className="space-y-6">
      {/* ── Header & Category Switcher ── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-500/10 flex items-center justify-center text-teal-600 dark:text-teal-400">
            <ArrowLeftRight size={16} />
          </div>
          <div>
            <h1 className="text-base font-extrabold text-[#0B1F33] dark:text-white tracking-tight">IPO Comparison</h1>
            <p className="text-[11px] text-slate-455 dark:text-slate-500">Side-by-side comparative research terminal for Indian IPOs</p>
          </div>
        </div>

        {/* Mainboard | SME Segmented Control */}
        <div className="bg-panel-2 p-0.5 rounded-xl flex items-center border border-line self-start sm:self-auto">
          <button
            onClick={() => setMarketType("Mainboard")}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
              market === "Mainboard"
                ? "bg-panel text-ink shadow-card ring-1 ring-line"
                : "text-muted hover:text-ink bg-transparent"
            }`}
          >
            Mainboard
          </button>
          <button
            onClick={() => setMarketType("SME")}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
              market === "SME"
                ? "bg-panel text-ink shadow-card ring-1 ring-line"
                : "text-muted hover:text-ink bg-transparent"
            }`}
          >
            SME
          </button>
        </div>
      </div>

      {/* ── Selection Cards Grid ── */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        {/* IPO 1 Card */}
        <div className="md:col-span-5 bg-panel border border-slate-200 dark:border-white/5 rounded-3xl p-5 shadow-sm space-y-3 relative">
          <div className="flex justify-between items-center">
            <span className="text-[11px] font-bold text-slate-450 dark:text-slate-500">Select IPO 1</span>
            {ipo1 && onOpen && (
              <button onClick={() => onOpen(ipo1)} className="text-[10px] text-[#1c9bda] hover:underline font-bold flex items-center gap-1 cursor-pointer bg-transparent border-0">
                Details <ExternalLink size={10} />
              </button>
            )}
          </div>

          <button
            onClick={() => setModalOpen1(true)}
            className="w-full flex items-center gap-3 p-3 rounded-2xl border transition-all text-left bg-slate-50/70 dark:bg-white/[0.02] border-line hover:border-[#1c9bda]/40 cursor-pointer"
          >
            {ipo1 ? (
              <>
                <CompanyAvatar name={ipo1.company} logoUrl={ipo1.logoUrl} size={40} website={ipo1.website} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-slate-800 dark:text-white truncate">{ipo1.company}</p>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    <span className="text-[11px] font-semibold px-2 py-0.2 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                      {ipo1.type}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">{getComputedStatus(ipo1)}</span>
                  </div>
                </div>
              </>
            ) : (
              <span className="text-sm text-slate-400 font-semibold p-2">Select first IPO…</span>
            )}
            <ChevronRight size={16} className="text-slate-400 shrink-0 ml-auto" />
          </button>
        </div>

        {/* Swap Button (Middle) */}
        <div className="md:col-span-2 flex justify-center">
          <button
            onClick={swapSelection}
            title="Swap IPO 1 and IPO 2"
            className="w-10 h-10 rounded-full border border-line bg-panel hover:bg-slate-100 dark:hover:bg-white/5 text-slate-600 dark:text-slate-300 flex items-center justify-center shadow-md transition-transform hover:scale-105 cursor-pointer border-0"
          >
            <ArrowLeftRight size={16} />
          </button>
        </div>

        {/* IPO 2 Card */}
        <div className="md:col-span-5 bg-panel border border-slate-200 dark:border-white/5 rounded-3xl p-5 shadow-sm space-y-3 relative">
          <div className="flex justify-between items-center">
            <span className="text-[11px] font-bold text-slate-450 dark:text-slate-500">Select IPO 2</span>
            {ipo2 && onOpen && (
              <button onClick={() => onOpen(ipo2)} className="text-[10px] text-[#1c9bda] hover:underline font-bold flex items-center gap-1 cursor-pointer bg-transparent border-0">
                Details <ExternalLink size={10} />
              </button>
            )}
          </div>

          <button
            onClick={() => setModalOpen2(true)}
            className="w-full flex items-center gap-3 p-3 rounded-2xl border transition-all text-left bg-slate-50/70 dark:bg-white/[0.02] border-line hover:border-[#1c9bda]/40 cursor-pointer"
          >
            {ipo2 ? (
              <>
                <CompanyAvatar name={ipo2.company} logoUrl={ipo2.logoUrl} size={40} website={ipo2.website} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-slate-800 dark:text-white truncate">{ipo2.company}</p>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    <span className="text-[11px] font-semibold px-2 py-0.2 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                      {ipo2.type}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">{getComputedStatus(ipo2)}</span>
                  </div>
                </div>
              </>
            ) : (
              <span className="text-sm text-slate-400 font-semibold p-2">Select second IPO…</span>
            )}
            <ChevronRight size={16} className="text-slate-400 shrink-0 ml-auto" />
          </button>
        </div>
      </div>

      {/* ── Selection Modals ── */}
      {modalOpen1 && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-panel border border-line rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl space-y-4 p-5 max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center pb-2 border-b border-line">
              <h3 className="text-sm font-bold text-slate-800 dark:text-white">Select IPO 1 ({market})</h3>
              <button onClick={() => setModalOpen1(false)} className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer bg-transparent border-0">
                <X size={18} />
              </button>
            </div>
            <div className="relative">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search1}
                onChange={(e) => setSearch1(e.target.value)}
                placeholder={`Search eligible ${market} IPOs…`}
                className="w-full bg-slate-50 dark:bg-panel-2 border border-line rounded-xl pl-9 pr-4 py-2 text-xs text-slate-800 dark:text-white outline-none"
              />
            </div>
            <div className="overflow-y-auto flex-1 space-y-1 pr-1">
              {filtered1.map((item) => (
                <button
                  key={item.id}
                  onClick={() => { setId1(item.id); setModalOpen1(false); setSearch1(""); }}
                  className={`w-full flex items-center justify-between p-3 rounded-2xl transition-colors cursor-pointer text-left border-0 ${
                    item.id === id1 ? "bg-[#1c9bda]/10 text-[#1c9bda]" : "bg-transparent hover:bg-slate-50 dark:hover:bg-white/5 text-slate-700 dark:text-slate-200"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CompanyAvatar name={item.company} logoUrl={item.logoUrl} size={34} website={item.website} />
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{item.company}</p>
                      <p className="text-[10px] text-slate-400">{getComputedStatus(item)} · {formatPriceBand(item.priceMin, item.priceMax)}</p>
                    </div>
                  </div>
                </button>
              ))}
              {filtered1.length === 0 && <p className="text-xs text-slate-400 text-center py-6">No eligible IPOs found</p>}
            </div>
          </div>
        </div>
      )}

      {modalOpen2 && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-panel border border-line rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl space-y-4 p-5 max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center pb-2 border-b border-line">
              <h3 className="text-sm font-bold text-slate-800 dark:text-white">Select IPO 2 ({market})</h3>
              <button onClick={() => setModalOpen2(false)} className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer bg-transparent border-0">
                <X size={18} />
              </button>
            </div>
            <div className="relative">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search2}
                onChange={(e) => setSearch2(e.target.value)}
                placeholder={`Search eligible ${market} IPOs…`}
                className="w-full bg-slate-50 dark:bg-panel-2 border border-line rounded-xl pl-9 pr-4 py-2 text-xs text-slate-800 dark:text-white outline-none"
              />
            </div>
            <div className="overflow-y-auto flex-1 space-y-1 pr-1">
              {filtered2.map((item) => (
                <button
                  key={item.id}
                  onClick={() => { setId2(item.id); setModalOpen2(false); setSearch2(""); }}
                  className={`w-full flex items-center justify-between p-3 rounded-2xl transition-colors cursor-pointer text-left border-0 ${
                    item.id === id2 ? "bg-[#1c9bda]/10 text-[#1c9bda]" : "bg-transparent hover:bg-slate-50 dark:hover:bg-white/5 text-slate-700 dark:text-slate-200"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CompanyAvatar name={item.company} logoUrl={item.logoUrl} size={34} website={item.website} />
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{item.company}</p>
                      <p className="text-[10px] text-slate-400">{getComputedStatus(item)} · {formatPriceBand(item.priceMin, item.priceMax)}</p>
                    </div>
                  </div>
                </button>
              ))}
              {filtered2.length === 0 && <p className="text-xs text-slate-400 text-center py-6">No eligible IPOs found</p>}
            </div>
          </div>
        </div>
      )}

      {/* ── Comparison Table View ── */}
      {ipo1 && ipo2 ? (
        <div className="bg-panel border border-slate-200 dark:border-white/5 rounded-3xl overflow-hidden shadow-sm dark:shadow-xl">
          {/* Header Card Summary */}
          <div className="grid grid-cols-3 border-b border-line bg-slate-50/50 dark:bg-white/[0.02] p-4 items-center">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Metric Comparison
            </div>

            {/* IPO 1 Info Card */}
            <div className="flex flex-col items-center text-center px-2 space-y-1.5">
              <CompanyAvatar name={ipo1.company} logoUrl={ipo1.logoUrl} size={44} website={ipo1.website} />
              <p className="text-xs font-bold text-slate-800 dark:text-white leading-tight">{ipo1.company}</p>
              <div className="flex items-center gap-1 flex-wrap justify-center">
                <span className="text-[11px] font-semibold px-1.5 py-0.2 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                  {ipo1.type}
                </span>
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{getComputedStatus(ipo1)}</span>
              </div>
            </div>

            {/* IPO 2 Info Card */}
            <div className="flex flex-col items-center text-center px-2 space-y-1.5">
              <CompanyAvatar name={ipo2.company} logoUrl={ipo2.logoUrl} size={44} website={ipo2.website} />
              <p className="text-xs font-bold text-slate-800 dark:text-white leading-tight">{ipo2.company}</p>
              <div className="flex items-center gap-1 flex-wrap justify-center">
                <span className="text-[11px] font-semibold px-1.5 py-0.2 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                  {ipo2.type}
                </span>
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{getComputedStatus(ipo2)}</span>
              </div>
            </div>
          </div>

          {scoreLocked ? <div className="p-4 border-b border-line"><ScoreLockPanel title="Score comparison" /></div> : <ScoreComparePanel ipo1={ipo1} ipo2={ipo2} />}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <tbody>
                {/* ── Section B: IPO STRUCTURE ── */}
                {renderSectionHeader("IPO Structure & Valuation", Building2)}
                {renderMetricRow("Issue Size", ipo1.issueSize ? cr(ipo1.issueSize) : "—", ipo2.issueSize ? cr(ipo2.issueSize) : "—", { higherIsBetter: true, rawA: ipo1.issueSize, rawB: ipo2.issueSize })}
                {renderMetricRow("Retail Issue Size", getCompareRetailIssueSize(ipo1), getCompareRetailIssueSize(ipo2))}
                {renderMetricRow("Fresh Issue %", freshPct1 != null ? `${freshPct1.toFixed(2)}%` : "—", freshPct2 != null ? `${freshPct2.toFixed(2)}%` : "—")}
                {renderMetricRow("Fresh Issue", ipo1.freshIssue ? cr(ipo1.freshIssue) : "—", ipo2.freshIssue ? cr(ipo2.freshIssue) : "—")}
                {renderMetricRow("Offer for Sale (OFS)", ipo1.ofs ? cr(ipo1.ofs) : "—", ipo2.ofs ? cr(ipo2.ofs) : "—")}
                {renderMetricRow("Face Value", ipo1.faceValue ? `₹${ipo1.faceValue}` : "—", ipo2.faceValue ? `₹${ipo2.faceValue}` : "—")}
                {renderMetricRow("Price Band", formatPriceBand(ipo1.priceMin, ipo1.priceMax), formatPriceBand(ipo2.priceMin, ipo2.priceMax))}
                {renderMetricRow("Lot Size", ipo1.lot ? `${ipo1.lot} shares` : "—", ipo2.lot ? `${ipo2.lot} shares` : "—")}
                {renderMetricRow("Min. Investment", investment(ipo1) ? rupee(investment(ipo1)) : "—", investment(ipo2) ? rupee(investment(ipo2)) : "—")}

                {/* ── Section C: IPO TIMELINE ── */}
                {renderSectionHeader("IPO Schedule & Dates", Calendar)}
                {renderMetricRow("Open Date", formatDate(ipo1.open), formatDate(ipo2.open))}
                {renderMetricRow("Close Date", formatDate(ipo1.close), formatDate(ipo2.close))}
                {renderMetricRow("Listing Date", formatDate(ipo1.listing), formatDate(ipo2.listing))}

                {/* ── Section D: DEMAND & ALLOTMENT ── */}
                {renderSectionHeader("Demand & Allotment Odds", Activity)}
                {renderMetricRow("Total Subscription", ipo1.sub?.overall != null ? `${formatDecimal(ipo1.sub.overall)}×` : "—", ipo2.sub?.overall != null ? `${formatDecimal(ipo2.sub.overall)}×` : "—", { higherIsBetter: true, rawA: ipo1.sub?.overall, rawB: ipo2.sub?.overall })}
                {renderMetricRow("Retail Subscription", ipo1.sub?.retail != null ? `${formatDecimal(ipo1.sub.retail)}×` : "—", ipo2.sub?.retail != null ? `${formatDecimal(ipo2.sub.retail)}×` : "—", { higherIsBetter: true, rawA: ipo1.sub?.retail, rawB: ipo2.sub?.retail })}
                {renderMetricRow("QIB Subscription", ipo1.sub?.qib != null ? `${formatDecimal(ipo1.sub.qib)}×` : "—", ipo2.sub?.qib != null ? `${formatDecimal(ipo2.sub.qib)}×` : "—", { higherIsBetter: true, rawA: ipo1.sub?.qib, rawB: ipo2.sub?.qib })}
                {renderMetricRow("NII Subscription", (ipo1.sub?.nii || ipo1.sub?.hni) != null ? `${formatDecimal(ipo1.sub?.nii || ipo1.sub?.hni)}×` : "—", (ipo2.sub?.nii || ipo2.sub?.hni) != null ? `${formatDecimal(ipo2.sub?.nii || ipo2.sub?.hni)}×` : "—")}
                {renderMetricRow("Allotment Chance", getCompareAllotmentOdds(ipo1), getCompareAllotmentOdds(ipo2))}

                {/* ── Section E: FINANCIAL PERFORMANCE ── */}
                {renderSectionHeader("Financial Performance", BarChart3, `Comparison Period: ${finPeriod}`)}
                {renderMetricRow("Revenue", ipo1.fin?.revenue != null ? cr(ipo1.fin.revenue) : "—", ipo2.fin?.revenue != null ? cr(ipo2.fin.revenue) : "—", { higherIsBetter: true, rawA: ipo1.fin?.revenue, rawB: ipo2.fin?.revenue })}
                {renderMetricRow("EBITDA", ipo1.fin?.ebitda != null ? cr(ipo1.fin.ebitda) : "—", ipo2.fin?.ebitda != null ? cr(ipo2.fin.ebitda) : "—", { higherIsBetter: true, rawA: ipo1.fin?.ebitda, rawB: ipo2.fin?.ebitda })}
                {renderMetricRow("PAT / Net Profit", ipo1.fin?.pat != null ? cr(ipo1.fin.pat) : "—", ipo2.fin?.pat != null ? cr(ipo2.fin.pat) : "—", { higherIsBetter: true, rawA: ipo1.fin?.pat, rawB: ipo2.fin?.pat })}
                {renderMetricRow("PAT Margin", ipo1.fin?.patMargin != null ? `${ipo1.fin.patMargin}%` : (ipo1.fin?.pat != null && ipo1.fin?.revenue ? `${((ipo1.fin.pat / ipo1.fin.revenue) * 100).toFixed(2)}%` : "—"), ipo2.fin?.patMargin != null ? `${ipo2.fin.patMargin}%` : (ipo2.fin?.pat != null && ipo2.fin?.revenue ? `${((ipo2.fin.pat / ipo2.fin.revenue) * 100).toFixed(2)}%` : "—"), { higherIsBetter: true, rawA: ipo1.fin?.patMargin, rawB: ipo2.fin?.patMargin })}
                {renderMetricRow("ROE %", ipo1.fin?.roe != null ? `${ipo1.fin.roe}%` : "—", ipo2.fin?.roe != null ? `${ipo2.fin.roe}%` : "—", { higherIsBetter: true, rawA: ipo1.fin?.roe, rawB: ipo2.fin?.roe })}
                {renderMetricRow("ROCE %", ipo1.fin?.roce != null ? `${ipo1.fin.roce}%` : "—", ipo2.fin?.roce != null ? `${ipo2.fin.roce}%` : "—", { higherIsBetter: true, rawA: ipo1.fin?.roce, rawB: ipo2.fin?.roce })}
                {renderMetricRow("Debt / Equity", ipo1.fin?.de != null ? ipo1.fin.de : "—", ipo2.fin?.de != null ? ipo2.fin.de : "—", { lowerIsBetter: true, rawA: ipo1.fin?.de, rawB: ipo2.fin?.de })}
                {renderMetricRow("EPS", ipo1.fin?.eps != null ? `₹${ipo1.fin.eps}` : "—", ipo2.fin?.eps != null ? `₹${ipo2.fin.eps}` : "—", { higherIsBetter: true, rawA: ipo1.fin?.eps, rawB: ipo2.fin?.eps })}

                {/* ── Section F: VALUATION & SENTIMENT ── */}
                {renderSectionHeader("Valuation", Award)}
                {renderMetricRow("IPO PE Ratio", ipo1.fin?.pe != null ? `${ipo1.fin.pe}x` : "—", ipo2.fin?.pe != null ? `${ipo2.fin.pe}x` : "—", { lowerIsBetter: true, rawA: ipo1.fin?.pe, rawB: ipo2.fin?.pe })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-panel border border-slate-200 dark:border-white/5 rounded-3xl p-12 text-center">
          <ArrowLeftRight size={32} className="mx-auto mb-3 text-slate-300 dark:text-slate-700" />
          <p className="text-slate-500 text-sm font-semibold">Select two eligible {market} IPOs above to compare them side-by-side.</p>
        </div>
      )}
    </div>
  );
});

/* =====================================================================
   MARKET DEMAND TAB (route /market-demand): unofficial consensus of public IPO trackers (3+ must agree, enforced in validMarketDemand)
===================================================================== */
const GMP_STATUS_ORDER = { Open: 1, Upcoming: 2, Closed: 3 };
const DEMAND_STATUS = {
  Open:     { label: "Open now", dot: "bg-emerald-500", chip: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 ring-emerald-500/25", bar: "from-emerald-600 via-emerald-500 to-teal-400", glow: "16 185 129" },
  Upcoming: { label: "Upcoming", dot: "bg-orange-500",  chip: "bg-orange-500/10 text-orange-600 dark:text-orange-400 ring-orange-500/25",   bar: "from-orange-600 via-orange-500 to-amber-400", glow: "249 115 22" },
  Closed:   { label: "Closed",   dot: "bg-sky-500",     chip: "bg-sky-500/10 text-sky-600 dark:text-sky-400 ring-sky-500/25",               bar: "from-sky-600 via-sky-500 to-cyan-400",       glow: "14 165 233" },
};

function demandWhen(ipo) {
  const today = istDay();
  if (ipo.status === "Upcoming" && ipo.open) { const d = daysBetween(today, ipo.open); return d <= 0 ? "Opens today" : d === 1 ? "Opens tomorrow" : `Opens in ${d} days`; }
  if (ipo.status === "Open" && ipo.close) { const d = daysBetween(today, ipo.close); return d <= 0 ? "Last day" : d === 1 ? "Closes tomorrow" : `Closes in ${d} days`; }
  if (ipo.status === "Closed" && ipo.listing) { const d = daysBetween(today, ipo.listing); return d <= 0 ? "Lists today" : d === 1 ? "Lists tomorrow" : `Lists in ${d} days`; }
  return null;
}

const GMPTab = React.memo(function GMPTab({ tick, onOpen, query }) {
  const [market, setMarket] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  const all = useMemo(() => {
    const q = query?.trim() ? query.toLowerCase() : "";
    return [...getLiveIPOS()]
      .filter((i) => {
        const s = i.status || getComputedStatus(i);
        const matchesSearch = !q || (i.company || i.name || "").toLowerCase().includes(q) || (i.sector || "").toLowerCase().includes(q);
        return matchesSearch && (s === "Open" || s === "Upcoming" || s === "Closed") && !!i.marketDemand;
      })
      .map((i) => ({ ipo: i, status: i.status || getComputedStatus(i), pct: Number((i.marketDemand.pct ?? 0).toFixed(2)) }));
  }, [tick, query]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => all
    .filter((r) => (market === "All" || r.ipo.type === market) && (statusFilter === "All" || r.status === statusFilter))
    .sort((a, b) => (GMP_STATUS_ORDER[a.status] - GMP_STATUS_ORDER[b.status]) || (b.pct - a.pct)), [all, market, statusFilter]);

  const counts = useMemo(() => {
    const c = { Open: 0, Upcoming: 0, Closed: 0 };
    all.filter((r) => market === "All" || r.ipo.type === market).forEach((r) => { c[r.status] = (c[r.status] || 0) + 1; });
    return c;
  }, [all, market]);

  const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.pct)));
  const top = rows.reduce((b, r) => (!b || r.pct > b.pct ? r : b), null);
  const avg = rows.length ? rows.reduce((s, r) => s + r.pct, 0) / rows.length : 0;
  const positive = rows.filter((r) => r.pct > 0).length;
  const sign = (v) => (v > 0 ? "+" : v < 0 ? "−" : "");

  const tile = (Icon, cls) => (
    <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${cls}`}><Icon size={17} strokeWidth={2.1} /></span>
  );

  let lastStatus = null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl border border-line bg-panel p-5 sm:p-6">
        <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full" style={{ background: "radial-gradient(closest-side, rgb(16 185 129 / 0.12), transparent)" }} />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 left-1/3 w-72 h-72 rounded-full" style={{ background: "radial-gradient(closest-side, rgb(249 115 22 / 0.10), transparent)" }} />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {tile(TrendingUp, "bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-[0_6px_16px_rgb(16_185_129/0.35)]")}
            <div>
              <h1 className="font-display text-xl font-semibold text-ink tracking-tight">Market Demand</h1>
              <p className="text-xs text-muted mt-0.5">Live demand premium over the issue price · tap any IPO for details</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-0.5 rounded-lg bg-panel-2 border border-line">
              {["All", "Mainboard", "SME"].map((m) => (
                <button key={m} type="button" onClick={() => setMarket(m)}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${market === m ? "bg-panel text-ink shadow-card ring-1 ring-line" : "text-muted hover:text-ink"}`}>{m}</button>
              ))}
            </div>
            {["Open", "Upcoming", "Closed"].map((s) => (
              <button key={s} type="button" onClick={() => setStatusFilter(statusFilter === s ? "All" : s)}
                className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ring-1 transition-all cursor-pointer ${DEMAND_STATUS[s].chip} ${statusFilter !== "All" && statusFilter !== s ? "opacity-40" : ""}`}>
                <span className={`w-2 h-2 rounded-full ${DEMAND_STATUS[s].dot}`} />
                {DEMAND_STATUS[s].label}
                <span className="tabular-nums opacity-80">{counts[s] || 0}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Summary tiles */}
        {rows.length > 0 && (
          <div className="relative grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
            <div className="rounded-xl bg-panel-2/70 ring-1 ring-line p-3.5 flex items-center gap-3 min-w-0">
              {tile(Award, "bg-emerald-500/10 text-emerald-500")}
              <div className="min-w-0">
                <p className="text-[11px] text-muted">Highest demand</p>
                <p className="text-sm font-semibold text-ink truncate">{top?.ipo.company}</p>
                <p className="text-xs font-semibold text-up tabular-nums">{sign(top?.pct)}{Math.abs(top?.pct ?? 0).toFixed(2)}%</p>
              </div>
            </div>
            <div className="rounded-xl bg-panel-2/70 ring-1 ring-line p-3.5 flex items-center gap-3">
              {tile(Activity, "bg-brand/10 text-brand")}
              <div>
                <p className="text-[11px] text-muted">Average demand</p>
                <p className={`font-display text-lg font-semibold tabular-nums ${avg >= 0 ? "text-up" : "text-down"}`}>{sign(avg)}{Math.abs(avg).toFixed(2)}%</p>
              </div>
            </div>
            <div className="rounded-xl bg-panel-2/70 ring-1 ring-line p-3.5 flex items-center gap-3">
              {tile(ArrowUpRight, "bg-violet-500/10 text-violet-500")}
              <div>
                <p className="text-[11px] text-muted">Trading at a premium</p>
                <p className="font-display text-lg font-semibold text-ink tabular-nums">{positive}<span className="text-sm text-muted font-normal"> of {rows.length}</span></p>
              </div>
            </div>
            <div className="rounded-xl bg-panel-2/70 ring-1 ring-line p-3.5 flex items-center gap-3">
              {tile(Calendar, "bg-orange-500/10 text-orange-500")}
              <div>
                <p className="text-[11px] text-muted">Open · Upcoming</p>
                <p className="font-display text-lg font-semibold text-ink tabular-nums">{counts.Open || 0} <span className="text-subtle font-normal">·</span> {counts.Upcoming || 0}</p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Rows */}
      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-panel p-10 text-center">
          <TrendingUp size={28} className="mx-auto text-subtle mb-2" />
          <p className="text-sm font-medium text-ink">No market demand data for these filters</p>
          <p className="text-xs text-muted mt-1">Try All or another category.</p>
        </div>
      ) : (
        <div className="rounded-2xl border border-line bg-panel overflow-hidden">
          {rows.map((r) => {
            const st = DEMAND_STATUS[r.status] || DEMAND_STATUS.Closed;
            const ipo = r.ipo;
            const neg = r.pct < 0;
            const width = Math.max((Math.abs(r.pct) / maxAbs) * 100, r.pct !== 0 ? 2.5 : 0);
            const header = r.status !== lastStatus;
            lastStatus = r.status;
            const when = demandWhen(ipo);
            return (
              <React.Fragment key={ipo.id}>
                {header && (
                  <div className="flex items-center gap-2 px-4 sm:px-5 py-2 bg-panel-2/60 border-y border-line first:border-t-0">
                    <span className={`w-2 h-2 rounded-full ${st.dot}`} />
                    <span className="text-xs font-semibold text-ink">{st.label}</span>
                    <span className="text-[11px] text-subtle tabular-nums">{rows.filter((x) => x.status === r.status).length}</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onOpen?.(ipo)}
                  className="group relative w-full text-left grid grid-cols-[1fr_auto] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1.6fr)_96px_120px] items-center gap-x-4 gap-y-2.5 px-4 sm:px-5 py-3.5 border-b border-line last:border-b-0 hover:bg-panel-2/60 transition-colors cursor-pointer"
                >
                  <span aria-hidden="true" className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full opacity-0 group-hover:opacity-100 transition-opacity" style={{ background: `rgb(${st.glow})` }} />
                  {/* Company */}
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="rounded-xl ring-1 ring-line bg-panel p-0.5 shrink-0">
                      <CompanyAvatar name={ipo.company} logoUrl={ipo.logoUrl} size={34} website={ipo.website} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-ink truncate group-hover:text-brand transition-colors">{ipo.company}</p>
                      <div className="flex items-center gap-1.5 mt-1 min-w-0">
                        <span className={`inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full ring-1 whitespace-nowrap ${st.chip}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />{st.label}
                        </span>
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full ring-1 ring-line text-muted whitespace-nowrap">{ipo.type === "SME" ? "SME" : "Mainboard"}</span>
                        {when && <span className="hidden sm:inline text-[11px] text-subtle truncate">{when}</span>}
                      </div>
                    </div>
                  </div>

                  {/* Value (mobile: right of name) */}
                  <div className="text-right lg:hidden">
                    <p className={`text-sm font-semibold tabular-nums ${neg ? "text-down" : r.pct > 0 ? "text-up" : "text-muted"}`}>{sign(r.pct)}{Math.abs(r.pct).toFixed(1)}%</p>
                    <p className="text-[11px] text-muted tabular-nums">{sign(ipo.marketDemand.value)}₹{formatDecimal(Math.abs(ipo.marketDemand.value))}</p>
                  </div>

                  {/* Bar */}
                  <div className="col-span-2 lg:col-span-1 min-w-0">
                    <div className="relative h-3 rounded-full bg-panel-2 ring-1 ring-line overflow-hidden">
                      <div
                        className={`absolute inset-y-0 left-0 rounded-full bg-gradient-to-r ${neg ? "from-rose-600 to-rose-400" : st.bar} transition-[width] duration-700 ease-out`}
                        style={{ width: `${width}%`, boxShadow: `0 0 12px rgb(${neg ? "244 63 94" : st.glow} / 0.35)` }}
                      />
                    </div>
                    {ipo.priceMax ? (
                      <p className="text-[10px] text-subtle mt-1 tabular-nums">Issue ₹{formatDecimal(ipo.priceMax)}{ipo.marketDemand.estListing != null ? <> → est. listing ₹{formatDecimal(ipo.marketDemand.estListing)}</> : null}{ipo.marketDemand.lotProfit != null ? <> · est. profit <span className={ipo.marketDemand.lotProfit > 0 ? "text-up" : ipo.marketDemand.lotProfit < 0 ? "text-down" : ""}>{ipo.marketDemand.lotProfit > 0 ? "+" : ""}{rupee(ipo.marketDemand.lotProfit)}</span> / lot</> : null}</p>
                    ) : null}
                  </div>

                  {/* Updated */}
                  <div className="hidden lg:block text-center text-[11px] text-subtle tabular-nums">{mdTime(ipo.marketDemand.at)} IST</div>

                  {/* Value (desktop) */}
                  <div className="hidden lg:block text-right">
                    <p className={`font-display text-base font-semibold tabular-nums ${neg ? "text-down" : r.pct > 0 ? "text-up" : "text-muted"}`}>{sign(r.pct)}{Math.abs(r.pct).toFixed(2)}%</p>
                    <p className="text-xs text-muted tabular-nums">{sign(ipo.marketDemand.value)}₹{formatDecimal(Math.abs(ipo.marketDemand.value))} / share</p>
                    {ipo.marketDemand.lotProfit != null && <p className="text-[11px] text-subtle tabular-nums">est. {sign(ipo.marketDemand.lotProfit)}{rupee(Math.abs(ipo.marketDemand.lotProfit))} / lot</p>}
                  </div>
                </button>
              </React.Fragment>
            );
          })}
        </div>
      )}

      <p className="text-[11px] text-subtle px-1">Market demand is an unofficial, indicative estimate of investor interest before listing. Est. listing = issue price + Market Demand; est. profit = Market Demand × shares in one lot. These are estimates, not exchange prices or guarantees, and can change quickly. Not investment advice.</p>
    </div>
  );
});




/* =====================================================================
   SUBSCRIPTION DETAILS & ALLOTMENT PROBABILITY ENGINE
===================================================================== */
function SubscriptionDetailsList({ ipo, dark }) {
  const now = new Date();
  const status = getComputedStatus(ipo, now);
  const todayIst = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  const isAfterCutoff = todayIst.getHours() >= 17;
  // Odds are "final" once bidding has effectively ended: the IPO is no longer
  // Open, or we're on/after its close date past the 5 PM IST cutoff. Derived
  // from the actual close date (not a hardcoded "Day 3"), so it is correct for
  // IPOs of any bidding length. Before that we still SHOW live estimated odds.
  const todayKey = (() => { const p = istYmdParts(now); return p.y * 10000 + p.m * 100 + p.d; })();
  const closeKey = ipo.close ? Number(String(ipo.close).slice(0, 10).replace(/-/g, "")) : null;
  const onOrAfterClose = closeKey != null && todayKey >= closeKey;
  const showFinalOdds = status !== "Open" || (onOrAfterClose && isAfterCutoff);

  if (status === "Upcoming") {
    return (
      <div className="bg-slate-50/50 dark:bg-white/[0.015] rounded-3xl p-6 border border-line shadow-inner text-sm text-center py-8">
        <div className="text-slate-400 dark:text-slate-550 mb-2 flex justify-center">
          <svg className="w-8 h-8 opacity-65" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <p className="text-slate-500 dark:text-slate-400 font-semibold text-xs">Subscription Metrics</p>
        <p className="text-slate-400 dark:text-slate-500 text-xs mt-1.5 font-medium">
          Subscription data will be available once the IPO opens for bidding.
        </p>
      </div>
    );
  }

  if (!ipo.sub) {
    return (
      <div className="bg-slate-50/50 dark:bg-white/[0.015] rounded-3xl p-6 border border-line shadow-inner text-sm text-center py-8">
        <p className="text-slate-500 dark:text-slate-400 font-semibold text-xs">Subscription Metrics</p>
        <p className="text-slate-400 dark:text-slate-500 text-xs mt-1.5 font-medium italic">
          Subscription data not available yet.
        </p>
      </div>
    );
  }

  // Once the registrar's Basis of Allotment is out, its "times subscribed"
  // (valid bids only) is the official final figure — prefer it.
  const boa = ipo.allotmentBasis?.categories || {};
  const boaTimes = (k) => (boa[k]?.times > 0 ? boa[k].times : undefined);
  const s = {
    ...ipo.sub,
    ...(boaTimes("qib") ? { qib: boaTimes("qib") } : {}),
    ...(boaTimes("nii") ? { hni: boaTimes("nii"), nii: boaTimes("nii") } : {}),
    ...(boaTimes("snii") ? { snii: boaTimes("snii") } : {}),
    ...(boaTimes("bnii") ? { bnii: boaTimes("bnii") } : {}),
    ...(boaTimes("retail") ? { retail: boaTimes("retail") } : {}),
    ...(boaTimes("employee") ? { employee: boaTimes("employee") } : {}),
  };
  const isSME = ipo.type === "SME";

  // Helper to format values
  const formatSub = (v) => (v == null ? "—" : `${Number(v).toFixed(2)}×`);

  const renderCategoryLine = (label, sharesSub, appsSub) => {
    const isLotteryCategory = ["Retail", "sHNI", "sNII", "bHNI", "bNII", "Employee", "Shareholder", "Policyholder"].includes(label);

    if (!isLotteryCategory) {
      // For Overall, QIB, NII: show share subscription only
      return (
        <div key={label} className="flex justify-between items-center py-2.5 border-b border-line last:border-0">
          <span className="text-slate-500 dark:text-slate-400 font-semibold text-xs">{label}</span>
          <span className="font-mono font-bold text-slate-855 dark:text-white text-sm">{formatSub(sharesSub)}</span>
        </div>
      );
    }

    const hasShares = sharesSub != null && !Number.isNaN(Number(sharesSub));
    const chance = allotmentChance(ipo, label, sharesSub);
    const hasApps = !!chance;

    if (!hasShares && !hasApps) {
      return (
        <div key={label} className="flex flex-col sm:flex-row sm:justify-between sm:items-center py-2.5 border-b border-line last:border-0 gap-1">
          <span className="text-slate-500 dark:text-slate-400 font-semibold text-xs">{label}</span>
          <div className="flex flex-wrap items-center sm:justify-end gap-2 text-right">
            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25">
              Pending
            </span>
            <span className="text-[11px] text-slate-400 dark:text-slate-550 font-medium italic">
              Subscription data not available yet.
            </span>
          </div>
        </div>
      );
    }

    return (
      <div key={label} className="flex flex-col sm:flex-row sm:justify-between sm:items-center py-2.5 border-b border-line last:border-0 gap-1">
        <span className="text-slate-500 dark:text-slate-400 font-semibold text-xs">{label}</span>
        <div className="flex flex-wrap items-center sm:justify-end gap-1.5 text-right">
          {hasShares && (
            <span className="font-mono font-bold text-slate-855 dark:text-white text-sm">
              {formatSub(sharesSub)}
            </span>
          )}
          {chance && (
            <>
              <span className="text-slate-300 dark:text-white/10 select-none hidden sm:inline">•</span>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium" title="Application-wise subscription">
                {chance.final ? "" : "≈"}{fmtOdds(chance.appsX)}× apps
              </span>
              <span className="text-slate-300 dark:text-white/10 select-none hidden sm:inline">•</span>
              <span className="font-mono font-bold text-sm text-emerald-600 dark:text-emerald-400" title={chance.detail}>
                {chance.text}
              </span>
              {!chance.final && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/25" title={chance.detail}>
                  Est.
                </span>
              )}
              {chance.final && (
                <span className="basis-full text-[11px] text-slate-400 dark:text-slate-500 font-medium">{chance.detail}</span>
              )}
            </>
          )}
          {!showFinalOdds && (
            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
              Live
            </span>
          )}
        </div>
      </div>
    );
  };

  const lines = [];

  // 1. Overall
  lines.push(renderCategoryLine("Overall", s.overall));

  // 2. QIB
  lines.push(renderCategoryLine("QIB", s.qib));

  // 3. NII
  const niiShares = s.hni || s.nii;
  lines.push(renderCategoryLine("NII", niiShares));

  // 4. Retail
  lines.push(renderCategoryLine("Retail", s.retail, s.retail_apps));

  if (!isSME || s.snii != null || s.bnii != null) {
    // 5. sNII
    lines.push(renderCategoryLine("sNII", s.snii, s.shni_apps || s.snii_apps));

    // 6. bNII
    lines.push(renderCategoryLine("bNII", s.bnii, s.bhni_apps || s.bnii_apps));
  }

  // 7. Employee (if applicable)
  if (s.employee !== undefined && s.employee !== null) {
    lines.push(renderCategoryLine("Employee", s.employee, s.employee_apps));
  }

  // 8. Shareholder (if applicable)
  if (s.shareholder !== undefined && s.shareholder !== null) {
    lines.push(renderCategoryLine("Shareholder", s.shareholder, s.shareholder_apps));
  }

  // 8.5. Policyholder (if applicable)
  if (s.policyholder !== undefined && s.policyholder !== null) {
    lines.push(renderCategoryLine("Policyholder", s.policyholder, s.policyholder_apps));
  }

  return (
    <div className="bg-slate-50/50 dark:bg-white/[0.015] rounded-3xl p-5 border border-line shadow-inner space-y-0.5 text-sm">
      {lines}
    </div>
  );
}

/* =====================================================================
   IPO ALLOTMENT TAB
===================================================================== */
function getRegistrarUrl(name) {
  if (!name) return null;
  const n = name.toLowerCase();
  if (n.includes("link intime") || n.includes("intime india") || n.includes("mufg intime") || n.includes("mufg")) {
    return "https://in.mpms.mufg.com/Initial_Offer/public-issues.html";
  }
  if (n.includes("kfin") || n.includes("karvy")) {
    return "https://ipostatus.kfintech.com/";
  }
  if (n.includes("bigshare")) {
    return "https://ipo.bigshareonline.com/IPO_Status.html";
  }
  if (n.includes("skyline")) {
    return "https://www.skylinerta.com/ipo.php";
  }
  if (n.includes("cameo")) {
    return "https://ipo.cameoindia.com/";
  }
  if (n.includes("maashitla")) {
    return "https://maashitla.com/allotment-status/public-issues";
  }
  if (n.includes("purva")) {
    return "https://www.purvashare.com/queries/";
  }
  if (n.includes("adroit")) {
    return "https://www.adroitcorporate.com/IpoStatus.aspx";
  }
  if (n.includes("beetal")) {
    return "http://www.beetalfinancial.com/ipo-status";
  }
  return null;
}

/* =====================================================================
   FAMILY PAN & MULTI-ALLOTMENT ENGINE
===================================================================== */
function useFamilyPans() {
  const { user, updatePans } = useAuth();
  const signedIn = !!user?.email;
  const GUEST_KEY = "calmcapital_family_pans_guest";
  const readGuest = () => {
    try {
      const v = JSON.parse(localStorage.getItem(GUEST_KEY) || "[]");
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  };

  // Signed in: the list IS the account's list (auth keeps it in step with this
  // device's storage, other tabs and the cloud). No local copy, so a reload or
  // a second tab can never push an older list as if it were an edit.
  const [guestPans, setGuestPans] = useState(readGuest);
  useEffect(() => {
    if (!signedIn) setGuestPans(readGuest());
  }, [signedIn]);
  const pans = signedIn ? (Array.isArray(user.savedPans) ? user.savedPans : []) : guestPans;

  const [masked, setMasked] = useState(true);

  // Every edit starts from the stored list (not this render's copy).
  const mutate = (fn) => {
    if (signedIn) {
      updatePans(fn);
      return;
    }
    const next = fn(readGuest());
    try { localStorage.setItem(GUEST_KEY, JSON.stringify(next)); } catch (e) { console.error(e); }
    setGuestPans(next);
  };

  const addPan = (item) => {
    const cleanPan = item.pan.trim().toUpperCase();
    const cleanName = item.name ? item.name.trim() : "";
    const cleanLabel = item.label || "Self";
    mutate((prev) => [
      ...prev,
      {
        id: "pan-" + (globalThis.crypto?.randomUUID?.() || Date.now() + "-" + Math.random().toString(36).slice(2, 8)),
        label: cleanLabel,
        name: cleanName,
        pan: cleanPan,
        boid: item.boid ? item.boid.trim() : ""
      },
    ]);
  };

  const updatePan = (id, updated) => {
    const cleanPan = (updated.pan || "").trim().toUpperCase();
    const cleanName = (updated.name || "").trim();
    const cleanLabel = updated.label || "Self";

    mutate((prev) =>
      prev.map((p) =>
        p.id === id
          ? { ...p, ...updated, pan: cleanPan, name: cleanName, label: cleanLabel }
          : p
      )
    );
  };

  const deletePan = (id) => {
    mutate((prev) => prev.filter((p) => p.id !== id));
  };

  const clearAllPans = () => {
    mutate(() => []);
  };

  return {
    pans,
    addPan,
    updatePan,
    deletePan,
    clearAllPans,
    masked,
    setMasked,
  };
}

function useFamilyAllotments() {
  const { user, syncAllotmentsToAccount } = useAuth();

  const [allotments, setAllotments] = useState(() => {
    try {
      const userSession = localStorage.getItem("calmcapital_user_session");
      if (userSession) {
        const u = JSON.parse(userSession);
        if (u && u.authProvider === "google" && u.email) {
          // A signed-in account's own (possibly empty) results are authoritative.
          return u.savedAllotments && typeof u.savedAllotments === "object" ? u.savedAllotments : {};
        }
      }
      const guest = localStorage.getItem("calmcapital_family_allotments_guest");
      return guest ? JSON.parse(guest) : {};
    } catch {
      return {};
    }
  });

  const activeUserEmailRef = useRef(user?.email || null);
  const lastUserAllotmentsRef = useRef(null);
  const skipPersistRef = useRef(false);

  useEffect(() => {
    const nextEmail = user?.email ? user.email.toLowerCase() : null;
    const accountChanged = activeUserEmailRef.current !== nextEmail;
    activeUserEmailRef.current = nextEmail;

    if (accountChanged) {
      skipPersistRef.current = true; // see useFamilyPans: never persist the old owner's data
      if (user) {
        const accountAllotments = user.savedAllotments || {};
        lastUserAllotmentsRef.current = JSON.stringify(accountAllotments);
        setAllotments(accountAllotments);
      } else {
        lastUserAllotmentsRef.current = null;
        try {
          const guest = localStorage.getItem("calmcapital_family_allotments_guest");
          setAllotments(guest ? JSON.parse(guest) : {});
        } catch {
          setAllotments({});
        }
      }
      return;
    }

    if (user && user.savedAllotments) {
      const userAllotmentsJson = JSON.stringify(user.savedAllotments);
      if (lastUserAllotmentsRef.current === userAllotmentsJson) return;
      lastUserAllotmentsRef.current = userAllotmentsJson;
      setAllotments(user.savedAllotments);
    }
  }, [user?.email, user?.savedAllotments]);

  const lastSyncedAllotmentsRef = useRef(null);
  useEffect(() => {
    if (skipPersistRef.current) { skipPersistRef.current = false; return; }
    try {
      const allotmentsJson = JSON.stringify(allotments);
      if (user?.email) {
        localStorage.setItem(`calmcapital_family_allotments_${user.email.toLowerCase()}`, allotmentsJson);
        if (lastSyncedAllotmentsRef.current !== allotmentsJson) {
          lastSyncedAllotmentsRef.current = allotmentsJson;
          syncAllotmentsToAccount(allotments);
        }
      } else {
        localStorage.setItem("calmcapital_family_allotments_guest", allotmentsJson);
      }
    } catch (e) {
      console.error(e);
    }
  }, [allotments, user?.email, syncAllotmentsToAccount]);

  const getOutcome = (ipoId, panId) => {
    if (!ipoId || !panId || !allotments[ipoId]) return { status: "Not Checked", lots: 0 };
    return allotments[ipoId][panId] || { status: "Not Checked", lots: 0 };
  };

  const setOutcome = (ipoId, panId, status, lots = 1, extra = {}) => {
    if (!ipoId || !panId) return;
    setAllotments((prev) => {
      const ipoRecords = prev[ipoId] || {};
      const existing = ipoRecords[panId] || {};
      return {
        ...prev,
        [ipoId]: {
          ...ipoRecords,
          [panId]: {
            ...existing,
            status,
            lots: Number(lots) || (status === "Allotted" ? 1 : 0),
            updatedAt: new Date().toISOString(),
            ...extra,
          },
        },
      };
    });
  };

  return {
    allotments,
    getOutcome,
    setOutcome,
  };
}

function FamilyPanManagerModal({ isOpen, onClose, familyPans, dark }) {
  const { user, isLoggedIn, signOut, openAuthModal, refreshFromCloud } = useAuth();
  const [label, setLabel] = useState("Self");
  const [customLabel, setCustomLabel] = useState("");
  const [name, setName] = useState("");
  const [pan, setPan] = useState("");
  const [boid, setBoid] = useState("");
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState(null);

  // Refresh from cloud whenever modal is opened
  useEffect(() => {
    if (isOpen && isLoggedIn) {
      refreshFromCloud?.();
    }
  }, [isOpen, isLoggedIn, refreshFromCloud]);

  if (!isOpen) return null;

  const handleSave = (e) => {
    e.preventDefault();
    const cleanPan = pan.trim().toUpperCase();
    const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
    if (!panRegex.test(cleanPan)) {
      setError("Please enter a valid 10-character Indian PAN (e.g. ABCDE1234F)");
      return;
    }

    const finalLabel = label === "Custom" ? (customLabel.trim() || "Family") : label;

    if (editingId) {
      familyPans.updatePan(editingId, {
        label: finalLabel,
        name: name.trim(),
        pan: cleanPan,
        boid: boid.trim()
      });
      setEditingId(null);
    } else {
      familyPans.addPan({
        label: finalLabel,
        name: name.trim(),
        pan: cleanPan,
        boid: boid.trim()
      });
    }

    setPan("");
    setName("");
    setBoid("");
    setCustomLabel("");
    setError("");
  };

  const startEdit = (item) => {
    setEditingId(item.id);
    const standardLabels = ["Self", "Spouse", "Father", "Mother", "Brother", "Sister", "Child"];
    if (standardLabels.includes(item.label)) {
      setLabel(item.label);
      setCustomLabel("");
    } else {
      setLabel("Custom");
      setCustomLabel(item.label);
    }
    setName(item.name || "");
    setPan(item.pan || "");
    setBoid(item.boid || "");
    setError("");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setPan("");
    setName("");
    setBoid("");
    setCustomLabel("");
    setError("");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in" onClick={onClose}>
      <div 
        className="bg-white dark:bg-[#0E1726] border border-line rounded-3xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-6 border-b border-line flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#1c9bda]/10 text-[#1c9bda] dark:bg-[#1c9bda]/20 dark:text-[#52b1e4] flex items-center justify-center">
              <Users size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-850 dark:text-white tracking-tight">Family PAN Vault</h2>
                {isLoggedIn ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                    <CheckCircle size={10} /> Synced to Account
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400 text-[10px] font-bold">
                    Saved Locally (Guest)
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                Save family PANs securely to easily check allotment across all members.
              </p>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-all cursor-pointer border-0 bg-transparent"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* Optional Cloud Account Banner */}
          {isLoggedIn ? (
            <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300 min-w-0">
                <UserCheck size={16} className="shrink-0 text-emerald-500" />
                <span className="truncate">
                  Logged in as <strong>{user.name}</strong> ({user.email}) • PANs backed up
                </span>
              </div>
              <button 
                type="button" 
                onClick={signOut}
                className="text-[11px] font-bold text-rose-500 hover:underline shrink-0 cursor-pointer border-0 bg-transparent"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <div className="p-3.5 rounded-2xl bg-brand/10 border border-[#1c9bda]/25 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                <Sparkles size={16} className="text-[#1c9bda] shrink-0" />
                <span className="leading-snug">
                  <strong>Optional:</strong> Want to access your saved PANs on another device?
                </span>
              </div>
              <button
                type="button"
                onClick={() => openAuthModal("signin")}
                className="px-3.5 py-1.5 rounded-xl bg-[#1c9bda] hover:bg-[#1c9bda]/90 text-white text-[11px] font-bold shadow-sm shrink-0 cursor-pointer border-0"
              >
                Google Sign In
              </button>
            </div>
          )}

          {/* Add / Edit Form */}
          <form onSubmit={handleSave} className="p-4 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-line space-y-4">
            <h3 className="text-sm font-semibold flex items-center justify-between text-ink">
              <span>{editingId ? "Edit Family Member PAN" : "+ Add Family Member PAN"}</span>
              {editingId && (
                <button type="button" onClick={cancelEdit} className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer border-0 bg-transparent">
                  Cancel Edit
                </button>
              )}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">Relationship / Tag</label>
                <select
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="w-full bg-panel border border-line rounded-xl px-3 py-2 text-xs text-slate-800 dark:text-white outline-none"
                >
                  <option value="Self">Self (Primary)</option>
                  <option value="Spouse">Spouse</option>
                  <option value="Father">Father</option>
                  <option value="Mother">Mother</option>
                  <option value="Brother">Brother</option>
                  <option value="Sister">Sister</option>
                  <option value="Child">Child / HUF</option>
                  <option value="Custom">Custom Label...</option>
                </select>
              </div>

              {label === "Custom" && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">Custom Label</label>
                  <input
                    type="text"
                    value={customLabel}
                    onChange={(e) => setCustomLabel(e.target.value)}
                    placeholder="e.g. Grandma, Uncle"
                    className="w-full bg-panel border border-line rounded-xl px-3 py-2 text-xs text-slate-800 dark:text-white outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">Full Name (Optional)</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Ramesh Kumar"
                  className="w-full bg-panel border border-line rounded-xl px-3 py-2 text-xs text-slate-800 dark:text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  PAN Number <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  maxLength={10}
                  value={pan}
                  onChange={(e) => {
                    setPan(e.target.value.toUpperCase());
                    setError("");
                  }}
                  placeholder="ABCDE1234F"
                  className="w-full bg-panel border border-line rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-800 dark:text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  Demat / BOID (Optional)
                </label>
                <input
                  type="text"
                  maxLength={16}
                  value={boid}
                  onChange={(e) => setBoid(e.target.value)}
                  placeholder="16-digit Demat / BOID"
                  className="w-full bg-panel border border-line rounded-xl px-3 py-2 text-xs font-mono text-slate-800 dark:text-white outline-none"
                />
              </div>
            </div>

            {error && (
              <p className="text-[11px] text-rose-500 font-bold">{error}</p>
            )}

            <button
              type="submit"
              className="w-full bg-[#1c9bda] hover:bg-[#1c9bda]/90 text-white text-xs font-bold py-2.5 px-4 rounded-xl flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer border-0"
            >
              {editingId ? "Update Family PAN" : "+ Add to Family Vault"}
            </button>
          </form>

          {/* Current Saved Profiles */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink">
                Saved Family Profiles ({familyPans.pans.length})
              </h3>
              {familyPans.pans.length > 0 && (
                <button
                  type="button"
                  onClick={familyPans.clearAllPans}
                  className="text-[11px] text-rose-500 hover:underline cursor-pointer border-0 bg-transparent"
                >
                  Clear All
                </button>
              )}
            </div>

            {familyPans.pans.length === 0 ? (
              <div className="p-8 text-center border border-dashed border-line rounded-2xl space-y-2 bg-slate-50/50 dark:bg-white/[0.01]">
                <Users size={28} className="mx-auto text-slate-400" />
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">No PANs Saved Yet</p>
                <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
                  Use the form above to add your PAN and family member PANs (Self, Mother, Father, Spouse).
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {familyPans.pans.map((p) => (
                  <div
                    key={p.id}
                    className="p-3.5 rounded-xl border border-line bg-slate-50/50 dark:bg-white/[0.01] flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-xl bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center shrink-0">
                        {p.label ? p.label.slice(0, 2).toUpperCase() : "FA"}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-850 dark:text-white">{p.label}</span>
                          {p.name && <span className="text-[11px] text-slate-400 font-medium">({p.name})</span>}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="font-mono text-[11px] font-bold text-slate-600 dark:text-slate-300">
                            {p.pan}
                          </span>
                          {p.boid && (
                            <span className="text-[10px] text-slate-400 font-mono">
                              BOID: {p.boid}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title="Edit"
                        onClick={() => startEdit(p)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer border-0 bg-transparent"
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        type="button"
                        title="Delete"
                        onClick={() => familyPans.deletePan(p.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer border-0 bg-transparent"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 px-6 border-t border-line bg-slate-50/50 dark:bg-white/[0.01] flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
            <ShieldCheck size={14} className="text-emerald-500 shrink-0" />
            <span>Private & stored locally in your browser. No login required.</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/15 text-slate-700 dark:text-white text-xs font-bold transition-all cursor-pointer border-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

function MultiPanAllotmentModal({ ipo, onClose, familyPans, familyAllotments, onOpenPanManager, dark }) {
  const [copiedId, setCopiedId] = useState(null);
  const [showMasked, setShowMasked] = useState(true);
  const [checking, setChecking] = useState(false);
  const [checkMessage, setCheckMessage] = useState(null);
  const [lastCheckedTime, setLastCheckedTime] = useState(null);

  const regLower = (ipo?.registrar || "").toLowerCase();
  const isKfin = regLower.includes("kfin");
  const isLinkIntime = regLower.includes("link intime") || regLower.includes("intime india") || regLower.includes("mufg");
  const isBigshare = regLower.includes("bigshare");
  const isMaashitla = regLower.includes("maashitla");

  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaImage, setCaptchaImage] = useState("");
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [showCaptchaInput, setShowCaptchaInput] = useState(isBigshare);

  const registrarUrl = getRegistrarUrl(ipo?.registrar) || "https://www.bseindia.com/investors/appli_check.aspx";

  const handleCopy = (id, text) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text);
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const fetchBigshareCaptcha = async () => {
    setCaptchaLoading(true);
    try {
      const res = await fetch("/api/check-allotment?registrar=bigshare");
      const data = await res.json();
      if (data && data.success && data.image) {
        setCaptchaImage(data.image);
        setCaptchaToken(data.token);
        setShowCaptchaInput(true);
      }
    } catch (e) {
      console.error("Failed to load captcha:", e);
    } finally {
      setCaptchaLoading(false);
    }
  };

  useEffect(() => {
    if (isBigshare) {
      fetchBigshareCaptcha();
    }
  }, [ipo?.id, isBigshare]);

  if (!ipo) return null;

  const pansList = familyPans?.pans || [];

  const currentOutcomes = pansList.map((p) => {
    const outcome = familyAllotments?.getOutcome?.(ipo.id, p.id) || { status: "Not Checked", lots: 0 };
    return {
      pan: p,
      outcome
    };
  });

  const totalAllottedLots = currentOutcomes
    .filter(o => o.outcome?.status === "Allotted")
    .reduce((sum, o) => sum + (Number(o.outcome?.lots) || 1), 0);
  const totalApplied = currentOutcomes.filter(o => o.outcome?.status === "Allotted" || o.outcome?.status === "Not Allotted").length;
  // Actual listing-day gain per lot once listed (no pre-listing estimates).
  const estimatedProfitPerLot = listingProfitLossPerLot(ipo) || 0;
  const totalEstProfit = totalAllottedLots * estimatedProfitPerLot;

  const handleLiveBatchCheck = async () => {
    if (pansList.length === 0) return;
    if (isBigshare && !captchaAnswer.trim()) {
      setCheckMessage({ type: "error", text: "Please enter the registrar captcha code above first." });
      return;
    }

    setChecking(true);
    setCheckMessage(null);

    try {
      // Signed in: send the ID token so PANs from this account's own vault
      // come back unmasked (everyone else's details are masked server-side).
      const idToken = await getFirebaseIdToken().catch(() => null);
      const res = await fetch("/api/check-allotment", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}) },
        body: JSON.stringify({
          ipoId: ipo.id,
          company: ipo.company,
          registrar: ipo.registrar,
          lotSize: ipo.lot || ipo.lotSize || 1,
          pans: pansList,
          captchaToken,
          captchaAnswer: captchaAnswer.trim()
        })
      });

      const data = await res.json();

      if (data.needsCaptcha) {
        setCaptchaImage(data.captchaImage);
        setCaptchaToken(data.captchaToken);
        setShowCaptchaInput(true);
        setCheckMessage({ type: "error", text: data.captchaError || "Please enter the captcha shown above." });
        setChecking(false);
        return;
      }

      if (data && data.results && Array.isArray(data.results)) {
        data.results.forEach((r) => {
          familyAllotments?.setOutcome?.(ipo.id, r.id, r.status, r.lotsAllotted || 0, {
            sharesApplied: r.sharesApplied,
            sharesAllotted: r.sharesAllotted,
            appNo: r.appNo,
            applicantName: r.applicantName,
            message: r.message,
            liveVerified: r.liveVerified
          });
        });

        const allottedCount = data.summary?.allottedCount || 0;
        const notAllottedCount = data.summary?.notAllottedCount || 0;
        const notAppliedCount = data.summary?.notAppliedCount || 0;
        const notAnnouncedCount = data.summary?.notAnnouncedCount || 0;

        setLastCheckedTime(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));

        if (data.summary?.allotmentNotOut || notAnnouncedCount === data.results.length) {
          setCheckMessage({
            type: "info",
            text: `Allotment Not Released: ${ipo.registrar || "The registrar"} has not published the allotment for ${ipo.company} yet. Please check back once announced.`
          });
        } else if (data.unsupportedRegistrar) {
          setCheckMessage({
            type: "info",
            text: `Automated live check is not available for ${ipo.registrar || "this registrar"}. Please verify on official registrar portal below.`
          });
        } else {
          setCheckMessage({
            type: "success",
            text: `Verified ${data.results.length} PANs via ${ipo.registrar || "Registrar"}: ${allottedCount} Allotted, ${notAllottedCount} Not Allotted, ${notAppliedCount} Did Not Apply${notAnnouncedCount > 0 ? `, ${notAnnouncedCount} Pending Release` : ""}.`
          });
        }
      } else {
        setCheckMessage({ type: "error", text: data.error || "Could not retrieve status from registrar." });
      }
    } catch (err) {
      console.error("Live batch check error:", err);
      setCheckMessage({ type: "error", text: "Network error querying registrar. Please try again." });
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in" onClick={onClose}>
      <div 
        className="bg-white dark:bg-[#0E1726] border border-line rounded-3xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-6 border-b border-line flex items-start justify-between gap-4 min-w-0">
          <div className="flex items-center gap-3.5 min-w-0 flex-1">
            <CompanyAvatar name={ipo.company} logoUrl={ipo.logoUrl} size={46} website={ipo.website} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-slate-850 dark:text-white tracking-tight break-words" title={ipo.company}>{ipo.company}</h2>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                  {ipo.type || "Mainboard"}
                </span>
              </div>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                Registrar: <strong className="text-slate-700 dark:text-slate-300 font-semibold">{ipo.registrar || "TBA"}</strong>
                {ipo.allotment && <span> • Allotment: <strong className="text-slate-700 dark:text-slate-300 font-semibold">{formatDate(ipo.allotment)}</strong></span>}
              </p>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-all cursor-pointer border-0 bg-transparent"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* If No Saved PANs: Clean Empty State with Add CTA */}
          {pansList.length === 0 ? (
            <div className="py-10 px-6 text-center space-y-3.5 bg-slate-50/50 dark:bg-white/[0.015] border border-dashed border-line rounded-3xl">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#1c9bda]/10 text-[#1c9bda] flex items-center justify-center">
                <Users size={28} />
              </div>
              <div className="space-y-1 max-w-sm mx-auto">
                <h3 className="text-sm font-bold text-slate-850 dark:text-white">
                  No Family PANs Saved Yet
                </h3>
                <p className="text-xs text-slate-400 dark:text-slate-500 leading-relaxed">
                  Save your PAN card and family members (Self, Mother, Father, Spouse) to check and track all allotments in one place.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenPanManager}
                className="inline-flex items-center gap-1.5 bg-[#1c9bda] hover:bg-[#1c9bda]/90 text-white text-xs font-bold py-2.5 px-5 rounded-xl shadow-md transition-all cursor-pointer border-0"
              >
                <PlusCircle size={15} />
                <span>+ Add Family PANs</span>
              </button>
            </div>
          ) : (
            <>
              {/* Primary Automated Batch Check Section */}
              <div className="space-y-3">
                {/* Bigshare Captcha Input (Only shown for Bigshare) */}
                {isBigshare && showCaptchaInput && (
                  <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                        <ShieldCheck size={14} />
                        Registrar Captcha (Solve once for all family members)
                      </span>
                      <button
                        type="button"
                        onClick={fetchBigshareCaptcha}
                        className="text-[11px] font-bold text-[#1c9bda] hover:underline flex items-center gap-1 cursor-pointer border-0 bg-transparent"
                      >
                        <RefreshCw size={12} className={captchaLoading ? "animate-spin" : ""} />
                        Refresh Code
                      </button>
                    </div>
                    <div className="flex items-center gap-3">
                      {captchaImage ? (
                        <img src={captchaImage} alt="Bigshare Captcha" className="h-10 rounded-xl border border-line shadow-sm" />
                      ) : (
                        <div className="h-10 w-28 rounded-xl bg-slate-200 dark:bg-white/10 animate-pulse" />
                      )}
                      <input
                        type="text"
                        placeholder="Enter Code"
                        value={captchaAnswer}
                        onChange={(e) => setCaptchaAnswer(e.target.value)}
                        className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-panel text-xs font-mono font-bold w-36 focus:outline-none focus:border-[#1c9bda]"
                        maxLength={6}
                      />
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Type code to check all PANs
                      </span>
                    </div>
                  </div>
                )}

                {/* Primary Automated Action Button */}
                <button
                  type="button"
                  disabled={checking || (isBigshare && !captchaAnswer.trim())}
                  onClick={handleLiveBatchCheck}
                  className={`w-full py-3.5 px-6 rounded-2xl text-white font-bold text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer border-0 ${
                    checking || (isBigshare && !captchaAnswer.trim())
                      ? "bg-slate-400 dark:bg-slate-700 cursor-not-allowed"
                      : "bg-brand hover:bg-brand/90 active:scale-[0.99]"
                  }`}
                >
                  {checking ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      <span>Verifying Allotment with {ipo.registrar || "Registrar"}...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={18} />
                      <span>Check Allotment For All ({pansList.length}) Saved PANs</span>
                    </>
                  )}
                </button>

                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-1">
                  <span>
                    {isKfin ? "Direct live KFintech query • 0 Captcha • 100% Accurate" :
                     isLinkIntime ? "Direct live Link Intime query • 0 Captcha • 100% Accurate" :
                     isMaashitla ? "Direct live Maashitla query • 0 Captcha • 100% Accurate" :
                     isBigshare ? "Official Bigshare Live query with 1-click batch verification" :
                     "Automated registrar verification"}
                  </span>
                  {lastCheckedTime && (
                    <span className="text-emerald-500 font-bold flex items-center gap-1">
                      <Check size={13} /> Checked at {lastCheckedTime}
                    </span>
                  )}
                </div>

                {checkMessage && (
                  <div className={`p-3 rounded-xl text-xs font-medium ${
                    checkMessage.type === "error"
                      ? "bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20"
                      : checkMessage.type === "info"
                      ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25"
                      : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                  }`}>
                    {checkMessage.text}
                  </div>
                )}
              </div>

              {/* Quick Metrics Bar */}
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-line text-center">
                  <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500 block">Applications Checked</span>
                  <span className="text-lg font-black text-slate-800 dark:text-white mt-0.5 block">{totalApplied}</span>
                </div>
                <div className="p-3.5 rounded-2xl bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20 text-center">
                  <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 block">Lots Allotted</span>
                  <span className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-0.5 block">{totalAllottedLots}</span>
                </div>
                <div className="p-3.5 rounded-2xl bg-blue-500/5 dark:bg-blue-500/10 border border-blue-500/20 text-center">
                  <span className="text-[11px] font-bold text-[#1c9bda] dark:text-[#52b1e4] block">Listing Gain</span>
                  <span className="text-lg font-black text-slate-800 dark:text-white mt-0.5 block">
                    {totalEstProfit !== 0 ? `${totalEstProfit > 0 ? "+" : "-"}${rupee(Math.abs(totalEstProfit))}` : "—"}
                  </span>
                </div>
              </div>

              {/* Family Members Allotment Results List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold flex items-center gap-1.5 text-ink">
                    <Users size={14} className="text-[#1c9bda]" />
                    Family Members ({pansList.length})
                  </h3>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setShowMasked(!showMasked)}
                      className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-850 dark:hover:text-white flex items-center gap-1 cursor-pointer border-0 bg-transparent"
                    >
                      {showMasked ? <Eye size={12} /> : <EyeOff size={12} />}
                      {showMasked ? "Reveal PANs" : "Mask PANs"}
                    </button>
                    <button
                      type="button"
                      onClick={onOpenPanManager}
                      className="text-[11px] font-bold text-[#1c9bda] hover:underline cursor-pointer border-0 bg-transparent"
                    >
                      + Manage PANs
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {currentOutcomes.map(({ pan: p, outcome }) => {
                    const isCopied = copiedId === p.id;
                    const displayPan = showMasked 
                      ? p.pan.slice(0, 3) + "••••" + p.pan.slice(-2)
                      : p.pan;

                    const isAllotted = outcome.status === "Allotted";
                    const isNotAllotted = outcome.status === "Not Allotted";
                    const isNotApplied = outcome.status === "Not Applied" || outcome.status === "Did Not Apply";
                    const isNotAnnounced = outcome.status === "Not Announced" || outcome.status === "Pending Release";
                    const isNotChecked = !isAllotted && !isNotAllotted && !isNotApplied && !isNotAnnounced;
                    const lots = outcome.lots || 1;
                    const shares = outcome.sharesAllotted || (lots * (ipo.lot || ipo.lotSize || 1));
                    const gain = isAllotted ? lots * estimatedProfitPerLot : 0;

                    return (
                      <div 
                        key={p.id}
                        className={`p-4 rounded-2xl border transition-all ${
                          isAllotted
                            ? "border-emerald-500/30 bg-emerald-500/[0.04] dark:bg-emerald-500/[0.06]"
                            : isNotAllotted
                            ? "border-rose-500/20 bg-rose-500/[0.02] dark:bg-rose-500/[0.03]"
                            : isNotAnnounced
                            ? "border-amber-500/25 bg-amber-500/[0.03] dark:bg-amber-500/[0.04]"
                            : isNotApplied
                            ? "border-slate-200 dark:border-white/5 bg-slate-50/50 dark:bg-white/[0.015]"
                            : "border-line bg-slate-50/50 dark:bg-white/[0.015]"
                        } flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                      >
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-xs shrink-0 ${
                            isAllotted
                              ? "bg-emerald-500 text-white shadow-md shadow-emerald-500/20"
                              : isNotAllotted
                              ? "bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20"
                              : isNotAnnounced
                              ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25"
                              : isNotApplied
                              ? "bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-slate-400"
                              : "bg-[#1c9bda]/10 text-[#1c9bda] dark:bg-[#1c9bda]/20 dark:text-[#52b1e4]"
                          }`}>
                            {isAllotted ? "✓" : isNotAllotted ? "✕" : isNotAnnounced ? "⏳" : isNotApplied ? "—" : (p.label ? p.label.slice(0, 2).toUpperCase() : "FA")}
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-slate-850 dark:text-white">{p.label}</span>
                              {p.name && <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">({p.name})</span>}
                              <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-300 tracking-wider bg-white dark:bg-white/5 px-2 py-0.5 rounded-lg border border-line">
                                {displayPan}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopy(p.id, p.pan)}
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer border ${
                                  isCopied
                                    ? "bg-emerald-500 text-white border-emerald-500"
                                    : "bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 border-line hover:border-[#1c9bda]"
                                }`}
                              >
                                {isCopied ? <Check size={11} /> : <Copy size={11} />}
                                <span>{isCopied ? "Copied!" : "Copy"}</span>
                              </button>

                              {isAllotted && (
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                                  Allotted
                                </span>
                              )}
                              {isNotAllotted && (
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                                  Not allotted
                                </span>
                              )}
                              {isNotAnnounced && (
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                                  Not announced yet
                                </span>
                              )}
                              {isNotApplied && (
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-500/15 text-slate-600 dark:text-slate-400 border border-slate-500/30">
                                  Did not apply
                                </span>
                              )}
                              {isNotChecked && (
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-200 dark:bg-white/10 text-slate-400 border border-slate-300 dark:border-white/10">
                                  Not checked
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              {isAllotted && (
                                <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                                  ALLOTTED • {lots} Lot ({shares} Shares){gain !== 0 ? ` • ${gain > 0 ? "+" : "-"}${rupee(Math.abs(gain))} on listing day` : ""}
                                  {outcome.appNo && <span className="font-normal text-slate-400"> (App #{outcome.appNo})</span>}
                                </span>
                              )}
                              {isNotAllotted && (
                                <span className="text-rose-500 font-medium">
                                  NOT ALLOTTED • 0 Shares (Mandate released / refund in process)
                                </span>
                              )}
                              {isNotAnnounced && (
                                <span className="text-amber-600 dark:text-amber-400 font-medium">
                                  Not Announced Yet • {outcome.message || "Allotment data has not been published by registrar yet"}
                                </span>
                              )}
                              {isNotApplied && (
                                <span className="text-slate-400 font-medium">
                                  Did Not Apply • No application found on registrar for this PAN
                                </span>
                              )}
                              {isNotChecked && (
                                <span className="text-slate-400">
                                  {outcome.message || "Not checked yet • Click check button above or mark manually:"}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Outcome Manual Override Buttons */}
                        <div className="flex items-center gap-1.5 self-end sm:self-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-line">
                          <button
                            type="button"
                            title="Mark Allotted"
                            onClick={() => familyAllotments?.setOutcome?.(ipo.id, p.id, "Allotted", lots || 1)}
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                              isAllotted
                                ? "bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-600/20"
                                : "bg-panel text-slate-600 dark:text-slate-400 border-line hover:border-emerald-500 hover:text-emerald-500"
                            }`}
                          >
                            ✓ Allotted
                          </button>
                          <button
                            type="button"
                            title="Mark Not Allotted"
                            onClick={() => familyAllotments?.setOutcome?.(ipo.id, p.id, "Not Allotted", 0)}
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                              isNotAllotted
                                ? "bg-rose-600 text-white border-rose-600 shadow-md shadow-rose-600/20"
                                : "bg-panel text-slate-600 dark:text-slate-400 border-line hover:border-rose-500 hover:text-rose-500"
                            }`}
                          >
                            ✕ Not Allotted
                          </button>
                          <button
                            type="button"
                            title="Mark Did Not Apply"
                            onClick={() => familyAllotments?.setOutcome?.(ipo.id, p.id, "Not Applied", 0)}
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                              isNotApplied
                                ? "bg-slate-600 text-white border-slate-600"
                                : "bg-panel text-slate-400 border-line hover:border-slate-400"
                            }`}
                          >
                            Did Not Apply
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* Official Registrar Portal Link Footer */}
          <div className="pt-2 border-t border-line flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Need manual verification?</span>
            <a
              href={registrarUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#1c9bda] hover:underline font-bold flex items-center gap-1 no-underline"
            >
              <span>Open {ipo.registrar || "Registrar"} Portal</span>
              <ExternalLink size={12} />
            </a>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 px-6 border-t border-line bg-slate-50/50 dark:bg-white/[0.01] flex items-center justify-between">
          <p className="text-[11px] text-slate-400 dark:text-slate-500">
            Results are saved locally in your browser ledger.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[#1c9bda] hover:bg-[#1c9bda]/90 text-white text-xs font-bold transition-all cursor-pointer border-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

const AllotmentCard = React.memo(function AllotmentCard({ ipo, onOpen, dark, todayStr, onCheckFamilyAllotment, familyStats }) {
  const registrarUrl = getRegistrarUrl(ipo.registrar);
  // Show the registrar portal as soon as we know who it is — don't wait for allotment day.
  const isActivated = Boolean(registrarUrl);
  const status = getComputedStatus(ipo);
  
  const statusStyle = {
    Open:     { bg: "rgba(16,185,129,0.12)", color: "#10b981", border: "rgba(16,185,129,0.25)" },
    Closed:   { bg: "rgba(148,163,184,0.10)", color: "#64748b", border: "rgba(148,163,184,0.2)" },
    Upcoming: { bg: "rgba(240,162,2,0.12)",  color: "#d97706", border: "rgba(240,162,2,0.25)" },
    Listed:   { bg: "rgba(28,155,218,0.10)", color: BRAND.blue, border: "rgba(28,155,218,0.2)" },
  };
  const ss = statusStyle[status] || statusStyle.Closed;

  return (
    <Card3DTilt className="h-full" maxTilt={6} scale={1.015}>
      <a
        href={ipoPath(ipo.id)}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          onOpen?.(ipo);
        }}
        className="card-3d-luxury bg-panel border border-line rounded-2xl p-5 shadow-sm transition-all flex flex-col justify-between h-full cursor-pointer no-underline text-inherit overflow-hidden"
      >
        <div className="w-full min-w-0">
          <div className="flex items-start gap-3 w-full min-w-0">
            <CompanyAvatar name={ipo.company} logoUrl={ipo.logoUrl} size={42} website={ipo.website} />
          <div className="min-w-0 flex-1">
            <h3 className="font-bold text-slate-800 dark:text-white text-[15px] leading-snug line-clamp-2 break-words" title={ipo.company}>
              {ipo.company}
            </h3>
            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full" style={{ background: ss.bg, color: ss.color, border: `1px solid ${ss.border}` }}>
                {status}
              </span>
              {ipo.type === "SME" ? (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/25">
                  SME
                </span>
              ) : (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/25">
                  Mainboard
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-2 mt-4 pt-3 border-t border-line text-xs">
          <div>
            <span className="text-slate-400 dark:text-slate-500 block">Registrar</span>
            <span className="font-semibold text-slate-700 dark:text-slate-300 truncate block">{ipo.registrar || "To Be Announced"}</span>
          </div>
          <div>
            <span className="text-slate-400 dark:text-slate-500 block">Allotment Date</span>
            <span className="font-semibold text-slate-700 dark:text-slate-300 block">{formatDate(ipo.allotment)}</span>
          </div>
          <div className="col-span-2 mt-1">
            <span className="text-slate-400 dark:text-slate-500 block">Listing Date</span>
            <span className="font-semibold text-slate-700 dark:text-slate-300 block">{formatDate(ipo.listing)}</span>
          </div>
        </div>
      </div>

      <div className="mt-5 pt-3 border-t border-line space-y-2" onClick={(e) => e.stopPropagation()}>
        {familyStats && familyStats.allotted > 0 && (
          <div className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
            <span className="flex items-center gap-1"><Users size={11} /> Family Result:</span>
            <span>{familyStats.allotted} Lot{familyStats.allotted > 1 ? "s" : ""} Allotted</span>
          </div>
        )}
        {isActivated ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                window.open(registrarUrl, "_blank", "noopener,noreferrer");
              }}
              className="w-full bg-[#1c9bda] hover:bg-[#1c9bda]/90 text-white text-xs font-bold py-2 px-2 rounded-xl flex items-center justify-center gap-1 transition-colors cursor-pointer border-0 truncate"
              title="Open official registrar site"
            >
              <span className="truncate">Registrar Portal</span>
              <ExternalLink size={12} className="shrink-0" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onCheckFamilyAllotment?.(ipo);
              }}
              className="w-full bg-brand hover:bg-brand/90 text-white text-xs font-bold py-2 px-2 rounded-xl flex items-center justify-center gap-1 transition-all shadow-sm cursor-pointer border-0 truncate"
              title="Check all saved family PANs in one go"
            >
              <Users size={12} className="shrink-0" />
              <span className="truncate">Multi-PAN</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <button
              disabled
              type="button"
              className="w-full bg-slate-100 dark:bg-white/5 text-slate-405 dark:text-slate-605 text-xs font-bold py-2 px-4 rounded-xl flex items-center justify-center gap-1.5 cursor-not-allowed"
            >
              Check Allotment
              <ExternalLink size={13} />
            </button>
            <p className="text-[10px] text-slate-400 dark:text-slate-500 text-center italic leading-tight">
              Allotment link will appear once the registrar is announced.
            </p>
          </div>
        )}
      </div>
    </a>
  </Card3DTilt>
  );
});

const AllotmentTab = React.memo(function AllotmentTab({ query, onOpen, watchlist, dark, tick, familyPans, familyAllotments, onOpenPanManager, onCheckFamilyAllotment }) {
  const [filterType, setFilterType] = useState("Mainboard");
  
  const today = useMemo(() => new Date(), [tick]);
  const todayStr = useMemo(() => ymd(today), [today]);
  const d = (s) => new Date(s + "T00:00:00+05:30");
  
  const allIpos = useMemo(() => {
    return getLiveIPOS();
  }, [tick]);
  
  const filteredIpos = useMemo(() => {
    let result = allIpos.filter((ipo) => ipo.type === filterType);
    if (query.trim()) {
      const q = query.toLowerCase();
      result = result.filter(
        (ipo) =>
          ipo.company.toLowerCase().includes(q) ||
          (ipo.sector || "").toLowerCase().includes(q) ||
          ipo.name.toLowerCase().includes(q)
      );
    }
    return result;
  }, [allIpos, filterType, query]);

  const sections = useMemo(() => {
    const todayAllotments = [];
    const upcomingAllotments = [];
    const recentAllotments = [];
    
    const RECENT_ALLOTMENT_DAYS = 10;
    
    for (const ipo of filteredIpos) {
      if (!ipo.allotment) continue;
      
      if (ipo.allotment === todayStr) {
        todayAllotments.push(ipo);
      } else if (ipo.allotment > todayStr) {
        upcomingAllotments.push(ipo);
      } else {
        if (ipo.listing) {
          const listingDate = d(ipo.listing);
          const diffDays = (today - listingDate) / (1000 * 60 * 60 * 24);
          if (diffDays <= RECENT_ALLOTMENT_DAYS) {
            recentAllotments.push(ipo);
          }
        } else {
          recentAllotments.push(ipo);
        }
      }
    }
    
    todayAllotments.sort((a, b) => a.company.localeCompare(b.company));
    upcomingAllotments.sort((a, b) => a.allotment.localeCompare(b.allotment));
    recentAllotments.sort((a, b) => b.allotment.localeCompare(a.allotment));

    return {
      today: todayAllotments,
      upcoming: upcomingAllotments,
      recent: recentAllotments
    };
  }, [filteredIpos, todayStr]);

  const getFamilyIpoStats = (ipoId) => {
    if (!familyPans?.pans || !familyAllotments) return null;
    let allotted = 0;
    let applied = familyPans.pans.length;
    familyPans.pans.forEach((p) => {
      const outcome = familyAllotments.getOutcome(ipoId, p.id);
      if (outcome && outcome.status === "Allotted") {
        allotted += (outcome.lots || 1);
      }
    });
    return { applied, allotted };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-white tracking-tight">
            IPO Allotment Status — check all your PANs at once
          </h1>
          <p className="text-xs text-slate-550 dark:text-slate-400 mt-1">
            Save your family's PANs once and check every one in a single tap (MUFG Intime/Link Intime, KFin, Bigshare, Maashitla). Other registrars open on their official portal.
          </p>
        </div>

        {/* Mainboard | SME Toggle */}
        <div className="bg-slate-100 dark:bg-white/5 p-1 rounded-xl flex items-center border border-line self-start sm:self-auto">
          <button
            onClick={() => setFilterType("Mainboard")}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              filterType === "Mainboard"
                ? "bg-[#1c9bda] text-white shadow-sm"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-850 dark:hover:text-slate-200"
            }`}
          >
            Mainboard
          </button>
          <button
            onClick={() => setFilterType("SME")}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              filterType === "SME"
                ? "bg-[#1c9bda] text-white shadow-sm"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-850 dark:hover:text-slate-200"
            }`}
          >
            SME
          </button>
        </div>
      </div>

      {/* ── Family Multi-PAN Tracker Banner ── */}
      {familyPans && (
        <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-[#0B1F33] to-[#123B4A] dark:from-[#0E1726] dark:to-[#172338] border border-teal-500/20 text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-[#1C9BDA] to-[#14B8A6] flex items-center justify-center text-white shrink-0 shadow-md shadow-[#1C9BDA]/20">
              <Users size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-white tracking-tight">Family Multi-PAN Tracker</h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  {familyPans.pans.length} Family PAN{familyPans.pans.length === 1 ? "" : "s"} Saved
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5 max-w-xl leading-relaxed">
                Check all family allotments in 1 click without re-typing PAN numbers or getting blocked by captcha friction.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={onOpenPanManager}
              className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-all border border-white/15 cursor-pointer flex items-center gap-1.5 shadow-sm"
            >
              <CreditCard size={14} />
              Manage Family Vault
            </button>
          </div>
        </div>
      )}

      {/* ── Today's Allotments ── */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 pb-1.5 border-b border-line">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
          <h2 className="text-sm font-bold text-slate-850 dark:text-white tracking-tight">Today's Allotments</h2>
          <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400">
            {sections.today.length}
          </span>
        </div>
        {sections.today.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {sections.today.map((ipo) => (
              <AllotmentCard 
                key={ipo.id} 
                ipo={ipo} 
                onOpen={onOpen} 
                dark={dark} 
                todayStr={todayStr} 
                onCheckFamilyAllotment={onCheckFamilyAllotment}
                familyStats={getFamilyIpoStats(ipo.id)}
              />
            ))}
          </div>
        ) : (
          <div className="bg-slate-50/50 dark:bg-white/[0.01] border border-line rounded-2xl py-6 text-center">
            <p className="text-xs text-slate-400 dark:text-slate-500 italic">No allotments scheduled for today.</p>
          </div>
        )}
      </section>

      {/* ── Recent Allotments ── */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 pb-1.5 border-b border-line">
          <span className="w-2.5 h-2.5 rounded-full bg-slate-400 dark:bg-slate-600"></span>
          <h2 className="text-sm font-bold text-slate-850 dark:text-white tracking-tight">Recent Allotments</h2>
          <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400">
            {sections.recent.length}
          </span>
        </div>
        {sections.recent.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {sections.recent.map((ipo) => (
              <AllotmentCard 
                key={ipo.id} 
                ipo={ipo} 
                onOpen={onOpen} 
                dark={dark} 
                todayStr={todayStr} 
                onCheckFamilyAllotment={onCheckFamilyAllotment}
                familyStats={getFamilyIpoStats(ipo.id)}
              />
            ))}
          </div>
        ) : (
          <div className="bg-slate-50/50 dark:bg-white/[0.01] border border-line rounded-2xl py-6 text-center">
            <p className="text-xs text-slate-400 dark:text-slate-500 italic">No recent allotments found.</p>
          </div>
        )}
      </section>

      {/* ── Upcoming Allotments ── */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 pb-1.5 border-b border-line">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
          <h2 className="text-sm font-bold text-slate-850 dark:text-white tracking-tight">Upcoming Allotments</h2>
          <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400">
            {sections.upcoming.length}
          </span>
        </div>
        {sections.upcoming.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {sections.upcoming.map((ipo) => (
              <AllotmentCard 
                key={ipo.id} 
                ipo={ipo} 
                onOpen={onOpen} 
                dark={dark} 
                todayStr={todayStr} 
                onCheckFamilyAllotment={onCheckFamilyAllotment}
                familyStats={getFamilyIpoStats(ipo.id)}
              />
            ))}
          </div>
        ) : (
          <div className="bg-slate-50/50 dark:bg-white/[0.01] border border-line rounded-2xl py-6 text-center">
            <p className="text-xs text-slate-400 dark:text-slate-500 italic">No upcoming allotments scheduled.</p>
          </div>
        )}
      </section>

      {/* ── Allotment FAQ (same text as the FAQPage structured data) ── */}
      <section className="space-y-3" aria-labelledby="allotment-faq">
        <div className="flex items-center gap-2 pb-1.5 border-b border-line">
          <HelpCircle size={15} className="text-brand" />
          <h2 id="allotment-faq" className="text-sm font-bold text-slate-850 dark:text-white tracking-tight">IPO allotment — common questions</h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
          {ALLOTMENT_FAQS.map((f) => (
            <details key={f.question} className="group bg-panel border border-line rounded-2xl px-4 py-3 open:shadow-sm">
              <summary className="cursor-pointer list-none flex items-start justify-between gap-3 text-sm font-semibold text-ink">
                <span>{f.question}</span>
                <ChevronDown size={16} className="shrink-0 mt-0.5 text-muted transition-transform group-open:rotate-180" />
              </summary>
              <p className="mt-2 text-xs leading-relaxed text-muted">{f.answer}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
});

/* =====================================================================
   SUBSCRIPTIONS TAB
===================================================================== */
const SubscriptionsTab = React.memo(function SubscriptionsTab({ dark, query, tick }) {
  const [filterType, setFilterType] = useState(() => {
    try {
      return localStorage.getItem("calmcapital-subscriptions-filter") || "Mainboard";
    } catch {
      return "Mainboard";
    }
  });

  const handleFilterChange = (type) => {
    setFilterType(type);
    try {
      localStorage.setItem("calmcapital-subscriptions-filter", type);
    } catch { /* ignore */ }
  };

  const allIpos = useMemo(() => {
    return getLiveIPOS().filter((i) => (i.status || getComputedStatus(i)) !== "Upcoming");
  }, [tick]);

  const { mainboardCount, smeCount, displayedIpos } = useMemo(() => {
    let mbCount = 0;
    let sCount = 0;
    const q = (query || "").trim().toLowerCase();
    const matched = [];

    for (const i of allIpos) {
      if (i.type === "Mainboard") mbCount++;
      else if (i.type === "SME") sCount++;

      if (i.type === filterType) {
        if (!q || (i.company || i.name || "").toLowerCase().includes(q) || (i.sector || "").toLowerCase().includes(q)) {
          matched.push(i);
        }
      }
    }

    return {
      mainboardCount: mbCount,
      smeCount: sCount,
      displayedIpos: sortIposLogically(matched),
    };
  }, [allIpos, filterType, query]);

  const statusBadge = {
    Open:     { bg: dark ? "rgba(16,185,129,0.15)" : "rgba(16,185,129,0.1)", color: "#10b981", border: dark ? "1px solid rgba(16,185,129,0.25)" : "1px solid rgba(16,185,129,0.2)" },
    Closed:   { bg: dark ? "rgba(148,163,184,0.1)" : "rgba(148,163,184,0.08)", color: dark ? "#8EA1B7" : "#64748b", border: dark ? "1px solid rgba(148,163,184,0.2)" : "1px solid rgba(148,163,184,0.15)" },
    Upcoming: { bg: dark ? "rgba(240,162,2,0.12)" : "rgba(240,162,2,0.08)",  color: "#d97706", border: dark ? "1px solid rgba(240,162,2,0.25)" : "1px solid rgba(240,162,2,0.2)" },
    Listed:   { bg: dark ? "rgba(28,155,218,0.12)" : "rgba(28,155,218,0.08)", color: BRAND.blue, border: dark ? "1px solid rgba(28,155,218,0.25)" : "1px solid rgba(28,155,218,0.2)" },
  };

  const getIpoDay = (ipo) => getIpoBiddingDay(ipo);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-500/10 flex items-center justify-center text-teal-600 dark:text-teal-400">
            <LayoutGrid size={16} />
          </div>
          <h1 className="text-base font-extrabold text-[#0B1F33] dark:text-white tracking-tight">
            IPO Subscriptions &amp; Allotment Odds
          </h1>
        </div>

        {/* Mainboard | SME Toggle */}
        <div className="bg-panel-2 p-0.5 rounded-xl flex items-center border border-line self-start sm:self-auto">
          <button
            onClick={() => handleFilterChange("Mainboard")}
            className={`px-3.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
              filterType === "Mainboard"
                ? "bg-panel text-ink shadow-card ring-1 ring-line"
                : "text-muted hover:text-ink bg-transparent"
            }`}
          >
            Mainboard ({mainboardCount})
          </button>
          <button
            onClick={() => handleFilterChange("SME")}
            className={`px-3.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
              filterType === "SME"
                ? "bg-panel text-ink shadow-card ring-1 ring-line"
                : "text-muted hover:text-ink bg-transparent"
            }`}
          >
            SME ({smeCount})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {displayedIpos.map((ipo) => {
          const status = getComputedStatus(ipo);
          const badge = statusBadge[status] || statusBadge.Closed;
          const ipoDay = getIpoDay(ipo);

          return (
            <div
              key={ipo.id}
              className="rounded-3xl p-5 hover:shadow-lg transition-all flex flex-col justify-between"
              style={{
                background: dark ? "rgb(var(--cc-panel-2))" : "#ffffff",
                border: dark ? "1px solid rgba(255,255,255,0.07)" : "1px solid rgba(0,0,0,0.06)",
                boxShadow: dark ? "none" : "0 4px 12px rgba(0,0,0,0.03)",
                contentVisibility: "auto",
                containIntrinsicSize: "1px 280px"
              }}
            >
              <div>
                {/* Header row: logo + company name + badges */}
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <CompanyAvatar name={ipo.company} logoUrl={ipo.logoUrl} size={38} website={ipo.website} />
                    <div className="min-w-0">
                      <p className="text-sm font-bold tracking-tight leading-snug text-slate-800 dark:text-white truncate">{ipo.company}</p>
                      <span
                        className="text-[11px] font-bold px-2 py-0.5 rounded mt-1 inline-block"
                        style={{
                          background: ipo.type === "Mainboard" ? "rgba(28,155,218,0.12)" : "rgba(139,92,246,0.12)",
                          color: ipo.type === "Mainboard" ? BRAND.blue : "#8b5cf6"
                        }}
                      >
                        {ipo.type}
                      </span>
                    </div>
                  </div>
                  <span
                    className="text-[10px] font-bold px-2.5 py-1 rounded-xl border leading-none shrink-0"
                    style={{ background: badge.bg, color: badge.color, borderColor: badge.border }}
                  >
                    {status}
                  </span>
                </div>

                {/* Sub-header subscription status */}
                <p className="text-xs font-semibold mb-4" style={{ color: dark ? "#8EA1B7" : "#64748b" }}>
                  {status === "Open" ? (
                    <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      Live Day {ipoDay || 1} Updates
                    </span>
                  ) : status === "Upcoming" || status === "DRHP Filed" ? (
                    <span>Upcoming Subscription Bidding</span>
                  ) : (
                    <span>Final Subscription Figures</span>
                  )}
                </p>

                {/* Premium List layout */}
                <SubscriptionDetailsList ipo={ipo} dark={dark} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});



/* =====================================================================
   FINANCIALS TAB
===================================================================== */
const FinancialsTab = React.memo(function FinancialsTab({ onOpen, dark, query, tick }) {
  const [filterType, setFilterType] = useState(() => {
    try {
      return localStorage.getItem("calmcapital-financials-filter") || "Mainboard";
    } catch {
      return "Mainboard";
    }
  });

  const handleFilterChange = (type) => {
    setFilterType(type);
    try {
      localStorage.setItem("calmcapital-financials-filter", type);
    } catch { /* ignore */ }
  };

  const allIpos = useMemo(() => {
    return getLiveIPOS().filter((i) => i.fin);
  }, [tick]);

  const { mainboardCount, smeCount, displayedIpos } = useMemo(() => {
    let mbCount = 0;
    let sCount = 0;
    const q = (query || "").trim().toLowerCase();
    const matched = [];

    for (const i of allIpos) {
      if (i.type === "Mainboard") mbCount++;
      else if (i.type === "SME") sCount++;

      if (i.type === filterType) {
        if (!q || (i.company || i.name || "").toLowerCase().includes(q) || (i.sector || "").toLowerCase().includes(q)) {
          matched.push(i);
        }
      }
    }

    return {
      mainboardCount: mbCount,
      smeCount: sCount,
      displayedIpos: sortIposLogically(matched),
    };
  }, [allIpos, filterType, query]);

  const MetricBox = ({ label, value, isNA, span = 1 }) => (
    <div
      className={`rounded-xl p-3 flex flex-col justify-between min-h-[72px] ${span === 2 ? "col-span-2" : ""}`}
      style={{
        background: dark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.02)",
        border: dark ? "1px solid rgba(255,255,255,0.07)" : "1px solid rgba(0,0,0,0.05)"
      }}
    >
      <span className="text-[11px] font-semibold" style={{ color: dark ? "#64748b" : "#8EA1B7" }}>{label}</span>
      <span
        className="text-sm font-bold font-mono mt-1"
        style={{ color: isNA ? (dark ? "#475569" : "#8EA1B7") : (dark ? "#f1f5f9" : "#1e293b") }}
      >
        {value}
      </span>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-500/10 flex items-center justify-center text-teal-600 dark:text-teal-400">
            <BarChart3 size={16} />
          </div>
          <h1 className="text-base font-extrabold text-[#0B1F33] dark:text-white tracking-tight">
            Company Financial Metrics Grid
          </h1>
        </div>

        {/* Mainboard | SME Toggle */}
        <div className="bg-panel-2 p-0.5 rounded-xl flex items-center border border-line self-start sm:self-auto">
          <button
            onClick={() => handleFilterChange("Mainboard")}
            className={`px-3.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
              filterType === "Mainboard"
                ? "bg-panel text-ink shadow-card ring-1 ring-line"
                : "text-muted hover:text-ink bg-transparent"
            }`}
          >
            Mainboard ({mainboardCount})
          </button>
          <button
            onClick={() => handleFilterChange("SME")}
            className={`px-3.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
              filterType === "SME"
                ? "bg-panel text-ink shadow-card ring-1 ring-line"
                : "text-muted hover:text-ink bg-transparent"
            }`}
          >
            SME ({smeCount})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {displayedIpos.map((ipo) => {
          const f = ipo.fin;
          const roeVal = f.roe != null ? `${f.roe}%` : "-";
          const epsVal = f.eps != null ? `₹${f.eps}` : "-";
          const peVal  = f.pe  != null ? `${f.pe}x`  : "-";

          return (
            <div
              key={ipo.id}
              onClick={() => onOpen?.(ipo)}
              className="rounded-2xl p-4 hover:shadow-lg transition-all cursor-pointer border border-transparent hover:border-slate-350 dark:hover:border-slate-800"
              style={{
                background: dark ? "rgb(var(--cc-panel-2))" : "#ffffff",
                border: dark ? "1px solid rgba(255,255,255,0.07)" : "1px solid rgba(0,0,0,0.06)",
                boxShadow: dark ? "none" : "0 4px 12px rgba(0,0,0,0.03)",
                contentVisibility: "auto",
                containIntrinsicSize: "1px 200px"
              }}
            >
              {/* Company logo + name */}
              <div className="flex items-center gap-2.5 mb-4">
                <CompanyAvatar name={ipo.company} logoUrl={ipo.logoUrl} size={34} website={ipo.website} />
                <div>
                  <p className="text-sm font-bold tracking-tight leading-snug" style={{ color: dark ? "#ffffff" : "#1e293b" }}>{ipo.company}</p>
                  <span
                    className="text-[11px] font-bold px-1.5 py-0.5 rounded mt-0.5 inline-block"
                    style={{
                      background: ipo.type === "Mainboard" ? "rgba(28,155,218,0.12)" : "rgba(139,92,246,0.12)",
                      color: ipo.type === "Mainboard" ? BRAND.blue : "#8b5cf6"
                    }}
                  >
                    {ipo.type}
                  </span>
                </div>
              </div>

              {/* Row 1: Revenue + PAT (equal halves) */}
              <div className="grid grid-cols-2 gap-2 mb-2">
                <MetricBox label="Revenue" value={cr(f.revenue)} />
                <MetricBox label="PAT"     value={cr(f.pat)} />
              </div>

              {/* Row 2: ROE + EPS + P/E */}
              <div className="grid grid-cols-3 gap-2">
                <MetricBox label="ROE" value={roeVal} isNA={f.roe == null} />
                <MetricBox label="EPS" value={epsVal} isNA={f.eps == null} />
                <MetricBox label="P/E" value={peVal}  isNA={f.pe == null} />
              </div>

              {/* Verification Metadata Overlay */}
              {ipo.finMeta && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="mt-2.5 p-2 rounded-xl border flex items-center justify-between text-[11px] font-mono"
                  style={{
                    background: dark ? "rgba(28,155,218,0.04)" : "rgba(28,155,218,0.02)",
                    borderColor: dark ? "rgba(28,155,218,0.1)" : "rgba(28,155,218,0.06)",
                    color: dark ? "#8EA1B7" : "#475569"
                  }}
                >
                  <a href={ipo.finMeta.sourceUrl} target="_blank" rel="noreferrer" className="underline font-bold" style={{ color: BRAND.blue }}>
                    {ipo.finMeta.sourceDoc}{ipo.finMeta.pageNum ? ` (Pg. ${ipo.finMeta.pageNum})` : ""}{ipo.finMeta.fy ? ` · ${ipo.finMeta.fy}` : ""} ↗
                  </a>
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">✓ {ipo.finMeta.status}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});

/* =====================================================================
   DOCUMENTS TAB
===================================================================== */
const DocumentsTab = React.memo(function DocumentsTab({ onOpen, query, tick }) {
  const [filterType, setFilterType] = useState(() => {
    try {
      return localStorage.getItem("calmcapital-documents-filter") || "Mainboard";
    } catch {
      return "Mainboard";
    }
  });

  const handleFilterChange = (type) => {
    setFilterType(type);
    try {
      localStorage.setItem("calmcapital-documents-filter", type);
    } catch { /* ignore */ }
  };

  const allIpos = useMemo(() => {
    return getLiveIPOS();
  }, [tick]);

  const { mainboardCount, smeCount, displayedIpos } = useMemo(() => {
    let mbCount = 0;
    let sCount = 0;
    const q = (query || "").trim().toLowerCase();
    const matched = [];

    for (const i of allIpos) {
      if (i.type === "Mainboard") mbCount++;
      else if (i.type === "SME") sCount++;

      if (i.type === filterType) {
        if (!q || (i.company || i.name || "").toLowerCase().includes(q) || (i.sector || "").toLowerCase().includes(q)) {
          matched.push(i);
        }
      }
    }

    return {
      mainboardCount: mbCount,
      smeCount: sCount,
      displayedIpos: sortDocumentsLogically(matched),
    };
  }, [allIpos, filterType, query]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-500/10 flex items-center justify-center text-teal-600 dark:text-teal-400">
            <FileText size={16} />
          </div>
          <div>
            <h1 className="text-base font-extrabold text-[#0B1F33] dark:text-white tracking-tight">Official Filings &amp; Documents</h1>
            <p className="text-[11px] text-slate-455 dark:text-slate-500">Mainboard IPOs link to official SEBI filings. SME IPOs link to exchange offer documents.</p>
          </div>
        </div>

        {/* Mainboard | SME Toggle */}
        <div className="bg-panel-2 p-0.5 rounded-xl flex items-center border border-line self-start sm:self-auto">
          <button
            onClick={() => handleFilterChange("Mainboard")}
            className={`px-3.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
              filterType === "Mainboard"
                ? "bg-panel text-ink shadow-card ring-1 ring-line"
                : "text-muted hover:text-ink bg-transparent"
            }`}
          >
            Mainboard ({mainboardCount})
          </button>
          <button
            onClick={() => handleFilterChange("SME")}
            className={`px-3.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
              filterType === "SME"
                ? "bg-panel text-ink shadow-card ring-1 ring-line"
                : "text-muted hover:text-ink bg-transparent"
            }`}
          >
            SME ({smeCount})
          </button>
        </div>
      </div>

      <div className="space-y-2">
        {displayedIpos.map((ipo) => (
          <div
            key={ipo.id}
            onClick={() => onOpen?.(ipo)}
            className="flex items-center justify-between glass glass-hover rounded-xl px-4 py-3 cursor-pointer"
          >
          <div className="flex items-center gap-2.5">
            <CompanyAvatar name={ipo.company} logoUrl={ipo.logoUrl} size={30} website={ipo.website} />
            <div>
              <span className="text-sm text-slate-700 dark:text-slate-200 font-medium block leading-snug">{ipo.company}</span>
              <span
                className="text-[11px] font-bold px-1 py-0.5 rounded mt-0.5 inline-block"
                style={{
                  background: ipo.type === "Mainboard" ? "rgba(28,155,218,0.12)" : "rgba(139,92,246,0.12)",
                  color: ipo.type === "Mainboard" ? BRAND.blue : "#8b5cf6"
                }}
              >
                {ipo.type}
              </span>
            </div>
          </div>
          <div className="flex gap-2 items-center justify-end" onClick={(e) => e.stopPropagation()}>
            {(() => {
              const hasValidDrhp = !!ipo.drhp;
              const hasValidRhp = !!ipo.rhp;

              if (!hasValidDrhp && !hasValidRhp) {
                return (
                  <span className="text-xs text-slate-400 max-w-[220px] text-right leading-tight">
                    Official DRHP/RHP is currently unavailable.
                  </span>
                );
              }

              return (
                <>
                  {hasValidDrhp && (
                    <a href={ipo.drhp} target="_blank" rel="noreferrer" title={isPortalLink(ipo.drhp) ? "Search on Exchange DRHP Portal" : "Official DRHP"} className="text-xs glass-inset hover:bg-white hover:shadow-sm rounded-lg px-2.5 py-1.5 text-slate-600 font-medium">
                      {isPortalLink(ipo.drhp) ? "DRHP Portal ↗" : "DRHP ↗"}
                    </a>
                  )}
                  {hasValidRhp && (
                    <a href={ipo.rhp} target="_blank" rel="noreferrer" title={isPortalLink(ipo.rhp) ? "Search on Exchange RHP Portal" : "Official RHP"} className="text-xs glass-inset hover:bg-white hover:shadow-sm rounded-lg px-2.5 py-1.5 text-slate-600 font-medium">
                      {isPortalLink(ipo.rhp) ? "RHP Portal ↗" : "RHP ↗"}
                    </a>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      ))}
      </div>
    </div>
  );
});

/* =====================================================================
   WATCHLIST TAB
===================================================================== */
const WatchlistTab = React.memo(function WatchlistTab({ watchlist, onOpen, dark, query, tick }) {
  const items = useMemo(() => {
    const q = (query || "").trim().toLowerCase();
    const filtered = getLiveIPOS().filter(
      (i) =>
        watchlist.ids.includes(i.id) &&
        (!q ||
          (i.company || i.name || "").toLowerCase().includes(q) ||
          (i.sector || "").toLowerCase().includes(q))
    );
    return sortIposLogically(filtered);
  }, [watchlist.ids, query, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!watchlist.ready) return <p className="text-sm text-slate-400">Loading watchlist…</p>;
  
  if (items.length === 0) {
    return (
      <div
        className="flex flex-col items-center justify-center -mx-5 -mt-5"
        style={{
          minHeight: "calc(100vh - 80px)",
          background: dark
            ? "radial-gradient(circle at 50% 40%, rgba(45,120,185,0.4) 0%, rgba(15,23,42,0) 60%)"
            : "radial-gradient(circle at 50% 40%, rgba(28,155,218,0.15) 0%, rgba(248,250,252,0) 65%)",
        }}
      >
        {/* Glowing bookmark icon */}
        <div className="relative mb-8 flex justify-center items-center">
          {/* Inner intense glow */}
          <div
            className="absolute"
            style={{
              width: "60px",
              height: "80px",
              background: dark ? "white" : "rgba(28,155,218,0.3)",
              filter: "blur(24px)",
              opacity: dark ? 0.8 : 0.6
            }}
          />
          {/* Outer soft blue glow */}
          <div
            className="absolute"
            style={{
              width: "120px",
              height: "120px",
              background: dark ? "rgba(100,180,255,0.4)" : "rgba(28,155,218,0.2)",
              filter: "blur(40px)"
            }}
          />
          <Bookmark
            size={88}
            fill={dark ? "white" : "#1c9bda"}
            stroke={dark ? "white" : "#1c9bda"}
            strokeWidth={1}
            className="relative z-10"
            style={{ filter: dark ? "drop-shadow(0px 10px 15px rgba(0,0,0,0.5))" : "drop-shadow(0px 8px 12px rgba(28,155,218,0.25))" }}
          />
        </div>

        <h3
          className="text-[28px] font-bold tracking-tight mb-3 relative z-10"
          style={{
            color: dark ? "#ffffff" : "#1e293b",
            textShadow: dark ? "0 2px 10px rgba(0,0,0,0.5)" : "none"
          }}
        >
          No IPOs saved yet.
        </h3>
        <p className="text-[15px] relative z-10" style={{ color: dark ? "#8EA1B7" : "#475569" }}>
          Tap the bookmark icon on any IPO card to track it here.
        </p>
      </div>
    );
  }

  return (
    <div className="grid sm:grid-cols-2 gap-3">
      {items.map((ipo) => <IPOCard key={ipo.id} ipo={ipo} onOpen={onOpen} watchlist={watchlist} dark={dark} />)}
    </div>
  );
});

/* =====================================================================
   DEMAT TAB
===================================================================== */
const DematTab = React.memo(function DematTab({ dark }) {
  const brokers = [
    {
      name: "Upstox",
      logo: "Upstox",
      desc: "Best for IPOs, Fast Investing & Trading",
      bgColor: "bg-purple-600/10 dark:bg-purple-600/20 border-purple-500/30",
      textColor: "text-purple-600 dark:text-purple-400",
      accentColor: "#7c3aed",
      features: [
        "₹0 Brokerage on Mutual Funds & IPOs",
        "Quick UPI-based IPO Applications",
        "Free Demat Account Opening*",
        "Advanced TradingView Charts"
      ],
      link: "https://upstox.onelink.me/0H1s/65BZGJ"
    },
    {
      name: "Angel One",
      logo: "Angel One",
      desc: "India's Leading Full-Service Digital Broker",
      bgColor: "bg-blue-600/10 dark:bg-blue-600/20 border-blue-500/30",
      textColor: "text-blue-600 dark:text-blue-400",
      accentColor: "#1d4ed8",
      features: [
        "Free Demat Account Opening*",
        "Easy IPO Applications with UPI",
        "Research Tools & ARQ Prime Recommendations",
        "Investment in Stocks, IPOs & Mutual Funds"
      ],
      link: "https://angel-one.onelink.me/Wjgr/rto3bsne"
    }
  ];

  return (
    <div className="space-y-6">
      <div className="text-center max-w-xl mx-auto mb-8">
        <h2 className="text-2xl font-bold tracking-tight text-slate-850 dark:text-white mb-2">
          Open a Free Demat Account
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Get ready to invest in IPOs. Choose from our handpicked, leading stockbrokers to start your investment journey today.
        </p>
      </div>

      <div className="grid md:grid-cols-2 gap-6 max-w-4xl mx-auto">
        {brokers.map((broker) => (
          <div 
            key={broker.name}
            className="bg-panel border border-line rounded-3xl p-6 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all flex flex-col justify-between"
          >
            <div>
              {/* Logo / Header */}
              <div className="flex items-center gap-4 mb-4">
                <CompanyAvatar name={broker.name} size={56} />
                <div>
                  <h3 className="text-lg font-bold text-slate-850 dark:text-white leading-tight">{broker.name}</h3>
                  <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">{broker.desc}</p>
                </div>
              </div>

              {/* Divider */}
              <div className="border-t border-line my-4" />

              {/* Key Features */}
              <div className="space-y-3 mb-6">
                <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500">Key Benefits</p>
                <ul className="space-y-2">
                  {broker.features.map((feat) => (
                    <li key={feat} className="text-xs flex gap-2 text-slate-600 dark:text-slate-350">
                      <span className="text-emerald-500 font-bold">✓</span> {feat}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* CTA Button */}
            <a 
              href={broker.link} 
              target="_blank" 
              rel="noreferrer"
              className="w-full py-3 rounded-2xl flex items-center justify-center gap-2 font-bold text-sm text-white shadow-lg hover:brightness-110 active:scale-[0.98] transition-all text-center"
              style={{ background: broker.accentColor }}
            >
              Open Free Account
              <ExternalLink size={14} />
            </a>
          </div>
        ))}
      </div>

      <div className="text-center max-w-xl mx-auto mt-6">
        <p className="text-[10px] text-slate-400 dark:text-slate-500 leading-normal">
          *Disclaimer: Demat account opening fees, maintenance charges, and brokerage rates are subject to change based on each broker's respective terms, pricing schedules, and active promotional offers. Please read all scheme details carefully before opening an account.
        </p>
      </div>
    </div>
  );
});

/* =====================================================================
   STAT CARD
===================================================================== */
const StatCard = React.memo(function StatCard({ icon: Icon, label, value, onClick, className = "" }) {
  const clickable = typeof onClick === "function";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!clickable}
      className={`group bg-panel p-4 text-left transition-colors hover:bg-panel-2 disabled:cursor-default ${clickable ? "cursor-pointer" : ""} ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted">{label}</p>
        <Icon size={15} className="text-subtle group-hover:text-brand transition-colors" />
      </div>
      <p className="font-display text-2xl font-semibold text-ink mt-1.5 tabular-nums leading-none">{value}</p>
      {clickable && <p className="text-[11px] text-subtle group-hover:text-brand mt-2 transition-colors">View all →</p>}
    </button>
  );
});

/* =====================================================================
   MAIN APP
===================================================================== */
// Single switch to turn the AI Assistant back on once Anthropic billing/
// credits are set up (or a different provider is wired in) — no other code
// needs to change, this just hides its nav entry and header shortcut.

const IPO_NAV = [
  { id: "overview", label: "Overview", icon: Home },
  { id: "score", label: "CalmCapital Score", icon: ShieldCheck },
  { id: "premium", label: "Premium", icon: Crown },
  { id: "gmp", label: "Market Demand", icon: TrendingUp },
  { id: "open", label: "Open IPOs", icon: CircleDollarSign },
  { id: "upcoming", label: "Upcoming IPOs", icon: Calendar },
  { id: "closed", label: "Closed IPOs", icon: Clock },
  { id: "listed", label: "Listed IPOs", icon: Building2 },
  { id: "allotment", label: "IPO Allotment", icon: BookmarkCheck },
  { id: "subscriptions", label: "Subscriptions", icon: LayoutGrid },
  { id: "compare", label: "IPO Comparison", icon: ArrowLeftRight },
  { id: "calculator", label: "Profit Calculator", icon: CalcIcon },
  { id: "financials", label: "Financials", icon: BarChart3 },
  { id: "docs", label: "DRHP / RHP", icon: FileText },
  { id: "watchlist", label: "Watchlist", icon: Bookmark },
  { id: "demat", label: "Open Demat Account", icon: Landmark },
];

const FOREX_NAV = [
  { id: "news", label: "Economic News & Calendar", icon: Calendar },
  { id: "journal", label: "Discipline Trading Journal", icon: BookOpen },
  { id: "calculator", label: "Profit & Risk Calculator", icon: CalcIcon },
];

const NAV = [
  ...IPO_NAV,
  { id: "forex", label: "Forex", icon: Globe }
];

function HeaderSearchBar({ query, onQueryChange }) {
  const [localVal, setLocalVal] = useState(query || "");
  const inputRef = useRef(null);
  const timerRef = useRef(null);

  useEffect(() => {
    setLocalVal(query || "");
  }, [query]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      const target = e.target;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if ((e.key === "/" && !isInput) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      } else if (e.key === "Escape" && document.activeElement === inputRef.current) {
        if (localVal) {
          if (timerRef.current) clearTimeout(timerRef.current);
          setLocalVal("");
          onQueryChange("");
        } else {
          inputRef.current?.blur();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [localVal, onQueryChange]);

  const handleChange = (e) => {
    const nextVal = e.target.value;
    setLocalVal(nextVal);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      onQueryChange(nextVal);
    }, 120);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      if (timerRef.current) clearTimeout(timerRef.current);
      onQueryChange(localVal);
    }
  };

  const handleClear = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setLocalVal("");
    onQueryChange("");
    inputRef.current?.focus();
  };

  return (
    <div className="relative flex-1 max-w-sm sm:max-w-md group">
      <Search
        size={14}
        className={`absolute left-3.5 top-1/2 -translate-y-1/2 transition-colors duration-150 pointer-events-none ${
          localVal ? "text-[#0F766E] dark:text-[#14B8A6]" : "text-slate-400 group-focus-within:text-[#0F766E] dark:group-focus-within:text-[#14B8A6]"
        }`}
      />
      <input
        ref={inputRef}
        type="text"
        value={localVal}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder="Search by company, sector, registrar..."
        className="w-full bg-[#FAFBF9]/80 focus:bg-[#FFFFFF] dark:bg-panel-2 border border-slate-200 dark:border-[#34465C] rounded-xl pl-9 pr-14 py-2 text-sm outline-none shadow-sm transition-all focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 text-[#0B1F33] dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-[#8FA3BA]"
      />
      <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
        {localVal ? (
          <button
            type="button"
            onClick={handleClear}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 transition-all cursor-pointer border-0 bg-transparent flex items-center justify-center"
            title="Clear search (Esc)"
          >
            <X size={13} />
          </button>
        ) : (
          <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-mono font-bold text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-white/5 border border-slate-250 dark:border-white/10 rounded-md pointer-events-none select-none">
            /
          </kbd>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const [loadingDb, setLoadingDb] = useState(false);
  const [tab, setTabRaw] = useState(() => {
    try {
      if (typeof window !== "undefined") {
        const fromPath = parseLocation(window.location.pathname, window.location.search);
        const allTabs = [...NAV.map(n => n.id), "about", "privacy", "terms", "disclaimer", "refunds", "contact", "creator"];
        if (fromPath.tabId && allTabs.includes(fromPath.tabId)) return fromPath.tabId;
      }
      const saved = localStorage.getItem("calmcapital-tab");
      if (saved && NAV.some((n) => n.id === saved)) return saved;
    } catch { /* storage unavailable */ }
    return "overview";
  });
  const [selected, setSelected] = useState(() => {
    try {
      if (typeof window !== "undefined") {
        const fromPath = parseLocation(window.location.pathname, window.location.search);
        if (fromPath.ipoId) {
          return findIpoByIdOrSlug(fromPath.ipoId);
        }
      }
    } catch { /* ignore */ }
    return null;
  });
  const [viewMode, setViewMode] = useState(() => {
    if (typeof window !== "undefined") {
      const fromPath = parseLocation(window.location.pathname, window.location.search);
      if (fromPath.ipoId) return "full";
    }
    return "modal";
  }); // "modal" | "full"
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [openType, setOpenType] = useState("Mainboard");
  const [upcomingType, setUpcomingType] = useState("Mainboard");
  const [listedType, setListedType] = useState("Mainboard");
  const [closedType, setClosedType] = useState("Mainboard");
  const [overviewType, setOverviewType] = useState("Mainboard");
  const [gmpMarket, setGmpMarket] = useState("Mainboard");
  const [searchStatusFilter, setSearchStatusFilter] = useState("All");
  const lastTabPathRef = useRef(TAB_PATHS["overview"] || "/");
  const currentPathIpoId = parseLocation(typeof window !== "undefined" ? window.location.pathname : "/", typeof window !== "undefined" ? window.location.search : "").ipoId;
  const mainScrollRef = useRef(null);
  const prevTabRef = useRef(tab);
  const prevSelectedRef = useRef(selected);

  const scrollToTop = useCallback(() => {
    try {
      const el = mainScrollRef.current || (typeof document !== "undefined" ? document.querySelector("main") : null);
      if (el) {
        el.scrollTop = 0;
      }
      if (typeof window !== "undefined") {
        window.scrollTo(0, 0);
      }
    } catch {
      if (typeof window !== "undefined") {
        window.scrollTo(0, 0);
      }
    }
  }, []);

  const handleSelectIpo = useCallback((ipo, mode = "modal") => {
    try {
      if (ipo) {
        const parsed = parseLocation(window.location.pathname, window.location.search);
        if (!parsed.ipoId) {
          lastTabPathRef.current = TAB_PATHS[tab] || "/";
        }
        setSelected(ipo);
        setViewMode(mode);
        const path = ipoPath(ipo.id);
        if ((window.location.pathname.replace(/\/+$/, "") || "/") !== path) {
          window.history.pushState(null, "", path);
        }
        // Run SEO and analytics asynchronously to make click response instantaneous (< 16ms)
        setTimeout(() => {
          const meta = applyIpoSeo(ipo);
          trackPageView(meta.path, meta.title);
        }, 0);
      } else {
        setSelected(null);
        setViewMode("modal");
        const path = lastTabPathRef.current || TAB_PATHS[tab] || "/";
        window.history.pushState(null, "", path);
        setTimeout(() => {
          const meta = applyTabSeo(tab);
          trackPageView(meta.path, meta.title);
        }, 0);
      }
    } catch (e) {
      console.error("Failed to update IPO URL:", e?.message || "[REDACTED]");
      setSelected(ipo);
    }
  }, [tab]);

  const handleCloseModal = useCallback(() => {
    handleSelectIpo(null);
  }, [handleSelectIpo]);

  // Sync deep link / path on load
  useEffect(() => {
    if (loadingDb) return;
    const all = getLiveIPOS();
    const parsed = parseLocation(window.location.pathname, window.location.search);

    if (parsed.legacy && parsed.ipoId) {
      window.history.replaceState(null, "", ipoPath(parsed.ipoId));
    }

    if (parsed.ipoId) {
      const found = findIpoByIdOrSlug(parsed.ipoId);
      setSelected(found);
      if (found) {
        setViewMode("full");
        const meta = applyIpoSeo(found);
        trackPageView(meta.path, meta.title);
      }
      // Not found yet: keep the prerendered IPO tags; the deep-link effect applies
      // the IPO SEO (or noindex) once data arrives. Never fall back to home tags.
      return;
    }

    const allTabs = [...NAV.map(n => n.id), "about", "privacy", "terms", "disclaimer", "refunds", "contact", "creator"];
    if (parsed.tabId && allTabs.includes(parsed.tabId)) {
      setTabRaw(parsed.tabId);
      lastTabPathRef.current = TAB_PATHS[parsed.tabId] || "/";
      try { localStorage.setItem("calmcapital-tab", parsed.tabId); } catch { /* ignore */ }
      const meta = applyTabSeo(parsed.tabId);
      const navItem = NAV.find((n) => n.id === parsed.tabId);
      trackTabView(parsed.tabId, navItem?.label || parsed.tabId, meta.path, meta.title);
    } else {
      const meta = applyTabSeo(tab);
      trackTabView(tab, NAV.find((n) => n.id === tab)?.label, meta.path, meta.title);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingDb]);

  // Listen to browser back/forward buttons
  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseLocation(window.location.pathname, window.location.search);
      if (parsed.ipoId) {
        const found = findIpoByIdOrSlug(parsed.ipoId);
        setSelected(found);
        setViewMode("full");
        if (found) applyIpoSeo(found);
        return;
      }
      setSelected(null);
      setViewMode("modal");
      const allTabs = [...NAV.map(n => n.id), "about", "privacy", "terms", "disclaimer", "refunds", "contact", "creator"];
      if (parsed.tabId && allTabs.includes(parsed.tabId)) {
        setTabRaw(parsed.tabId);
        lastTabPathRef.current = TAB_PATHS[parsed.tabId] || "/";
        try { localStorage.setItem("calmcapital-tab", parsed.tabId); } catch { /* ignore */ }
        applyTabSeo(parsed.tabId);
      }
      scrollToTop();
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [loadingDb, scrollToTop]);

  useEffect(() => {
    fetchFinancialDocs().then((ok) => {
      if (ok) setTick((t) => t + 1);
    });
  }, []);

  // Base IPO list. Retries with backoff: on a slow phone the old 5-second
  // abort left the dashboard empty until the user switched tabs.
  const loadBaseIpos = useCallback(async ({ attempts = 1 } = {}) => {
    for (let i = 0; i < attempts; i++) {
      try {
        const res = await fetch("/ipos.json", { cache: "no-cache", signal: AbortSignal.timeout?.(30000) });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && data.length > 0) {
            IPOS_BASE = data.map(ipo => ({
              ...ipo,
              company: cleanCompanyName(ipo.company || ipo.name),
              name: cleanCompanyName(ipo.name || ipo.company)
            }));
            invalidateLiveIposCache();
            setTick((t) => t + 1);
            setLiveDataVersion((v) => v + 1);
            return true;
          }
        }
      } catch (err) {
        console.warn("ipos.json fetch failed:", err?.message);
      }
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
    return false;
  }, []);

  useEffect(() => {
    loadBaseIpos({ attempts: 4 }).finally(() => setLoadingDb(false));
  }, [loadBaseIpos]);


  const isMobile = () => typeof window !== "undefined" && window.innerWidth < 768;
  const [sidebarOpen, setSidebarOpen] = useState(() => !isMobile());
  const [dark, setDark] = useState(() => {
    try {
      const saved = localStorage.getItem("calmcapital-theme");
      return saved !== null ? JSON.parse(saved) : false;
    } catch {
      return false;
    }
  });
  const [enable3D, setEnable3D] = useState(() => {
    try {
      const saved = localStorage.getItem("calmcapital-3d");
      return saved !== null ? JSON.parse(saved) : true;
    } catch {
      return true;
    }
  });

  // Master Section: strictly synchronized with active tab ("forex" vs "ipos")
  const mainSection = tab === "forex" ? "forex" : "ipos";

  // Forex sub-tabs: "news" | "journal" | "calculator"
  const [forexSubTab, setForexSubTab] = useState(() => {
    try {
      const saved = localStorage.getItem("calmcapital-forex-subtab");
      return saved === "journal" || saved === "calculator" ? saved : "news";
    } catch {
      return "news";
    }
  });

  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const handleSwitchSection = (section, targetTab) => {
    try { localStorage.setItem("calmcapital-section", section); } catch { /* ignore */ }
    if (section === "forex") {
      setTab("forex");
      if (targetTab === "journal" || targetTab === "news" || targetTab === "calculator") {
        setForexSubTab(targetTab);
        try { localStorage.setItem("calmcapital-forex-subtab", targetTab); } catch { /* ignore */ }
      }
    } else {
      navigateToTab(targetTab && targetTab !== "forex" ? targetTab : "overview");
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem("calmcapital-3d", JSON.stringify(enable3D));
    } catch { /* storage unavailable */ }
  }, [enable3D]);

  useEffect(() => {
    try {
      localStorage.setItem("calmcapital-theme", JSON.stringify(dark));
      if (typeof document !== "undefined") {
        document.documentElement.classList.toggle("dark", !!dark);
      }
    } catch { /* storage unavailable */ }
  }, [dark]);

  // Global Navigation Scroll Reset
  useEffect(() => {
    const tabChanged = prevTabRef.current !== tab;
    const selectedClosed = prevSelectedRef.current !== null && selected === null;

    if (tabChanged || selectedClosed) {
      scrollToTop();
      requestAnimationFrame(scrollToTop);
      const timer = setTimeout(scrollToTop, 50);
      prevTabRef.current = tab;
      prevSelectedRef.current = selected;
      return () => clearTimeout(timer);
    }

    prevTabRef.current = tab;
    prevSelectedRef.current = selected;
  }, [tab, selected, scrollToTop]);

  // Persist active tab across refreshes + path URL + GA4 SPA tab tracking
  const setTab = (id) => {
    setSelected(null);
    setTabRaw(id);
    try { localStorage.setItem("calmcapital-section", id === "forex" ? "forex" : "ipos"); } catch { /* ignore */ }
    try { localStorage.setItem("calmcapital-tab", id); } catch { /* storage unavailable */ }
    const path = TAB_PATHS[id] || "/";
    lastTabPathRef.current = path;
    try {
      const cur = window.location.pathname.replace(/\/+$/, "") || "/";
      if (cur !== path) window.history.pushState(null, "", path);
    } catch { /* ignore */ }
    const navItem = NAV.find((n) => n.id === id);
    const meta = applyTabSeo(id);
    trackTabView(id, navItem?.label, meta.path, meta.title);
    if (isMobile()) setSidebarOpen(false);
  };

  const navigateToTab = (id) => {
    setTab(id);
    setQuery(""); // Clear search when switching tabs
    scrollToTop();
  };

  // Close sidebar when viewport shrinks to mobile
  useEffect(() => {
    const handler = () => { if (window.innerWidth < 768) setSidebarOpen(false); };
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);
  const [refreshing, setRefreshing] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);
  const [tick, setTick] = useState(0); // bumped hourly + on manual refresh to force re-derive live status/data

  // Deep links (/ipo/:id): the mount-time effect runs before /ipos.json has
  // loaded, so resolve the IPO again whenever data arrives (tick bumps).
  useEffect(() => {
    if (!currentPathIpoId || selected) return;
    const found = findIpoByIdOrSlug(currentPathIpoId);
    if (found) {
      setSelected(found);
      setViewMode("full");
      const meta = applyIpoSeo(found);
      trackPageView(meta.path, meta.title);
    } else if (IPOS_BASE.length > 0) {
      // IPO outside the display window: tell search engines to drop this URL.
      let robots = document.querySelector('meta[name="robots"]');
      if (!robots) {
        robots = document.createElement("meta");
        robots.setAttribute("name", "robots");
        document.head.appendChild(robots);
      }
      robots.setAttribute("content", "noindex, follow");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, currentPathIpoId]);
  const [liveDataVersion, setLiveDataVersion] = useState(0); // notifications only — not price ticks
  const [dataUrl, setDataUrl] = useState("/live-data.json"); // same-origin file this repo's GitHub Action keeps updated — works automatically, no setup needed
  const [lastSync, setLastSync] = useState(null);
  const [syncOk, setSyncOk] = useState(null);
  const watchlist = useWatchlist();
  const notifHook = useNotifications(liveDataVersion);
  const familyPans = useFamilyPans();
  const familyAllotments = useFamilyAllotments();
  const auth = useAuth();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [panManagerOpen, setPanManagerOpen] = useState(false);
  const [selectedFamilyIpo, setSelectedFamilyIpo] = useState(null);

  // Load a previously-saved investorgain live-data source URL (see LIVE_DATA_SETUP.md
  // from the automation repo — this points at your GitHub Action's public/live-data.json).
  useEffect(() => {
    try {
      const saved = localStorage.getItem("ipo-live-data-url");
      if (saved) setDataUrl(saved);
    } catch { /* not set yet, or storage unavailable */ }
  }, []);

  // Warm the lazily-loaded Forex desk once the browser is idle.
  useEffect(() => {
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 2500));
    const cancel = window.cancelIdleCallback || clearTimeout;
    const id = idle(() => { loadForex().catch(() => {}); });
    return () => cancel(id);
  }, []);

  const syncNow = useCallback(async (url) => {
    const target = url ?? dataUrl;
    if (!target) return;
    const ok = await fetchLiveData(target);
    setSyncOk(ok);
    if (ok) setLastSync(_liveOverlay.updatedAt);
    setTick((t) => t + 1);
    if (ok) setLiveDataVersion((v) => v + 1);
  }, [dataUrl]);

  // Live sync: every 60 s while the tab is visible, plus a catch-up when the
  // user comes back (throttled; focus + visibilitychange fire together).
  // Hidden tabs only advance the clock (Open -> Closed at the cut-off).
  useEffect(() => {
    if (dataUrl) syncNow(dataUrl);
    let lastCatchUp = Date.now();
    let lastBase = Date.now();
    const visible = () => document.visibilityState === "visible";

    const periodic = setInterval(() => {
      invalidateLiveIposCache();
      setTick((t) => t + 1);
      if (!visible()) return;
      syncNow();
      if (Date.now() - lastBase > 10 * 60 * 1000) { lastBase = Date.now(); loadBaseIpos(); }
    }, 60 * 1000);

    const handleFocusOrVisible = () => {
      if (!visible() || Date.now() - lastCatchUp < 30 * 1000) return;
      lastCatchUp = Date.now();
      lastBase = Date.now();
      syncNow();
      loadBaseIpos();
    };

    window.addEventListener("focus", handleFocusOrVisible);
    document.addEventListener("visibilitychange", handleFocusOrVisible);

    return () => {
      clearInterval(periodic);
      window.removeEventListener("focus", handleFocusOrVisible);
      document.removeEventListener("visibilitychange", handleFocusOrVisible);
    };
  }, [dataUrl, syncNow, loadBaseIpos]);

  // (Removed: simulated ±0.25% price ticks on listed IPOs — prices shown are the last scraped values.)

  const saveDataUrl = async (url) => {
    setDataUrl(url);
    try { localStorage.setItem("ipo-live-data-url", url); } catch { /* storage unavailable */ }
    if (url) syncNow(url);
  };

  const filtered = useMemo(() => {
    const all = getLiveIPOS();
    const q = (deferredQuery || "").trim().toLowerCase();
    if (!q) return all;
    return all.filter((i) => {
      const companyName = (i.company || i.name || "").toLowerCase();
      const sectorName = (i.sector || "").toLowerCase();
      const registrar = (i.registrar || "").toLowerCase();
      const symbol = (i.symbol || "").toLowerCase();
      return (
        companyName.includes(q) ||
        sectorName.includes(q) ||
        registrar.includes(q) ||
        symbol.includes(q)
      );
    });
  }, [deferredQuery, tick]);

  const sortedFiltered = useMemo(() => {
    return sortIposLogically(filtered);
  }, [filtered]);

  const counts = useMemo(() => {
    const all = getLiveIPOS();
    return {
      Open: all.filter((i) => getComputedStatus(i) === "Open").length,
      Closed: all.filter((i) => getComputedStatus(i) === "Closed").length,
      Upcoming: all.filter((i) => getComputedStatus(i) === "Upcoming").length,
      Listed: all.filter((i) => getComputedStatus(i) === "Listed").length,
      totalIssue: all.reduce((s, i) => s + (i.issueSize || 0), 0),
    };
  }, [tick]);

  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    
    // Guarantee the spinner runs for at least 800ms so the user has visual feedback
    const minDelay = new Promise((resolve) => setTimeout(resolve, 800));

    try {
      const res = await fetch("/api/refresh", { method: "POST" });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        console.warn("[Refresh] Scraper trigger skipped/failed:", resData.error || `HTTP error ${res.status}`);
      }
    } catch (err) {
      console.warn("[Refresh] API Refresh trigger failed:", err);
    }

    // Always fetch latest ipos.json and sync live data silently
    let refreshedOk = false;
    try {
      refreshedOk = await loadBaseIpos();
      await syncNow();
      setTick((t) => t + 1);
    } catch (err) {
      console.error("[Refresh] Data reload failed:", err);
    }

    await minDelay;
    setRefreshing(false);
    setToastMessage(refreshedOk ? "IPO data refreshed" : "Couldn't reach the server — showing the last loaded data");
    setTimeout(() => {
      setToastMessage(null);
    }, 2200);
  };

  const groupedByStatus = useMemo(() => {
    const groups = { Open: [], Closed: [], Upcoming: [], Listed: [] };
    for (const i of filtered) {
      const s = getComputedStatus(i);
      if (groups[s]) groups[s].push(i);
    }
    return {
      Open: sortIposLogically(groups.Open),
      Closed: sortIposLogically(groups.Closed),
      Upcoming: sortIposLogically(groups.Upcoming),
      Listed: sortIposLogically(groups.Listed),
    };
  }, [filtered]);
  const groupedFiltered = (status) => groupedByStatus[status] || [];

  const todayActivity = useMemo(() => {
    const all = getLiveIPOS();
    const { y, m, d } = istYmdParts();
    const todayStr = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    
    return {
      openToday: all.filter(i => getComputedStatus(i) === "Open" && i.open === todayStr),
      closingToday: all.filter(i => i.close === todayStr),
      listingToday: all.filter(i => i.listing === todayStr),
      allotmentToday: all.filter(i => i.allotment === todayStr),
      openingTomorrow: all.filter(i => i.open && addCalendarDaysYmd(i.open, -1) === todayStr)
    };
  }, [tick]);

  if (loadingDb) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center dark" style={{
        background: "radial-gradient(circle at 30% 50%, rgba(28,155,218,0.18), transparent 60%), radial-gradient(circle at 80% 20%, rgba(174,215,104,0.06), transparent 50%), #0A1020",
        color: "#e2e8f0",
        fontFamily: "'Outfit', 'Inter', sans-serif"
      }}>
        <div className="flex flex-col items-center space-y-6 text-center">
          <img src="/logo.png" alt="Calm Capital Logo" className="w-16 h-16 object-contain rounded-2xl shadow-[0_0_30px_rgba(28,155,218,0.3)] animate-spin-slow" />
          <div className="space-y-1 animate-pulse">
            <h1 className="text-2xl font-bold tracking-tight">Calm Capital</h1>
            <p className="text-xs font-semibold text-slate-400">Designed by Discipline</p>
          </div>
          <div className="flex flex-col items-center space-y-2 pt-4">
            <div className="w-48 h-1 bg-slate-850 rounded-full overflow-hidden relative">
              <div className="absolute top-0 bottom-0 left-0 bg-blue-500 rounded-full animate-loading-bar" style={{ width: "30%" }}></div>
            </div>
            <p className="text-[11px] font-medium text-slate-500">Loading IPO Intelligence...</p>
          </div>
        </div>
        <style>{`
          @keyframes loadingBar {
            0% { left: -30%; width: 30%; }
            50% { left: 40%; width: 40%; }
            100% { left: 100%; width: 30%; }
          }
          .animate-loading-bar {
            animation: loadingBar 1.5s infinite ease-in-out;
          }
          @keyframes spinSlow {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
          }
          .animate-spin-slow {
            animation: spinSlow 8s infinite linear;
          }
        `}</style>
      </div>
    );
  }

  const isDedicatedTab = ["upcoming", "open", "closed", "listed", "allotment", "subscriptions", "financials", "docs", "watchlist", "gmp"].includes(tab);

  const renderTabEmptySearchHelper = (categoryName, currentType, currentCount) => {
    if (!query.trim()) return null;
    const otherMatches = sortedFiltered.filter(i => getComputedStatus(i) !== categoryName);
    if (otherMatches.length === 0) return null;

    return (
      <div className="mt-4 p-4 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200/60 dark:border-white/10 max-w-md mx-auto text-left space-y-2.5">
        <p className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
          <span>💡</span> Looking for one of these?
        </p>
        {otherMatches.slice(0, 3).map((m) => {
          const st = getComputedStatus(m);
          const targetTab = st === "Listed" ? "listed" : st === "Open" ? "open" : st === "Upcoming" ? "upcoming" : "closed";
          const listingDateFormatted = m.listing || m.allotment 
            ? new Date((m.listing || m.allotment) + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
            : null;
          return (
            <div key={m.id} className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-slate-200/40 dark:border-white/5 last:border-0">
              <div className="min-w-0 pr-2">
                <span className="font-semibold text-slate-850 dark:text-white block truncate">{m.name}</span>
                <span className="text-[11px] text-slate-400">
                  {st === "Listed" ? `Listed${listingDateFormatted ? ` on ${listingDateFormatted}` : ""}` : st}
                </span>
              </div>
              <button
                onClick={() => setTab(targetTab)}
                className="shrink-0 px-2.5 py-1 rounded-lg bg-teal-600/10 text-teal-600 dark:text-teal-400 font-bold hover:bg-teal-600 hover:text-white transition-all cursor-pointer border-0 text-[11px]"
              >
                View in {st} IPOs →
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className={dark ? "dark" : ""}>
      <div className="h-screen flex overflow-hidden relative z-10" style={{
        background: dark
          ? "radial-gradient(circle at 30% 50%, rgba(28,155,218,0.18), transparent 60%), radial-gradient(circle at 80% 20%, rgba(174,215,104,0.06), transparent 50%), #0A1020"
          : "radial-gradient(circle at 50% 0%, rgba(11, 31, 51, 0.03), transparent 60%), #F5F7F4",
        color: dark ? "#e2e8f0" : "#0B1F33",
      }}>
        <style>{`
          .glass {
            background: ${dark ? "linear-gradient(180deg, rgba(22, 28, 42, 0.95), rgba(15, 20, 32, 0.95))" : "#ffffff"};
            backdrop-filter: blur(20px) saturate(160%);
            -webkit-backdrop-filter: blur(20px) saturate(160%);
            border: 1px solid ${dark ? "rgb(var(--cc-line))" : "rgba(0,0,0,0.06)"};
            box-shadow: ${dark ? "0 12px 40px -12px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.04)" : "0 10px 30px -10px rgba(148, 163, 184, 0.16), 0 1px 2px rgba(0,0,0,0.02)"};
            transition: box-shadow 0.25s ease, transform 0.25s ease, border-color 0.25s ease;
          }
          .glass-inset {
            background: ${dark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.02)"};
            border: 1px solid ${dark ? "rgb(var(--cc-line))" : "rgba(0,0,0,0.05)"};
            transition: background 0.2s ease, border-color 0.2s ease;
          }
          .glass-hover:hover {
            box-shadow: ${dark ? "0 20px 40px -15px rgba(0,0,0,0.8), inset 0 1px 0 rgba(45,64,86,0.9)" : "0 16px 36px -12px rgba(148, 163, 184, 0.25)"};
            border-color: ${dark ? "rgba(28,155,218,0.3)" : "rgba(28,155,218,0.2)"};
            transform: translateY(-2px);
          }
          select { appearance: none; }
          * { scrollbar-width: thin; scrollbar-color: ${dark ? "rgba(255,255,255,0.1)" : "rgba(148,163,184,0.3)"} transparent; }
          *::-webkit-scrollbar { width: 6px; height: 6px; }
          *::-webkit-scrollbar-thumb { background: ${dark ? "rgba(255,255,255,0.1)" : "rgba(148,163,184,0.3)"}; border-radius: 999px; }
          *::-webkit-scrollbar-thumb:hover { background: ${dark ? "rgba(255,255,255,0.2)" : "rgba(148,163,184,0.5)"}; }
          @keyframes fadeSlideIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
          .tab-enter { animation: fadeSlideIn 0.35s cubic-bezier(0.16, 1, 0.3, 1); }
          button, a { transition: transform 0.15s ease, box-shadow 0.15s ease, background 0.15s ease, border-color 0.15s ease, color 0.15s ease; }
          button:active { transform: scale(0.97); }
          input:focus, select:focus, textarea:focus { outline: none; box-shadow: 0 0 0 3px ${dark ? "rgba(28,155,218,0.25)" : "rgba(28,155,218,0.12)"}; border-color: ${BRAND.blue} !important; }

          /* Dark-mode text contrast overrides */
          .dark .text-slate-850, .dark .text-slate-855, .dark .text-slate-900 { color: #f8fafc !important; }
          .dark .text-slate-800 { color: #f8fafc; }
          .dark .text-slate-700 { color: #f1f5f9; }
          .dark .text-slate-600 { color: #e2e8f0; }
          .dark .text-slate-500 { color: #cbd5e1; }
          .dark .text-slate-400 { color: #8EA1B7; }
          .dark .text-slate-300 { color: #64748b; }
          .text-profit { color: #16a34a; }
          .dark .text-profit { color: #4ade80; font-weight: 600; }
          .text-loss { color: #dc2626; }
          .dark .text-loss { color: #f87171; font-weight: 600; }
          .dark .border-black\\/5 { border-color: rgba(45,64,86,0.9); }
          .dark .border-black\\/10 { border-color: rgba(255,255,255,0.1); }
          .dark .bg-white\\/70, .dark .bg-white\\/80, .dark .bg-white\\/5, .dark .bg-white\\/10 { background: rgba(255,255,255,0.04); }
          .dark .bg-white\\/95 { background: rgba(10,13,22,0.98); }
          .dark .border-white { border-color: rgba(52,74,97,0.9); }
          .dark .shadow-2xl { box-shadow: 0 25px 60px -15px rgba(0,0,0,0.85); }
          .dark .hover\\:bg-white:hover { background: rgba(45,64,86,0.9) !important; }
        `}</style>

        {/* MOBILE SIDEBAR BACKDROP */}
        {sidebarOpen && isMobile() && (
          <div
            className="fixed inset-0 z-30 bg-black/50 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* SIDEBAR */}
        <aside
          className={`${
            isMobile()
              ? `fixed inset-y-0 left-0 z-40 w-64 transition-transform duration-300 ease-in-out ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`
              : `${sidebarOpen ? "w-60" : "w-0"} transition-all duration-300 overflow-hidden shrink-0`
          } border-r`}
          style={{ 
            borderColor: "rgb(var(--cc-line))",
            background: dark ? "var(--dm-sidebar)" : "rgb(var(--cc-panel))"
          }}>
          <div className="w-60 p-4 flex flex-col h-full">
            {/* Brand */}
            <div className="flex items-start justify-between mb-4 pt-1">
              <div className="flex items-center gap-3">
                <img src="/logo.png" alt="Calm Capital Logo" className="w-9 h-9 object-contain rounded-xl" />
                <div className="flex flex-col">
                  <p className="text-sm font-bold tracking-tight leading-tight" style={{ color: dark ? "#F8FAFC" : "#1e293b" }}>Calm Capital</p>
                  <p className="text-[11px] font-semibold mt-0.5" style={{ color: dark ? "#8EA1B7" : "#64748b" }}>Designed by Discipline</p>
                </div>
              </div>
              <button onClick={() => setSidebarOpen(false)} className="text-slate-400 hover:text-slate-600 transition-colors p-1 hover:bg-black/5 rounded-lg mt-0.5">
                <ChevronsLeft size={15} />
              </button>
            </div>

            {/* Active Desk Switcher Pill */}
            <div className="px-1 py-1.5 mb-2 rounded-2xl bg-black/5 dark:bg-white/5 border border-line">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-white/70 dark:bg-panel border border-line shadow-xs">
                <button
                  type="button"
                  onClick={() => handleSwitchSection("ipos", tab === "forex" ? "overview" : tab)}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer border-0 ${
                    mainSection === "ipos"
                      ? "bg-panel text-ink shadow-card ring-1 ring-line font-semibold"
                      : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  <span>🇮🇳 IPOs</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchSection("forex", "news")}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer border-0 ${
                    mainSection === "forex"
                      ? "bg-[#1c9bda] text-white shadow-xs font-black"
                      : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  <span>🌐 Forex</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                </button>
              </div>
            </div>

            <nav className="mt-2 space-y-1 flex-1 overflow-y-auto">
              {mainSection === "ipos" ? (
                <>
                  <div className="px-3 pt-1 pb-2 text-[11px] font-semibold tracking-[0.08em] text-subtle flex items-center justify-between">
                    <span>IPO Intelligence (14)</span>
                    <span className="text-[9px] font-mono text-emerald-500">Live</span>
                  </div>
                  {IPO_NAV.map((n) => {
                    const isActive = tab === n.id && !selected;
                    const IconComponent = n.icon;
                    return (
                      <a
                        key={n.id}
                        href={TAB_PATHS[n.id] || "/"}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                          e.preventDefault();
                          navigateToTab(n.id);
                        }}
                        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] relative transition-colors no-underline cursor-pointer group ${
                          isActive
                            ? "bg-brand/10 text-brand font-semibold before:absolute before:left-0 before:top-2 before:bottom-2 before:w-[3px] before:rounded-r-full before:bg-brand"
                            : "text-muted hover:bg-panel-2 hover:text-ink font-medium"
                        }`}
                      >
                        <IconComponent
                          size={16}
                          strokeWidth={isActive ? 2.4 : 2.2}
                          className={`shrink-0 transition-colors ${
                            isActive ? "text-brand" : "text-subtle group-hover:text-ink"
                          }`}
                        />
                        <span className="truncate tracking-tight">{n.label}</span>
                      </a>
                    );
                  })}
                  {/* Quick Switch to Forex Desk Card */}
                  <div className="pt-3 pb-1">
                    <button
                      type="button"
                      onClick={() => handleSwitchSection("forex", "news")}
                      className="w-full p-3 rounded-xl bg-panel-2 border border-line hover:border-brand/50 text-left transition-colors cursor-pointer group"
                    >
                      <div className="flex items-center justify-between text-xs font-black text-slate-800 dark:text-white">
                        <span className="flex items-center gap-1.5">
                          <Globe size={14} className="text-[#1c9bda]" />
                          <span>Global Forex Hub</span>
                        </span>
                        <ArrowRight size={13} className="text-[#1c9bda] group-hover:translate-x-1 transition-transform" />
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                        Macro news &amp; trading journal from $5K.
                      </p>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="px-3 pt-1 pb-2 text-[11px] font-semibold tracking-[0.08em] text-subtle flex items-center justify-between">
                    <span>Global Forex Desk (3)</span>
                    <span className="text-[9px] font-mono text-teal-400">Institutional</span>
                  </div>
                  {FOREX_NAV.map((n) => {
                    const isActive = tab === "forex" && forexSubTab === n.id;
                    const IconComponent = n.icon;
                    return (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          setTab("forex");
                          setForexSubTab(n.id);
                          try { localStorage.setItem("calmcapital-forex-subtab", n.id); } catch { /* ignore */ }
                          if (isMobile()) setSidebarOpen(false);
                        }}
                        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] relative transition-colors cursor-pointer border-0 text-left ${
                          isActive
                            ? "bg-brand/10 text-brand font-semibold before:absolute before:left-0 before:top-2 before:bottom-2 before:w-[3px] before:rounded-r-full before:bg-brand"
                            : "text-muted hover:bg-panel-2 hover:text-ink font-medium bg-transparent"
                        }`}
                      >
                        <IconComponent
                          size={16}
                          strokeWidth={isActive ? 2.4 : 2.2}
                          className={`shrink-0 transition-colors ${
                            isActive ? "text-brand" : "text-subtle"
                          }`}
                        />
                        <span className="truncate tracking-tight">{n.label}</span>
                      </button>
                    );
                  })}
                  {/* Quick Switch back to IPO Suite */}
                  <div className="pt-3 pb-1">
                    <button
                      type="button"
                      onClick={() => handleSwitchSection("ipos", "overview")}
                      className="w-full p-3 rounded-2xl bg-brand/10 border border-emerald-500/30 hover:border-emerald-500 text-left transition-all cursor-pointer group"
                    >
                      <div className="flex items-center justify-between text-xs font-black text-slate-800 dark:text-white">
                        <span className="flex items-center gap-1.5">
                          <ShieldCheck size={14} className="text-emerald-500" />
                          <span>Indian IPO Suite</span>
                        </span>
                        <ArrowRight size={13} className="text-emerald-500 group-hover:translate-x-1 transition-transform" />
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                        All 14 IPO analysis desks, live subscription &amp; allotment.
                      </p>
                    </button>
                  </div>
                </>
              )}
            </nav>

            {/* Mobile / Sidebar Account & Logout Card */}
            <div className="pt-3 border-t border-line mt-auto">
              {auth.isLoggedIn ? (
                <div className="p-3 rounded-2xl bg-white/80 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/5 shadow-xs">
                  <div className="flex items-center gap-2.5 mb-2.5">
                    {auth.user?.photoURL ? (
                      <img src={auth.user.photoURL} alt={auth.user.name} className="w-8 h-8 rounded-full object-cover border border-emerald-500/40 shrink-0" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-emerald-500 text-white font-black text-xs flex items-center justify-center shrink-0">
                        {auth.user?.name ? auth.user.name.charAt(0).toUpperCase() : "U"}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-black text-slate-800 dark:text-white truncate">{auth.user?.name}</p>
                      <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate font-mono">{auth.user?.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => { setPanManagerOpen(true); if (isMobile()) setSidebarOpen(false); }}
                      className="flex-1 py-1.5 px-2 rounded-xl text-[11px] font-bold bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 flex items-center justify-center gap-1 cursor-pointer border-0 transition-colors"
                    >
                      <Users size={12} className="text-[#1c9bda]" />
                      <span>PANs ({familyPans.pans.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { auth.signOut(); if (isMobile()) setSidebarOpen(false); }}
                      className="py-1.5 px-2.5 rounded-xl text-[11px] font-bold bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center gap-1 cursor-pointer border border-rose-500/20 transition-colors"
                    >
                      <LogOut size={12} />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => { auth.openAuthModal("signin"); if (isMobile()) setSidebarOpen(false); }}
                  className="w-full py-2.5 px-3 rounded-2xl bg-[#0B1F33] hover:bg-[#122A42] dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer border-0"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  <span>Google Sign In</span>
                </button>
              )}
            </div>
          </div>
        </aside>

        {/* MAIN */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* HEADER */}
          <header className="flex flex-col border-b sticky top-0 z-20 max-w-full backdrop-blur-xl backdrop-saturate-150"
            style={{
              borderColor: "rgb(var(--cc-line))",
              background: "rgb(var(--cc-canvas) / 0.82)"
            }}>
            {/* Top Navigation Row */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 px-2.5 sm:px-5 py-2 sm:py-3 w-full max-w-full min-w-0">
              {!sidebarOpen && (
                <button onClick={() => setSidebarOpen(true)} className="text-slate-500 hover:text-[#0B1F33] dark:text-[#8EA1B7] dark:hover:text-white p-2 hover:bg-black/5 dark:hover:bg-white/5 rounded-xl transition-all cursor-pointer border-0 shrink-0">
                  <Menu size={18} />
                </button>
              )}

              {/* Master Section Toggle: IPOs vs Forex (Visible when sidebar is closed or on wide displays) */}
              <div className={`items-center gap-1 p-0.5 sm:p-1 rounded-2xl bg-black/5 dark:bg-white/5 border border-line shrink-0 ${sidebarOpen ? "hidden 2xl:flex" : "flex"}`}>
                <button
                  type="button"
                  onClick={() => handleSwitchSection("ipos", tab === "forex" ? "overview" : tab)}
                  className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border-0 flex items-center gap-1 sm:gap-1.5 ${
                    mainSection === "ipos"
                      ? "bg-panel text-[#0B1F33] dark:text-white shadow-sm font-black border border-line"
                      : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  <span>🇮🇳</span>
                  <span className="hidden sm:inline">IPO Suite</span>
                  <span className="sm:hidden text-[11px]">IPOs</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchSection("forex", "news")}
                  className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border-0 flex items-center gap-1 sm:gap-1.5 ${
                    mainSection === "forex"
                      ? "bg-[#1c9bda] text-white shadow-sm font-black"
                      : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  <span>🌐</span>
                  <span className="hidden sm:inline">Forex Hub</span>
                  <span className="sm:hidden text-[11px]">Forex</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse ml-0.5" />
                </button>
              </div>

              {/* Desktop Search Bar (Hidden on Mobile) */}
              <div className="hidden md:flex flex-1 max-w-xs sm:max-w-sm lg:max-w-md mx-2 min-w-0">
                <HeaderSearchBar query={query} onQueryChange={setQuery} />
              </div>

              {/* Right Action Cluster */}
              <div className="ml-auto flex items-center gap-1.5 sm:gap-2 shrink-0 relative">
                {/* Mobile Search Toggle Button */}
                <button
                  type="button"
                  onClick={() => setMobileSearchOpen(!mobileSearchOpen)}
                  className={`md:hidden w-8 h-8 rounded-xl border flex items-center justify-center transition-all cursor-pointer ${
                    mobileSearchOpen || query
                      ? "bg-teal-500/10 border-teal-500/30 text-teal-600 dark:text-teal-400"
                      : "border-slate-200 dark:border-[#34465C] bg-[#FFFFFF]/60 dark:bg-panel/80 text-slate-500 dark:text-[#C9D6E5]"
                  }`}
                  title="Search IPOs"
                >
                  <Search size={14} />
                </button>

                <button disabled={refreshing} onClick={refresh} className="hidden lg:flex w-9 h-9 rounded-xl border border-slate-200 dark:border-[#34465C] bg-[#FFFFFF]/60 dark:bg-panel/80 hover:border-slate-300 dark:hover:border-[#14B8A6] items-center justify-center text-slate-500 dark:text-[#C9D6E5] hover:text-[#0B1F33] dark:hover:text-white shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-all relative cursor-pointer border-0">
                  <RefreshCw size={14} className={refreshing ? "animate-spin text-[#14B8A6]" : ""} />
                </button>
                
                <button
                  type="button"
                  onClick={() => setPanManagerOpen(true)}
                  className="hidden sm:flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#34465C] bg-[#FFFFFF]/60 dark:bg-panel/80 hover:border-[#1c9bda] dark:hover:border-[#14B8A6] text-[#0B1F33] dark:text-[#C9D6E5] shadow-sm transition-all cursor-pointer text-xs font-bold shrink-0"
                  title="Manage Family PANs for Batch Allotment"
                >
                  <Users size={14} className="text-[#1c9bda]" />
                  <span className="hidden xl:inline">Family PANs</span>
                  <span className="px-1.5 py-0.5 rounded-full bg-[#1c9bda]/10 text-[#1c9bda] dark:text-[#52b1e4] text-[10px] font-bold">
                    {familyPans.pans.length}
                  </span>
                </button>

                {/* User Account / Google Sign In */}
                {auth.isLoggedIn ? (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setUserMenuOpen(!userMenuOpen)}
                      className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/15 text-slate-850 dark:text-white transition-all cursor-pointer text-xs font-bold shadow-sm shrink-0"
                      title={`Signed in as ${auth.user.name}`}
                    >
                      {auth.user?.photoURL ? (
                        <img src={auth.user.photoURL} alt={auth.user.name} className="w-5 h-5 rounded-full object-cover shrink-0" />
                      ) : (
                        <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] font-black shrink-0">
                          {auth.user.name ? auth.user.name.charAt(0).toUpperCase() : "U"}
                        </div>
                      )}
                      <span className="hidden md:inline max-w-[85px] truncate font-semibold text-[11px]">
                        {auth.user.name ? auth.user.name.split(" ")[0] : "Account"}
                      </span>
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                    </button>

                    {userMenuOpen && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setUserMenuOpen(false)} />
                        <div 
                          className="absolute right-0 top-full mt-2 w-56 rounded-2xl bg-white dark:bg-[#0E1726] border border-line shadow-2xl py-2 z-50 animate-fade-in"
                          onClick={() => setUserMenuOpen(false)}
                        >
                          <div className="px-4 py-2 border-b border-line">
                            <p className="text-xs font-bold text-slate-850 dark:text-white truncate">{auth.user.name}</p>
                            <p className="text-[10px] text-slate-400 font-mono truncate mt-0.5">
                              {auth.user.email || auth.user.mobile}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPanManagerOpen(true)}
                            className="w-full text-left px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer border-0 bg-transparent"
                          >
                            <Users size={14} className="text-[#1c9bda]" />
                            <span>Saved PAN Vault ({familyPans.pans.length})</span>
                          </button>
                          <div className="border-t border-line my-1" />
                          <button
                            type="button"
                            onClick={() => {
                              auth.signOut();
                              setUserMenuOpen(false);
                            }}
                            className="w-full text-left px-4 py-2 text-xs font-bold text-rose-500 hover:bg-rose-500/10 flex items-center gap-2 cursor-pointer border-0 bg-transparent"
                          >
                            <LogOut size={14} />
                            <span>Sign Out</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => auth.openAuthModal("signin")}
                    className="flex items-center justify-center gap-1.5 p-2 sm:px-3 sm:py-1.5 rounded-xl border border-line bg-white hover:bg-slate-50 dark:bg-panel/90 dark:hover:bg-[#1E293B] text-slate-800 dark:text-white transition-all cursor-pointer text-xs font-bold shadow-sm shrink-0"
                    title="Sign In with Google / Gmail"
                  >
                    <svg className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" viewBox="0 0 24 24">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                    </svg>
                    <span className="hidden sm:inline">Google Sign In</span>
                  </button>
                )}

                {/* Theme Toggle */}
                <button
                  type="button"
                  onClick={() => setDark(!dark)}
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-slate-200 dark:border-[#34465C] bg-[#FFFFFF]/60 dark:bg-panel/80 hover:border-slate-300 dark:hover:border-white/20 flex items-center justify-center text-slate-600 dark:text-slate-300 shadow-sm transition-all cursor-pointer shrink-0"
                  title={dark ? "Switch to Light Mode" : "Switch to Dark Mode"}
                >
                  {dark ? <Sun size={15} className="text-amber-400" /> : <Moon size={15} className="text-slate-600" />}
                </button>

                <div className="hidden sm:block">
                  <NotificationBell hook={notifHook} onOpenIpo={(ipoId) => { const found = getLiveIPOS().find((i) => i.id === ipoId); if (found) handleSelectIpo(found); }} />
                </div>
              </div>
            </div>

            {/* Mobile Expandable Search Bar */}
            {mobileSearchOpen && (
              <div className="px-3 pb-2.5 pt-0.5 md:hidden animate-in slide-in-from-top-1 duration-150 border-t border-line">
                <HeaderSearchBar query={query} onQueryChange={setQuery} />
              </div>
            )}
          </header>

          <main ref={mainScrollRef} className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 max-w-6xl 2xl:max-w-7xl w-full mx-auto" style={{ overflowAnchor: "none" }}>
            {(() => {
              // Honest freshness: if the 30-min data pipeline stalls, say so
              // instead of presenting old figures as live.
              const ts = lastSync ? Date.parse(lastSync) : NaN;
              const mins = Number.isFinite(ts) ? Math.floor((Date.now() - ts) / 60000) : null;
              if (mins == null || mins < 90 || tab === "forex") return null;
              const ago = mins < 120 ? `${mins} min` : mins < 2880 ? `${Math.round(mins / 60)} hours` : `${Math.round(mins / 1440)} days`;
              return (
                <div className="mb-4 flex items-center gap-2 rounded-2xl border border-amber-300/50 bg-amber-50 dark:bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
                  <AlertTriangle size={14} className="shrink-0" />
                  Live figures were last updated {ago} ago. They refresh automatically; numbers may be out of date until then.
                </div>
              );
            })()}
            {selected && viewMode === "full" ? (
              <IpoErrorBoundary onBack={() => handleSelectIpo(null)}>
                <IPODetailFullPage
                  ipo={getLiveIPOS().find((i) => i.id === selected.id) || selected}
                  onClose={() => handleSelectIpo(null)}
                  watchlist={watchlist}
                  dark={dark}
                  onOpen={(i) => handleSelectIpo(i, "full")}
                  onNavigateTab={(t) => {
                    navigateToTab(t);
                  }}
                />
              </IpoErrorBoundary>
            ) : currentPathIpoId && !selected ? (
              <div className="bg-panel border border-line rounded-3xl p-8 sm:p-10 text-center space-y-4 my-8 shadow-sm">
                <Building2 size={44} className="mx-auto text-[#1c9bda]" />
                {IPOS_BASE.length === 0 ? (
                  <>
                    <h2 className="text-xl font-bold text-slate-800 dark:text-white tracking-tight">Loading IPO details…</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Fetching the latest data.</p>
                  </>
                ) : (
                  <>
                    <h2 className="text-xl font-bold text-slate-800 dark:text-white tracking-tight">
                      This IPO is no longer shown
                    </h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                      Calm Capital focuses on what's actionable now: IPOs opening in the next 30 days,
                      open and closed issues, and IPOs listed in the last 7 days.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                      <button
                        onClick={() => navigateToTab("upcoming")}
                        className="px-5 py-2.5 rounded-xl bg-[#1c9bda] text-white text-sm font-bold shadow-md hover:brightness-110 cursor-pointer border-0"
                      >
                        Upcoming IPOs
                      </button>
                      <button
                        onClick={() => navigateToTab("overview")}
                        className="px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200 text-sm font-bold cursor-pointer border border-line"
                      >
                        Overview
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <TabErrorBoundary key={tab} onHome={() => navigateToTab("overview")}>
              <div className="tab-enter">
                {query.trim() && !isDedicatedTab ? (
                  <div className="space-y-6 animate-fade-in">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-line pb-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-base font-bold text-slate-850 dark:text-white tracking-tight">
                            Search Results
                          </h2>
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#0F766E]/10 dark:bg-[#14B8A6]/20 text-[#0F766E] dark:text-[#14B8A6]">
                            {sortedFiltered.length} {sortedFiltered.length === 1 ? "match" : "matches"}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                          Showing matches for &ldquo;<span className="font-semibold text-slate-750 dark:text-slate-300">{query}</span>&rdquo;
                        </p>
                        <div className="flex flex-wrap gap-1.5 mt-3">
                          {(() => {
                            const statusCounts = { All: sortedFiltered.length, Open: 0, Upcoming: 0, Closed: 0, Listed: 0 };
                            for (const item of sortedFiltered) {
                              const s = item.status || getComputedStatus(item);
                              if (statusCounts[s] != null) statusCounts[s]++;
                            }
                            return ["All", "Open", "Upcoming", "Closed", "Listed"].map((st) => (
                              <button
                                key={st}
                                onClick={() => setSearchStatusFilter(st)}
                                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
                                  searchStatusFilter === st
                                    ? "bg-panel text-ink shadow-card ring-1 ring-line"
                                    : "bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10"
                                }`}
                              >
                                {st} ({statusCounts[st] || 0})
                              </button>
                            ));
                          })()}
                        </div>
                      </div>
                      <button
                        onClick={() => setQuery("")}
                        className="text-xs text-[#0F766E] dark:text-[#14B8A6] hover:underline font-bold cursor-pointer border-0 bg-transparent flex items-center gap-1 self-start sm:self-auto"
                      >
                        <X size={13} />
                        Clear search
                      </button>
                    </div>

                    {(() => {
                      const displayedCards = searchStatusFilter === "All"
                        ? sortedFiltered
                        : sortedFiltered.filter(i => (i.status || getComputedStatus(i)) === searchStatusFilter);

                      if (displayedCards.length > 0) {
                        return (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {displayedCards.map((ipo) => (
                              <IPOCard key={ipo.id} ipo={ipo} onOpen={handleSelectIpo} watchlist={watchlist} dark={dark} />
                            ))}
                          </div>
                        );
                      }

                      return (
                        <div className="bg-panel border border-line rounded-2xl p-12 text-center">
                          <Building2 size={32} className="mx-auto mb-3 text-slate-300 dark:text-slate-700" />
                          <p className="text-slate-500 text-sm">
                            No {searchStatusFilter !== "All" ? `${searchStatusFilter} ` : ""}IPOs found matching &ldquo;{query}&rdquo;.
                          </p>
                          <button
                            onClick={() => {
                              if (searchStatusFilter !== "All") setSearchStatusFilter("All");
                              else setQuery("");
                            }}
                            className="mt-3 px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-[#334155] transition-colors border-0 cursor-pointer"
                          >
                            {searchStatusFilter !== "All" ? "View all matches" : "Reset search filter"}
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  <>
                    {tab === "overview" && (
              <div className="space-y-6">
                {/* 2-Sided Gateway: Indian IPOs vs Global Forex with Crazy 3D Animations */}
                <CalmDualGateway3D
                  dark={dark}
                  activeSection={mainSection}
                  onSelectSection={(sec) => {
                    if (sec === "forex") {
                      handleSwitchSection("forex", "news");
                    } else {
                      handleSwitchSection("ipos", "overview");
                      const el = document.getElementById("ipo-primary-hero");
                      if (el) el.scrollIntoView({ behavior: "smooth" });
                    }
                  }}
                />

                {/* 1. Hero Section */}
                <div id="ipo-primary-hero" className="relative rounded-3xl overflow-hidden p-6 md:p-8 sm:p-10 shadow-2xl border border-emerald-500/30 select-none"
                  style={{
                    background: "#071322",
                    boxShadow: "0 20px 50px -15px rgba(2, 12, 27, 0.6)"
                  }}
                >
                  {/* Subtle Charging Bull & Momentum Vector */}
                  <CalmIpoBullBackdrop dark={true} intensity="subtle" />

                  <div className="relative z-10 grid md:grid-cols-12 gap-6 lg:gap-8 items-center">
                    {/* Left Column: Heading and Tagline */}
                    <div className="md:col-span-7 space-y-4 text-left">
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 shadow-sm">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                        Designed by Discipline
                      </div>
                      
                      <h1 className="text-2xl sm:text-3xl md:text-4xl font-black tracking-tight leading-[1.18] text-white">
                        Calm Capital —{" "}
                        <span className="text-brand">
                          Live Subscription &amp; Institutional-Grade IPO Analysis
                        </span>
                      </h1>
                      
                      <p className="text-xs sm:text-sm leading-relaxed text-slate-300 max-w-xl font-normal">
                        Live IPO subscription by investor category, allotment chances, financials, DRHP/RHP, listing data and more, all in one place.
                      </p>

                      <div className="flex flex-wrap gap-3 pt-2">
                        <button
                          onClick={() => navigateToTab("open")}
                          className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-brand hover:bg-brand/90 shadow-sm cursor-pointer flex items-center gap-1.5 border-0 hover:scale-[1.01] active:scale-[0.98] transition-all"
                        >
                          Explore Open IPOs
                          <ChevronRight size={14} />
                        </button>
                        <button
                          onClick={() => navigateToTab("gmp")}
                          className="px-5 py-2.5 rounded-xl text-xs font-bold transition-all border border-white/20 bg-white/10 hover:bg-white/15 text-white hover:scale-[1.01] active:scale-[0.98] cursor-pointer"
                        >
                          View Market Demand
                        </button>
                      </div>
                    </div>

                    {/* Right Column: Prominent HD Live Candlestick Trading Display (Zero Lag, Instant Poster) */}
                    <div className="md:col-span-5 hidden md:block">
                      <div className="relative rounded-2xl border border-emerald-500/40 bg-[#06121f] overflow-hidden shadow-2xl shadow-emerald-950/40">
                        {/* Terminal Top Bar */}
                        <div className="flex items-center justify-between px-3.5 py-2 bg-slate-950 border-b border-emerald-500/30">
                          <div className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-400" />
                            <span className="text-[11px] font-medium text-emerald-300 tabular-nums">
                              {counts.Open} open · {counts.Upcoming} upcoming
                            </span>
                          </div>
                          <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                            Today
                          </span>
                        </div>

                        {/* Crisp Distinct Market Video Display (Auto-pauses offscreen) */}
                        <AutoPauseVideo
                          preload="none"
                          poster="/videos/hero-market-poster.jpg"
                          className="w-full h-44 object-cover"
                          src="/videos/hero-market.mp4"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. IPO Market Snapshot */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-px rounded-2xl bg-line border border-line overflow-hidden">
                  <StatCard icon={ArrowUpRight} label="Open IPOs" value={counts.Open} tint={BRAND.blue} onClick={() => navigateToTab("open")} />
                  <StatCard icon={Calendar} label="Upcoming IPOs" value={counts.Upcoming} tint={BRAND.blue} onClick={() => navigateToTab("upcoming")} />
                  <StatCard icon={Clock} label="Closed IPOs" value={counts.Closed} tint={BRAND.blue} onClick={() => navigateToTab("closed")} />
                  <StatCard icon={LayoutGrid} label="Listed IPOs" value={counts.Listed} tint={BRAND.blue} onClick={() => navigateToTab("listed")} />
                  <StatCard icon={ShieldCheck} label="CalmCapital Score" value="3 factors" className="col-span-2 sm:col-span-1" onClick={() => navigateToTab("score")} />
                </div>

                {/* 3. MARKET DEMAND (unofficial consensus; previous style) */}
                {(() => {
                  // Priority: Open=1, Closed=2, Upcoming=3 — NEVER Listed
                  const STATUS_ORDER = { Open: 1, Closed: 2, Upcoming: 3 };

                  // Step 1: filter by type (Mainboard/SME) and exclude Listed + no-GMP
                  const eligibleGmpIpos = filtered.filter((ipo) => {
                    const s = getComputedStatus(ipo);
                    if (s !== "Open" && s !== "Closed" && s !== "Upcoming") return false;
                    if (ipo.type !== gmpMarket) return false;
                    return !!ipo.marketDemand;
                  });

                  // Step 2: deduplicate strictly by ipo.id / slug
                  const seenIds = new Set();
                  const deduped = [];
                  for (const item of eligibleGmpIpos) {
                    const id = item.id || item.slug;
                    if (id && !seenIds.has(id)) {
                      seenIds.add(id);
                      deduped.push(item);
                    }
                  }

                  // Step 3: group by status (Open / Closed / Upcoming)
                  const grouped = { Open: [], Closed: [], Upcoming: [] };
                  for (const ipo of deduped) {
                    const s = getComputedStatus(ipo);
                    if (grouped[s]) grouped[s].push(ipo);
                  }

                  // Step 4: within each group sort by GMP% descending
                  const gmpPctOf = (ipo) => {
                    const p = ipo.priceMax || ipo.priceMin || 0;
                    return ipo.marketDemand.pct ?? (p ? (ipo.marketDemand.value / p) * 100 : 0);
                  };
                  grouped.Open.sort((a, b) => gmpPctOf(b) - gmpPctOf(a));
                  grouped.Closed.sort((a, b) => gmpPctOf(b) - gmpPctOf(a));
                  grouped.Upcoming.sort((a, b) => gmpPctOf(b) - gmpPctOf(a));

                  // Step 5: concatenate Open -> Closed -> Upcoming (Listed excluded)
                  const uniqueGmpIpos = [
                    ...grouped.Open,
                    ...grouped.Closed,
                    ...grouped.Upcoming,
                  ];

                  
                  return (
                    <div className="rounded-2xl p-5 border border-slate-200 dark:border-white/5 bg-panel shadow-sm space-y-4">
                      {/* Header + Mainboard/SME Toggle + View All */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3.5" style={{ borderColor: dark ? "rgb(var(--cc-line))" : "#EAEFF2" }}>
                        <div className="flex flex-wrap items-center justify-between sm:justify-start gap-3 sm:gap-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-lg bg-teal-50 dark:bg-teal-500/10 flex items-center justify-center text-teal-600 dark:text-teal-400">
                              <TrendingUp size={15} />
                            </div>
                            <h3 className="text-sm font-bold text-[#0B1F33] dark:text-white">
                              Market Demand <span className="text-xs font-normal text-subtle">· unofficial</span>
                            </h3>
                            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold">
                              <span className="relative flex h-1.5 w-1.5">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500"></span>
                              </span>
                              Live
                            </div>
                          </div>

                          {/* Mainboard | SME segmented control */}
                          <div className="bg-panel-2 p-0.5 rounded-lg flex items-center border border-line">
                            <button
                              onClick={() => setGmpMarket("Mainboard")}
                              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer border-0 ${
                                gmpMarket === "Mainboard"
                                  ? "bg-panel text-ink shadow-card"
                                  : "text-muted hover:text-ink bg-transparent"
                              }`}
                            >
                              Mainboard
                            </button>
                            <button
                              onClick={() => setGmpMarket("SME")}
                              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer border-0 ${
                                gmpMarket === "SME"
                                  ? "bg-panel text-ink shadow-card"
                                  : "text-muted hover:text-ink bg-transparent"
                              }`}
                            >
                              SME
                            </button>
                          </div>
                        </div>

                        <button
                          onClick={() => navigateToTab("gmp")}
                          className="text-xs font-medium text-brand hover:underline flex items-center gap-1 cursor-pointer border-0 bg-transparent self-end sm:self-auto"
                        >
                          View all market demand <ChevronRight size={13} />
                        </button>
                      </div>

                      {/* Cards Grid or Empty State */}
                      {uniqueGmpIpos.length > 0 ? (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          {uniqueGmpIpos.slice(0, 9).map((ipo) => {
                            const cutoff = ipo.priceMax || price(ipo);
                            const mdv = ipo.marketDemand.value;
                            const gmpPct = (ipo.marketDemand.pct ?? (cutoff ? (mdv / cutoff) * 100 : 0)).toFixed(2);
                            const status = getComputedStatus(ipo);

                            const isPos = mdv > 0;
                            const isNeg = mdv < 0;

                            const statusDotColor =
                              status === "Open" ? "text-emerald-500" :
                              status === "Upcoming" ? "text-teal-500" :
                              "text-amber-500";

                            return (
                              <Card3DTilt key={ipo.id} maxTilt={enable3D ? 8 : 0} scale={enable3D ? 1.02 : 1}>
                                <div
                                  onClick={() => handleSelectIpo(ipo)}
                                  className="p-3.5 rounded-2xl border border-line bg-slate-50/50 dark:bg-white/[0.01] hover:border-[#1C9BDA]/40 hover:shadow-md transition-all cursor-pointer flex items-center justify-between"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <CompanyAvatar name={ipo.company} logoUrl={ipo.logoUrl} size={38} website={ipo.website} />
                                    <div className="min-w-0">
                                      <p className="text-xs font-bold text-[#0B1F33] dark:text-white truncate">{ipo.company}</p>
                                      <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                                        <span className={`${statusDotColor} text-[8px] leading-none`}>●</span>
                                        <span className="font-bold text-[#102A43] dark:text-slate-200">
                                          {status === "Open" ? "Open" : status === "Upcoming" ? "Upcoming" : "Closed"}
                                        </span>
                                        <span className="text-slate-300 dark:text-slate-600">|</span>
                                        <span>{ipo.type}</span>
                                      </p>
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <span className={`font-mono font-bold text-sm block ${
                                      isPos ? "text-emerald-600 dark:text-emerald-400" :
                                      isNeg ? "text-[#DC2626] dark:text-rose-400" :
                                      "text-slate-500 dark:text-slate-450"
                                    }`}>
                                      {mdv > 0 ? "+" : mdv < 0 ? "-" : ""}₹{formatDecimal(Math.abs(mdv))}
                                    </span>
                                    <span className={`text-[10px] font-semibold font-mono px-1.5 py-0.5 rounded ${
                                      isPos ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" :
                                      isNeg ? "bg-rose-50 dark:bg-rose-500/10 text-[#DC2626] dark:text-rose-400" :
                                      "bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-400"
                                    }`}>
                                      {isPos ? "+" : ""}{gmpPct}%
                                    </span>
                                    {ipo.marketDemand.lotProfit != null && (
                                      <span className="block text-[10px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">est. {ipo.marketDemand.lotProfit > 0 ? "+" : ""}{rupee(ipo.marketDemand.lotProfit)}/lot</span>
                                    )}
                                  </div>
                                </div>
                              </Card3DTilt>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="bg-slate-50/50 dark:bg-white/[0.01] border border-dashed border-line rounded-2xl p-6 text-center text-xs text-slate-400 dark:text-slate-500">
                          No Market Demand figures for {gmpMarket} IPOs right now.
                        </div>
                      )}
                    </div>
                  );
                })()}


                {/* 4. Today's IPO Activity */}
                {(() => {
                  const { openToday, closingToday, listingToday, allotmentToday, openingTomorrow } = todayActivity;
                  const hasActivity = openToday.length > 0 || closingToday.length > 0 || listingToday.length > 0 || allotmentToday.length > 0 || openingTomorrow.length > 0;
                  if (!hasActivity) return null;
                  
                  return (
                    <div className="rounded-2xl p-5 border border-slate-205 dark:border-white/5 bg-panel shadow-sm space-y-4">
                      <h3 className="text-sm font-semibold flex items-center gap-2 text-ink">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                        Today's IPO Activity
                      </h3>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {openToday.map(i => (
                          <div key={i.id} onClick={() => handleSelectIpo(i)} className="p-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 cursor-pointer hover:shadow-md transition-all flex items-center gap-3">
                            <CompanyAvatar name={i.company} logoUrl={i.logoUrl} size={36} website={i.website} />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-slate-855 dark:text-white truncate">{i.company}</p>
                              <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold mt-0.5">Bidding Opens Today</p>
                            </div>
                          </div>
                        ))}
                        {closingToday.map(i => (
                          <div key={i.id} onClick={() => handleSelectIpo(i)} className="p-3 rounded-xl border border-rose-500/20 bg-rose-500/5 cursor-pointer hover:shadow-md transition-all flex items-center gap-3">
                            <CompanyAvatar name={i.company} logoUrl={i.logoUrl} size={36} website={i.website} />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-slate-855 dark:text-white truncate">{i.company}</p>
                              <p className="text-[10px] text-rose-500 dark:text-rose-400 font-bold mt-0.5">Last Day (Closes Today)</p>
                            </div>
                          </div>
                        ))}
                        {listingToday.map(i => (
                          <div key={i.id} onClick={() => handleSelectIpo(i)} className="p-3 rounded-xl border border-[#1c9bda]/20 bg-[#1c9bda]/5 cursor-pointer hover:shadow-md transition-all flex items-center gap-3">
                            <CompanyAvatar name={i.company} logoUrl={i.logoUrl} size={36} website={i.website} />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-slate-855 dark:text-white truncate">{i.company}</p>
                              <p className="text-[10px] text-[#1c9bda] dark:text-[#52b1e4] font-bold mt-0.5">Lists Today</p>
                            </div>
                          </div>
                        ))}
                        {allotmentToday.map(i => (
                          <div key={i.id} onClick={() => handleSelectIpo(i)} className="p-3 rounded-xl border border-amber-500/20 bg-amber-500/5 cursor-pointer hover:shadow-md transition-all flex items-center gap-3">
                            <CompanyAvatar name={i.company} logoUrl={i.logoUrl} size={36} website={i.website} />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-slate-855 dark:text-white truncate">{i.company}</p>
                              <p className="text-[10px] text-amber-505 dark:text-amber-405 font-bold mt-0.5">Allotment Expected Today</p>
                            </div>
                          </div>
                        ))}
                        {openingTomorrow.map(i => (
                          <div key={i.id} onClick={() => handleSelectIpo(i)} className="p-3 rounded-xl border border-blue-500/20 bg-blue-500/5 cursor-pointer hover:shadow-md transition-all flex items-center gap-3">
                            <CompanyAvatar name={i.company} logoUrl={i.logoUrl} size={36} website={i.website} />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-slate-855 dark:text-white truncate">{i.company}</p>
                              <p className="text-[10px] text-blue-500 dark:text-blue-400 font-bold mt-0.5">Opens Tomorrow</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* 5. IPO Journey / Timeline */}
                <div className="rounded-2xl p-5 border border-slate-205 dark:border-white/5 bg-panel shadow-sm space-y-4">
                  <h3 className="text-sm font-semibold text-ink">
                    IPO Journey
                  </h3>
                  <div className="relative flex flex-col md:flex-row justify-between items-start md:items-center gap-4 md:gap-2">
                    <div className="absolute left-[15px] md:left-[10%] right-auto md:right-[10%] top-2 bottom-2 md:bottom-auto md:top-[15px] w-0.5 md:w-auto md:h-0.5 bg-slate-200 dark:bg-slate-800 z-0 hidden md:block" />
                    
                    {[
                      { stage: "Upcoming", desc: "DRHP/RHP filed with SEBI", tabId: "upcoming", color: "bg-amber-500 text-white" },
                      { stage: "Open", desc: "Active bidding open to public", tabId: "open", color: "bg-emerald-500 text-white" },
                      { stage: "Closed", desc: "Bidding closed", tabId: "closed", color: "bg-slate-400 text-white" },
                      { stage: "Allotment", desc: "Shares allocated to bidders", tabId: "allotment", color: "bg-indigo-500 text-white" },
                      { stage: "Listed", desc: "Traded on exchange", tabId: "listed", color: "bg-[#1c9bda] text-white" },
                    ].map((step, idx) => (
                      <button
                        key={step.stage}
                        onClick={() => navigateToTab(step.tabId)}
                        className="relative z-10 w-full md:w-auto flex md:flex-col items-center text-left md:text-center p-3 rounded-xl hover:bg-slate-50 dark:hover:bg-white/5 transition-all cursor-pointer border border-transparent hover:border-slate-100 dark:hover:border-white/5 gap-3 md:gap-2 bg-transparent"
                      >
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${step.color}`}>
                          {idx + 1}
                        </div>
                        <div>
                          <p className="text-xs font-black text-slate-855 dark:text-white">{step.stage}</p>
                          <p className="text-[10px] text-slate-400 dark:text-slate-500 max-w-[140px] mt-0.5 leading-normal">{step.desc}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                  {(() => {
                    const openMainboardIpos = groupedByStatus.Open.filter(i => i.type === "Mainboard");
                    const openSmeIpos = groupedByStatus.Open.filter(i => i.type === "SME");

                    const activeOverview = overviewType === "SME"
                      ? openSmeIpos
                      : (overviewType === "Mainboard" && openMainboardIpos.length === 0 && openSmeIpos.length > 0 ? openSmeIpos : openMainboardIpos);
                    const effectiveType = (overviewType === "Mainboard" && openMainboardIpos.length === 0 && openSmeIpos.length > 0) ? "SME" : overviewType;

                    return (
                      <div className="space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                          <h2 className="text-base font-bold text-slate-855 dark:text-white tracking-tight">
                            Featured & Active IPOs
                          </h2>
                          
                          {/* Mainboard | SME Toggle with counts */}
                          <div className="bg-slate-100 dark:bg-white/5 p-1 rounded-xl flex items-center border border-line self-start sm:self-auto">
                            <button
                              onClick={() => setOverviewType("Mainboard")}
                              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
                                effectiveType === "Mainboard"
                                  ? "bg-[#1c9bda] text-white shadow-sm"
                                  : "text-slate-500 dark:text-slate-400 hover:text-slate-855 dark:hover:text-slate-200 bg-transparent"
                              }`}
                            >
                              Mainboard ({openMainboardIpos.length})
                            </button>
                            <button
                              onClick={() => setOverviewType("SME")}
                              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
                                effectiveType === "SME"
                                  ? "bg-[#1c9bda] text-white shadow-sm"
                                  : "text-slate-500 dark:text-slate-400 hover:text-slate-855 dark:hover:text-slate-200 bg-transparent"
                              }`}
                            >
                              SME ({openSmeIpos.length})
                            </button>
                          </div>
                        </div>

                        {activeOverview.length > 0 ? (
                          <div className="grid sm:grid-cols-2 gap-3">
                            {activeOverview.map(ipo => (
                              <IPOCard key={ipo.id} ipo={ipo} onOpen={handleSelectIpo} watchlist={watchlist} dark={dark} />
                            ))}
                          </div>
                        ) : (
                          <div className="bg-panel border border-line rounded-2xl p-8 text-center">
                            <CircleDollarSign size={24} className="mx-auto mb-2 text-slate-350 dark:text-slate-700" />
                            <p className="text-slate-500 text-xs">
                              No currently open {effectiveType} IPOs at the moment.
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                {/* 7. Recent IPO Activity Announcements */}
                <div className="rounded-2xl p-5 border border-slate-205 dark:border-white/5 bg-panel shadow-sm space-y-4">
                  <h3 className="text-sm font-semibold flex items-center gap-2 text-ink">
                    <Bell size={14} className="text-[#1c9bda]" />
                    Recent IPO Activity
                  </h3>
                  {notifHook.notifications.length === 0 ? (
                    <p className="text-xs text-slate-400 dark:text-slate-500 italic">No recent timeline announcements.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {notifHook.notifications.slice(0, 4).map((n) => (
                        <div
                          key={n.id}
                          onClick={() => {
                            const found = getLiveIPOS().find((i) => i.id === n.ipoId);
                            if (found) handleSelectIpo(found);
                          }}
                          className="flex items-start gap-3 p-3 rounded-xl border border-slate-100 dark:border-white/[0.02] bg-slate-500/[0.015] dark:bg-white/[0.005] hover:bg-slate-50 dark:hover:bg-white/5 transition-all cursor-pointer"
                        >
                          <div className="w-2 h-2 rounded-full bg-[#1c9bda]/70 mt-1.5 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-855 dark:text-slate-200">{n.title}</p>
                            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{n.message}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 8. Quick Access Tools */}
                <div className="space-y-4">
                  <h3 className="text-sm font-semibold text-ink">
                    Quick Access Tools
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
                    {[
                      { label: "Market Demand", icon: TrendingUp, tabId: "gmp" },
                      { label: "IPO Subscription", icon: LayoutGrid, tabId: "subscriptions" },
                      { label: "IPO Comparison", icon: ArrowLeftRight, tabId: "compare" },
                      { label: "IPO Allotment", icon: BookmarkCheck, tabId: "allotment" },
                      { label: "Financials", icon: BarChart3, tabId: "financials" },
                      { label: "DRHP / RHP", icon: FileText, tabId: "docs" },
                      { label: "Profit Calculator", icon: CalcIcon, tabId: "calculator" },
                    ].map((tool) => (
                      <button
                        key={tool.label}
                        onClick={() => navigateToTab(tool.tabId)}
                        className="group p-4 rounded-2xl bg-panel border border-line flex flex-col items-center justify-center text-center cursor-pointer hover:border-brand/40 hover:shadow-card-hover transition-[box-shadow,border-color] space-y-2"
                      >
                        <div className="w-8 h-8 rounded-lg bg-brand/10 text-brand flex items-center justify-center">
                          <tool.icon size={16} />
                        </div>
                        <span className="text-xs font-medium text-ink">{tool.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 8.5 Dynamic Quick Answer Box */}
                {(() => {
                  const openIpos = groupedByStatus.Open;
                  let bodyText = "";
                  if (openIpos.length > 0) {
                    const openNames = openIpos.map(i => i.name || i.company).join(", ");
                    bodyText = `${openIpos.length} IPO${openIpos.length > 1 ? 's are' : ' is'} open for bidding in India today: ${openNames}. Each issue shows live subscription by investor category and allotment chances. Click any IPO card above to see detailed allotment chances, price band, lot size and listing date.`;
                  } else {
                    bodyText = `There are no IPOs open for bidding today in India. However, there are ${counts.Upcoming} upcoming IPOs currently announced on Calm Capital. Click any upcoming IPO to check its expected timeline, price band, lot size and financials.`;
                  }
                  
                  return (
                    <div className="rounded-2xl p-5 border border-slate-205 dark:border-white/5 bg-[#1c9bda]/5 dark:bg-[#1c9bda]/10 shadow-inner space-y-2">
                      <div className="flex items-center gap-1.5 text-[#1c9bda] dark:text-[#52b1e4] text-[11px] font-bold">
                        <Sparkles size={12} /> Quick Answer
                      </div>
                      <h4 className="text-xs font-black text-slate-850 dark:text-white">
                        Which IPOs are open for bidding today in India?
                      </h4>
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-350">
                        {bodyText}
                      </p>
                    </div>
                  );
                })()}
              </div>
            )}

            {tab === "premium" && <PremiumPage />}
            {tab === "creator" && <CreatorPage />}

            {tab === "score" && (
              <CalmCapitalScoreSection allIpos={filtered} dark={dark} onOpen={handleSelectIpo} navigateToTab={navigateToTab} />
            )}

            {tab === "open" && (() => {
              const openIpos = groupedFiltered("Open");
              let openMainboardCount = 0;
              let openSmeCount = 0;
              const displayedOpenIpos = [];
              for (const i of openIpos) {
                if (i.type === "Mainboard") openMainboardCount++;
                else if (i.type === "SME") openSmeCount++;
                if (i.type === openType) displayedOpenIpos.push(i);
              }

              return (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                        <CircleDollarSign size={16} />
                      </div>
                      <h1 className="text-base font-extrabold text-[#0B1F33] dark:text-white tracking-tight">Open IPOs</h1>
                    </div>
                    
                    {/* Mainboard | SME Toggle */}
                    <div className="bg-panel-2 p-0.5 rounded-xl flex items-center border border-line self-start sm:self-auto">
                      <button
                        onClick={() => setOpenType("Mainboard")}
                        className={`px-3.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
                          openType === "Mainboard"
                            ? "bg-panel text-ink shadow-card ring-1 ring-line"
                            : "text-muted hover:text-ink bg-transparent"
                        }`}
                      >
                        Mainboard ({openMainboardCount})
                      </button>
                      <button
                        onClick={() => setOpenType("SME")}
                        className={`px-3.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
                          openType === "SME"
                            ? "bg-panel text-ink shadow-card ring-1 ring-line"
                            : "text-muted hover:text-ink bg-transparent"
                        }`}
                      >
                        SME ({openSmeCount})
                      </button>
                    </div>
                  </div>

                  {displayedOpenIpos.length > 0 ? (
                    <div className="grid sm:grid-cols-2 gap-3">
                      {displayedOpenIpos.map((ipo) => (
                        <IPOCard key={ipo.id} ipo={ipo} onOpen={handleSelectIpo} watchlist={watchlist} dark={dark} />
                      ))}
                    </div>
                  ) : (
                    <div className="bg-panel border border-line rounded-2xl p-10 text-center space-y-3">
                      <CircleDollarSign size={32} className="mx-auto text-slate-300 dark:text-slate-700" />
                      <p className="text-slate-700 dark:text-slate-200 text-sm font-semibold">
                        {query.trim()
                          ? `No open ${openType} IPOs found matching "${query}".`
                          : `There are currently no open ${openType} IPOs.`}
                      </p>
                      {query.trim() && renderTabEmptySearchHelper("Open", openType, openMainboardCount + openSmeCount)}
                      {query.trim() && (
                        <button
                          onClick={() => setQuery("")}
                          className="mt-2 px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-[#334155] transition-colors border-0 cursor-pointer"
                        >
                          Clear search
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {tab === "closed" && (() => {
              const closedIpos = groupedFiltered("Closed");
              let closedMainboardCount = 0;
              let closedSmeCount = 0;
              const displayedClosedIpos = [];
              for (const i of closedIpos) {
                if (i.type === "Mainboard") closedMainboardCount++;
                else if (i.type === "SME") closedSmeCount++;
                if (i.type === closedType) displayedClosedIpos.push(i);
              }

              return (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400">
                        <Clock size={16} />
                      </div>
                      <h1 className="text-base font-extrabold text-[#0B1F33] dark:text-white tracking-tight">Closed IPOs</h1>
                    </div>
                    
                    {/* Mainboard | SME Toggle */}
                    <div className="bg-panel-2 p-0.5 rounded-xl flex items-center border border-line self-start sm:self-auto">
                      <button
                        onClick={() => setClosedType("Mainboard")}
                        className={`px-3.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
                          closedType === "Mainboard"
                            ? "bg-panel text-ink shadow-card ring-1 ring-line"
                            : "text-muted hover:text-ink bg-transparent"
                        }`}
                      >
                        Mainboard ({closedMainboardCount})
                      </button>
                      <button
                        onClick={() => setClosedType("SME")}
                        className={`px-3.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
                          closedType === "SME"
                            ? "bg-panel text-ink shadow-card ring-1 ring-line"
                            : "text-muted hover:text-ink bg-transparent"
                        }`}
                      >
                        SME ({closedSmeCount})
                      </button>
                    </div>
                  </div>

                  {displayedClosedIpos.length > 0 ? (
                    <div className="grid sm:grid-cols-2 gap-3">
                      {displayedClosedIpos.map((ipo) => (
                        <IPOCard key={ipo.id} ipo={ipo} onOpen={handleSelectIpo} watchlist={watchlist} dark={dark} />
                      ))}
                    </div>
                  ) : (
                    <div className="bg-panel border border-line rounded-2xl p-10 text-center space-y-3">
                      <Calendar size={32} className="mx-auto text-slate-300 dark:text-slate-700" />
                      <p className="text-slate-700 dark:text-slate-200 text-sm font-semibold">
                        {query.trim()
                          ? `No closed ${closedType} IPOs found matching "${query}".`
                          : `There are currently no closed ${closedType} IPOs.`}
                      </p>
                      {query.trim() && renderTabEmptySearchHelper("Closed", closedType, closedMainboardCount + closedSmeCount)}
                      {query.trim() && (
                        <button
                          onClick={() => setQuery("")}
                          className="mt-2 px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-[#334155] transition-colors border-0 cursor-pointer"
                        >
                          Clear search
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {tab === "upcoming" && (() => {
              const upcomingIpos = groupedFiltered("Upcoming");
              let upcomingMainboardCount = 0;
              let upcomingSmeCount = 0;
              const displayedUpcomingIpos = [];
              for (const i of upcomingIpos) {
                if (i.type === "Mainboard") upcomingMainboardCount++;
                else if (i.type === "SME") upcomingSmeCount++;
                if (i.type === upcomingType) displayedUpcomingIpos.push(i);
              }

              return (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-500/10 flex items-center justify-center text-teal-600 dark:text-teal-400">
                        <Calendar size={16} />
                      </div>
                      <h1 className="text-base font-extrabold text-[#0B1F33] dark:text-white tracking-tight">Upcoming IPOs</h1>
                    </div>
                    
                    {/* Mainboard | SME Toggle */}
                    <div className="bg-panel-2 p-0.5 rounded-xl flex items-center border border-line self-start sm:self-auto">
                      <button
                        onClick={() => setUpcomingType("Mainboard")}
                        className={`px-3.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
                          upcomingType === "Mainboard"
                            ? "bg-panel text-ink shadow-card ring-1 ring-line"
                            : "text-muted hover:text-ink bg-transparent"
                        }`}
                      >
                        Mainboard ({upcomingMainboardCount})
                      </button>
                      <button
                        onClick={() => setUpcomingType("SME")}
                        className={`px-3.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
                          upcomingType === "SME"
                            ? "bg-panel text-ink shadow-card ring-1 ring-line"
                            : "text-muted hover:text-ink bg-transparent"
                        }`}
                      >
                        SME ({upcomingSmeCount})
                      </button>
                    </div>
                  </div>

                  {displayedUpcomingIpos.length > 0 ? (
                    <div className="grid sm:grid-cols-2 gap-3">
                      {displayedUpcomingIpos.map((ipo) => (
                        <IPOCard key={ipo.id} ipo={ipo} onOpen={handleSelectIpo} watchlist={watchlist} dark={dark} />
                      ))}
                    </div>
                  ) : (
                    <div className="bg-panel border border-line rounded-2xl p-10 text-center space-y-3">
                      <Calendar size={32} className="mx-auto text-slate-300 dark:text-slate-700" />
                      <p className="text-slate-700 dark:text-slate-200 text-sm font-semibold">
                        {query.trim()
                          ? `No upcoming ${upcomingType} IPOs found matching "${query}".`
                          : `There are currently no upcoming ${upcomingType} IPOs. Please check back later.`}
                      </p>
                      {query.trim() && renderTabEmptySearchHelper("Upcoming", upcomingType, upcomingMainboardCount + upcomingSmeCount)}
                      {query.trim() && (
                        <button
                          onClick={() => setQuery("")}
                          className="mt-2 px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-[#334155] transition-colors border-0 cursor-pointer"
                        >
                          Clear search
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {tab === "allotment" && (
              <AllotmentTab
                query={query}
                onOpen={handleSelectIpo}
                watchlist={watchlist}
                dark={dark}
                tick={tick}
                familyPans={familyPans}
                familyAllotments={familyAllotments}
                onOpenPanManager={() => setPanManagerOpen(true)}
                onCheckFamilyAllotment={(ipo) => setSelectedFamilyIpo(ipo)}
              />
            )}

            {tab === "listed" && (() => {
              const listedIpos = groupedFiltered("Listed");
              let listedMainboardCount = 0;
              let listedSmeCount = 0;
              const displayedListedIpos = [];
              for (const i of listedIpos) {
                if (i.type === "Mainboard") listedMainboardCount++;
                else if (i.type === "SME") listedSmeCount++;
                if (i.type === listedType) displayedListedIpos.push(i);
              }

              return (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-purple-50 dark:bg-purple-500/10 flex items-center justify-center text-purple-600 dark:text-purple-400">
                        <LayoutGrid size={16} />
                      </div>
                      <h1 className="text-base font-extrabold text-[#0B1F33] dark:text-white tracking-tight">Listed IPOs</h1>
                    </div>
                    
                    {/* Mainboard | SME Toggle */}
                    <div className="bg-panel-2 p-0.5 rounded-xl flex items-center border border-line self-start sm:self-auto">
                      <button
                        onClick={() => setListedType("Mainboard")}
                        className={`px-3.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
                          listedType === "Mainboard"
                            ? "bg-panel text-ink shadow-card ring-1 ring-line"
                            : "text-muted hover:text-ink bg-transparent"
                        }`}
                      >
                        Mainboard ({listedMainboardCount})
                      </button>
                      <button
                        onClick={() => setListedType("SME")}
                        className={`px-3.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
                          listedType === "SME"
                            ? "bg-panel text-ink shadow-card ring-1 ring-line"
                            : "text-muted hover:text-ink bg-transparent"
                        }`}
                      >
                        SME ({listedSmeCount})
                      </button>
                    </div>
                  </div>

                  {displayedListedIpos.length > 0 ? (
                    <div className="grid sm:grid-cols-2 gap-3">
                      {displayedListedIpos.map((ipo) => (
                        <IPOCard key={ipo.id} ipo={ipo} onOpen={handleSelectIpo} watchlist={watchlist} dark={dark} />
                      ))}
                    </div>
                  ) : (
                    <div className="bg-panel border border-line rounded-2xl p-10 text-center space-y-3">
                      <Building2 size={32} className="mx-auto text-slate-300 dark:text-slate-700" />
                      <p className="text-slate-700 dark:text-slate-200 text-sm font-semibold">
                        {query.trim()
                          ? `No listed ${listedType} IPOs found matching "${query}".`
                          : `No listed ${listedType} IPOs found.`}
                      </p>
                      {query.trim() && renderTabEmptySearchHelper("Listed", listedType, listedMainboardCount + listedSmeCount)}
                      {query.trim() && (
                        <button
                          onClick={() => setQuery("")}
                          className="mt-2 px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-[#334155] transition-colors border-0 cursor-pointer"
                        >
                          Clear search
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {tab === "gmp" && <GMPTab tick={tick} onOpen={handleSelectIpo} query={query} />}
            {tab === "compare" && <CompareTab onOpen={handleSelectIpo} tick={tick} />}
            {tab === "subscriptions" && <SubscriptionsTab dark={dark} query={query} tick={tick} />}
            {tab === "financials" && <FinancialsTab onOpen={handleSelectIpo} dark={dark} query={query} tick={tick} />}
            {tab === "docs" && <DocumentsTab onOpen={handleSelectIpo} query={query} tick={tick} />}
            {tab === "calculator" && <CalculatorTab tick={tick} onOpen={handleSelectIpo} />}
            {tab === "watchlist" && <WatchlistTab watchlist={watchlist} onOpen={handleSelectIpo} dark={dark} query={query} tick={tick} />}
            {tab === "demat" && <DematTab dark={dark} />}
            {tab === "forex" && (
              <React.Suspense fallback={<SectionSkeleton />}>
              <ForexSection
                dark={dark}
                initialSubTab={forexSubTab}
                onSubTabChange={(st) => {
                  setForexSubTab(st);
                  try { localStorage.setItem("calmcapital-forex-subtab", st); } catch { /* ignore */ }
                }}
              />
              </React.Suspense>
            )}
            {tab === "about" && <AboutPage navigateToTab={navigateToTab} />}
            {tab === "privacy" && <PrivacyPage onBack={() => navigateToTab("overview")} />}
            {tab === "terms" && <TermsPage onBack={() => navigateToTab("overview")} />}
            {tab === "disclaimer" && <DisclaimerPage onBack={() => navigateToTab("overview")} />}
            {tab === "refunds" && <RefundPolicyPage onBack={() => navigateToTab("overview")} />}
            {tab === "contact" && <ContactPage onBack={() => navigateToTab("overview")} />}
                  </>
                )}
              </div>
              </TabErrorBoundary>
            )}
            <Footer dark={dark} navigateToTab={navigateToTab} setOverviewType={setOverviewType} />
          </main>
        </div>
      </div>

      <IPODetail
        ipo={selected && viewMode === "modal" ? selected : null}
        onClose={handleCloseModal}
        watchlist={watchlist}
        dark={dark}
        onOpen={handleSelectIpo}
        onNavigateTab={setTab}
      />

      {/* Family PAN Management Modal */}
      <FamilyPanManagerModal
        isOpen={panManagerOpen}
        onClose={() => setPanManagerOpen(false)}
        familyPans={familyPans}
        dark={dark}
      />

      {/* Multi-PAN Allotment Assistant Modal */}
      {selectedFamilyIpo && (
        <MultiPanAllotmentModal
          ipo={selectedFamilyIpo}
          onClose={() => setSelectedFamilyIpo(null)}
          familyPans={familyPans}
          familyAllotments={familyAllotments}
          onOpenPanManager={() => {
            setSelectedFamilyIpo(null);
            setPanManagerOpen(true);
          }}
          dark={dark}
        />
      )}

      {/* Optional Account Authentication Modal (Email or Mobile) */}
      <AuthModal
        isOpen={auth.authModalOpen}
        onClose={auth.closeAuthModal}
        initialTab={auth.authModalInitialTab}
        dark={dark}
        onNavigateTab={navigateToTab}
      />
    </div>
  );
}

/* =====================================================================
   GLOBAL REUSABLE FOOTER COMPONENT
===================================================================== */
function Footer({ dark, navigateToTab, setOverviewType }) {
  return (
    <footer className="mt-16 border-t pt-10 pb-8 px-5 bg-white dark:bg-canvas rounded-3xl" style={{ borderColor: dark ? "rgb(var(--cc-line))" : "#D9E4EC" }}>
      <div className="grid grid-cols-1 md:grid-cols-12 gap-8 text-[14px]">
        
        {/* Brand Column */}
        <div className="md:col-span-4 space-y-4">
          <div className="flex items-center gap-3">
            <img src="/logo.png" alt="Calm Capital Logo" className="w-9 h-9 object-contain rounded-xl" />
            <div>
              <p className="text-base font-bold tracking-tight text-[#102A43] dark:text-white leading-tight">Calm Capital</p>
              <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500 mt-0.5">Designed by Discipline</p>
            </div>
          </div>
          <p className="leading-relaxed text-[#52667A] dark:text-slate-400 text-[15px]">
            Making Indian IPO information easier to understand, compare and research — all in one place.
          </p>
          
          <div className="flex items-center gap-3 pt-1">
            <a
              href="mailto:yash@calmcapital.space"
              className="text-slate-400 hover:text-[#1c9bda] transition-colors"
              title="Email us"
            >
              <Send size={16} />
            </a>
            <a
              href="https://www.instagram.com/calmcapital_space?utm_source=qr"
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-400 hover:text-[#E1306C] transition-colors"
              title="Follow on Instagram (@calmcapital_space)"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="2" width="20" height="20" rx="5" ry="5"/>
                <circle cx="12" cy="12" r="4"/>
                <circle cx="17.5" cy="6.5" r="0.5" fill="currentColor" stroke="none"/>
              </svg>
            </a>
            <a
              href="https://youtube.com/@calm.capital?si=BLBBI-Ynp0kC791N"
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-400 hover:text-[#FF0000] transition-colors"
              title="Subscribe on YouTube"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22.54 6.42a2.78 2.78 0 0 0-1.95-1.96C18.88 4 12 4 12 4s-6.88 0-8.59.46A2.78 2.78 0 0 0 1.46 6.42 29 29 0 0 0 1 12a29 29 0 0 0 .46 5.58 2.78 2.78 0 0 0 1.95 1.96C5.12 20 12 20 12 20s6.88 0 8.59-.46a2.78 2.78 0 0 0 1.95-1.96A29 29 0 0 0 23 12a29 29 0 0 0-.46-5.58z"/>
                <polygon points="9.75 15.02 15.5 12 9.75 8.98 9.75 15.02" fill="currentColor" stroke="none"/>
              </svg>
            </a>
          </div>
        </div>

        {/* Product Column */}
        <div className="col-span-2 space-y-3">
          <h4 className="font-bold text-[#102A43] dark:text-white text-xs">Product</h4>
          <ul className="space-y-2.5 p-0 m-0 list-none text-[14px]">
            {[
              { label: "Open IPOs", tabId: "open" },
              { label: "Upcoming IPOs", tabId: "upcoming" },
              { label: "Closed IPOs", tabId: "closed" },
              { label: "Listed IPOs", tabId: "listed" },
              { label: "IPO Allotment", tabId: "allotment" },
            ].map(lnk => (
              <li key={lnk.label}>
                <button onClick={() => navigateToTab(lnk.tabId)} className="bg-transparent border-0 p-0 text-[#52667A] hover:text-[#1c9bda] dark:text-slate-400 dark:hover:text-[#1c9bda] transition-colors cursor-pointer text-left text-[14px] font-medium">
                  {lnk.label}
                </button>
              </li>
            ))}
          </ul>
        </div>

        {/* Tools Column */}
        <div className="col-span-2 space-y-3">
          <h4 className="font-bold text-[#102A43] dark:text-white text-xs">Tools</h4>
          <ul className="space-y-2.5 p-0 m-0 list-none text-[14px]">
            {[
              { label: "Market Demand", tabId: "gmp" },
              { label: "IPO Comparison", tabId: "compare" },
              { label: "IPO Subscription", tabId: "subscriptions" },
              { label: "Financials", tabId: "financials" },
              { label: "Profit Calculator", tabId: "calculator" },
              { label: "Watchlist", tabId: "watchlist" },
            ].map(lnk => (
              <li key={lnk.label}>
                <button onClick={() => navigateToTab(lnk.tabId)} className="bg-transparent border-0 p-0 text-[#52667A] hover:text-[#1c9bda] dark:text-slate-400 dark:hover:text-[#1c9bda] transition-colors cursor-pointer text-left text-[14px] font-medium">
                  {lnk.label}
                </button>
              </li>
            ))}
          </ul>
        </div>

        {/* Research Column */}
        <div className="col-span-2 space-y-3">
          <h4 className="font-bold text-[#102A43] dark:text-white text-xs">Research</h4>
          <ul className="space-y-2.5 p-0 m-0 list-none text-[14px]">
            {[
              { label: "DRHP / RHP", tabId: "docs" },
              { label: "IPO Subscriptions", tabId: "subscriptions" },
              { label: "Financial Analysis", tabId: "financials" },
              { label: "Market Demand", tabId: "gmp" },
            ].map(lnk => (
              <li key={lnk.label}>
                <button onClick={() => navigateToTab(lnk.tabId)} className="bg-transparent border-0 p-0 text-[#52667A] hover:text-[#1c9bda] dark:text-slate-400 dark:hover:text-[#1c9bda] transition-colors cursor-pointer text-left text-[14px] font-medium">
                  {lnk.label}
                </button>
              </li>
            ))}
          </ul>
        </div>

        {/* Information Column */}
        <div className="col-span-2 space-y-3">
          <h4 className="font-bold text-[#102A43] dark:text-white text-xs">Information</h4>
          <ul className="space-y-2.5 p-0 m-0 list-none text-[14px]">
            {[
              { label: "About Calm Capital", tabId: "about" },
              { label: "Privacy Policy", tabId: "privacy" },
              { label: "Terms of Use", tabId: "terms" },
              { label: "Disclaimer", tabId: "disclaimer" },
              { label: "Refund & Cancellation", tabId: "refunds" },
              { label: "Contact Us", tabId: "contact" },
            ].map(lnk => (
              <li key={lnk.label}>
                <button onClick={() => navigateToTab(lnk.tabId)} className="bg-transparent border-0 p-0 text-[#52667A] hover:text-[#1c9bda] dark:text-slate-400 dark:hover:text-[#1c9bda] transition-colors cursor-pointer text-left text-[14px] font-medium">
                  {lnk.label}
                </button>
              </li>
            ))}
          </ul>
        </div>

      </div>

      {/* Connect With Us */}
      <div className="mt-8 pt-6 border-t" style={{ borderColor: dark ? "rgb(var(--cc-line))" : "#D9E4EC" }}>
        <h4 className="font-bold text-[#102A43] dark:text-white text-xs mb-4">Connect With Us</h4>
        <div className="flex items-center gap-3">
          {/* Instagram */}
          <a
            href="https://www.instagram.com/calmcapital_space?utm_source=qr"
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center gap-2 px-4 py-2.5 rounded-xl border transition-all duration-200 no-underline"
            style={{ borderColor: dark ? "rgba(225,48,108,0.25)" : "rgba(225,48,108,0.2)", background: dark ? "rgba(225,48,108,0.06)" : "rgba(225,48,108,0.04)" }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#E1306C" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="2" width="20" height="20" rx="5" ry="5"/>
              <circle cx="12" cy="12" r="4"/>
              <circle cx="17.5" cy="6.5" r="0.5" fill="#E1306C" stroke="none"/>
            </svg>
            <span className="text-[13px] font-semibold text-[#E1306C] group-hover:text-[#c1175a] transition-colors">Instagram</span>
          </a>

          {/* YouTube */}
          <a
            href="https://youtube.com/@calm.capital?si=BLBBI-Ynp0kC791N"
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center gap-2 px-4 py-2.5 rounded-xl border transition-all duration-200 no-underline"
            style={{ borderColor: dark ? "rgba(255,0,0,0.25)" : "rgba(255,0,0,0.2)", background: dark ? "rgba(255,0,0,0.06)" : "rgba(255,0,0,0.04)" }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FF0000" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22.54 6.42a2.78 2.78 0 0 0-1.95-1.96C18.88 4 12 4 12 4s-6.88 0-8.59.46A2.78 2.78 0 0 0 1.46 6.42 29 29 0 0 0 1 12a29 29 0 0 0 .46 5.58 2.78 2.78 0 0 0 1.95 1.96C5.12 20 12 20 12 20s6.88 0 8.59-.46a2.78 2.78 0 0 0 1.95-1.96A29 29 0 0 0 23 12a29 29 0 0 0-.46-5.58z"/>
              <polygon points="9.75 15.02 15.5 12 9.75 8.98 9.75 15.02" fill="#FF0000" stroke="none"/>
            </svg>
            <span className="text-[13px] font-semibold text-[#FF0000] group-hover:text-[#cc0000] transition-colors">YouTube</span>
          </a>
        </div>
      </div>

      {/* Google Authentication & Data Transparency Card */}
      <div className="mt-8 p-5 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200/80 dark:border-white/5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <h4 className="text-xs font-semibold text-[#102A43] dark:text-white">
              Institutional Google Sign-In &amp; Privacy Framework
            </h4>
          </div>
          <span className="text-[10px] font-bold text-slate-400 font-mono">
            Zero Passwords • 100% Encrypted
          </span>
        </div>
        <p className="text-[12px] text-slate-500 dark:text-slate-400 leading-relaxed">
          Calm Capital offers 1-click Google authentication solely to isolate your private Forex Trading Journal and synchronize your Family PAN Vault across devices. In compliance with the Google API Services User Data Policy: we only access your verified basic profile (Name, Gmail address, and profile photo). We <strong>never</strong> request inbox access, read your emails, or share your data with advertisers, third-party brokers, or data brokers.
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
            ✓ 256-Bit SSL Encrypted
          </span>
          <span>•</span>
          <span className="flex items-center gap-1 text-[#1c9bda]">
            ✓ Zero Password Storage
          </span>
          <span>•</span>
          <span className="flex items-center gap-1 text-teal-600 dark:text-teal-400">
            ✓ Complete Data Isolation
          </span>
        </div>
      </div>

      <div className="mt-6 pt-5 border-t flex flex-col md:flex-row md:items-center md:justify-between gap-4" style={{ borderColor: dark ? "rgb(var(--cc-line))" : "#D9E4EC" }}>
        <p className="text-[13px] text-slate-400 dark:text-slate-500">
          © 2026 Calm Capital. All rights reserved.
        </p>
        <div className="flex gap-4 text-[13px]">
          <button onClick={() => navigateToTab("privacy")} className="bg-transparent border-0 p-0 text-slate-400 hover:text-[#1c9bda] cursor-pointer text-[13px]">Privacy Policy</button>
          <button onClick={() => navigateToTab("terms")} className="bg-transparent border-0 p-0 text-slate-400 hover:text-[#1c9bda] cursor-pointer text-[13px]">Terms of Use</button>
          <button onClick={() => navigateToTab("disclaimer")} className="bg-transparent border-0 p-0 text-slate-400 hover:text-[#1c9bda] cursor-pointer text-[13px]">Disclaimer</button>
          <button onClick={() => navigateToTab("refunds")} className="bg-transparent border-0 p-0 text-slate-400 hover:text-[#1c9bda] cursor-pointer text-[13px]">Refunds</button>
          <button onClick={() => navigateToTab("contact")} className="bg-transparent border-0 p-0 text-slate-400 hover:text-[#1c9bda] cursor-pointer text-[13px]">Contact</button>
        </div>
      </div>

      <p className="text-[11px] text-slate-400 dark:text-slate-500 leading-relaxed mt-4 border-t pt-4" style={{ borderColor: dark ? "rgba(255,255,255,0.04)" : "#D9E4EC" }}>
        Calm Capital is an informational platform providing IPO-related data and research tools. Information such as live subscription figures may change until the issue closes. Nothing on this platform constitutes investment advice or a recommendation to buy or sell securities.
      </p>
    </footer>
  );
}

/* =====================================================================
   REACT ERROR BOUNDARY FOR IPO DETAILS
===================================================================== */
// One section crashing must not take down the whole app (and, because the
// last tab is restored on reload, keep crashing after "Reload"). Keyed by
// tab, so switching sections clears the error.
class TabErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error("[TabErrorBoundary] Caught error:", error, errorInfo);
    if (isStaleBuildError(error)) reloadForNewVersion();
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="bg-panel border border-line rounded-3xl p-10 text-center space-y-4 my-6 shadow-sm">
        <AlertTriangle size={42} className="mx-auto text-amber-500" />
        <h2 className="text-xl font-bold text-slate-800 dark:text-white tracking-tight">This section hit a problem</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed font-medium">
          The rest of Calm Capital is working. Try this section again, or head back to the overview.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            onClick={() => this.setState({ hasError: false })}
            className="px-5 py-2.5 rounded-xl bg-[#1c9bda] text-white text-xs font-bold shadow-md hover:brightness-110 cursor-pointer border-0"
          >
            Try again
          </button>
          <button
            onClick={() => { this.setState({ hasError: false }); this.props.onHome?.(); }}
            className="px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-white text-xs font-bold hover:bg-slate-200 cursor-pointer border border-line"
          >
            Go to Overview
          </button>
        </div>
      </div>
    );
  }
}

class IpoErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("[IpoErrorBoundary] Caught error:", error, errorInfo);
    if (isStaleBuildError(error)) reloadForNewVersion();
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="bg-panel border border-line rounded-3xl p-10 text-center space-y-4 my-6 shadow-sm">
          <AlertTriangle size={42} className="mx-auto text-amber-500" />
          <h2 className="text-xl font-bold text-slate-800 dark:text-white tracking-tight">
            Unable to load this IPO
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed font-medium">
            We couldn't display some details for this IPO right now. Please try again or return to the main dashboard.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              onClick={() => {
                this.setState({ hasError: false, error: null });
                if (this.props.onBack) this.props.onBack();
              }}
              className="px-5 py-2.5 rounded-xl bg-[#1c9bda] text-white text-xs font-bold shadow-md hover:brightness-110 cursor-pointer border-0"
            >
              Back to IPOs
            </button>
            <button
              onClick={() => this.setState({ hasError: false, error: null })}
              className="px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-white text-xs font-bold hover:bg-slate-200 cursor-pointer border border-line"
            >
              Try Again
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/* =====================================================================
   ABOUT CALM CAPITAL PAGE
===================================================================== */
function AboutPage({ navigateToTab }) {
  return (
    <div className="space-y-8 max-w-4xl mx-auto py-2">
      {/* Hero Banner */}
      <div className="relative rounded-3xl overflow-hidden glass border border-slate-205 dark:border-white/5 p-8 md:p-10 text-center space-y-4">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-[#1c9bda]/10 text-[#1c9bda] dark:bg-[#1c9bda]/20 dark:text-[#52b1e4] mx-auto">
          Designed by Discipline
        </div>
        <h1 className="text-3xl md:text-4xl font-black text-slate-855 dark:text-white tracking-tight leading-tight">
          About Calm Capital
        </h1>
        <p className="text-base text-slate-600 dark:text-slate-300 max-w-2xl mx-auto leading-relaxed font-medium">
          Calm Capital is an independent information and research platform built to make Indian IPO research simpler, clearer and easier to access.
        </p>
      </div>

      {/* What You Can Research Section */}
      <div className="bg-panel border border-line rounded-3xl p-6 md:p-8 space-y-6">
        <div className="space-y-2">
          <h2 className="text-lg font-bold text-slate-855 dark:text-white tracking-tight">
            Comprehensive IPO Intelligence
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Calm Capital brings together all essential IPO metrics into one clean, structured dashboard. On our platform, investors and researchers can find:
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {[
            "Calm Capital Score (backtested checklist)",
            "Live subscription by investor category",
            "Allotment information & registrar links",
            "IPO timelines & important dates",
            "Company overview & business highlights",
            "Financial performance from offer documents",
            "IPO structure & share allocation",
            "Official DRHP / RHP documents",
            "Interactive IPO lot size calculator",
            "Listing-day performance of past IPOs",
            "Mainboard & SME IPO tracking",
            "IPO comparison & research tools",
          ].map((item, idx) => (
            <div key={idx} className="p-3.5 rounded-2xl bg-slate-50/70 dark:bg-white/[0.02] border border-line flex items-center gap-2.5">
              <span className="w-5 h-5 rounded-full bg-[#1c9bda]/10 text-[#1c9bda] flex items-center justify-center font-bold text-xs shrink-0">✓</span>
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{item}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Why Calm Capital Section */}
      <div className="bg-panel border border-line rounded-3xl p-6 md:p-8 space-y-6">
        <div className="space-y-2">
          <h2 className="text-lg font-bold text-slate-855 dark:text-white tracking-tight">
            Why Calm Capital?
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            We built Calm Capital to eliminate clutter and provide disciplined IPO research tools.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[
            {
              title: "Everything in One Place",
              desc: "No need to jump between multiple stock exchange filings, news portals, and registrar sites.",
            },
            {
              title: "Easy to Understand",
              desc: "Complex IPO structures, price bands, and allocation quotas are presented in clean, visual formats.",
            },
            {
              title: "Research-Focused",
              desc: "Designed specifically to help users evaluate company business models and financial health.",
            },
            {
              title: "Mainboard + SME Coverage",
              desc: "Track both Mainboard and SME category public issues with seamless category filtering.",
            },
            {
              title: "Data-Driven Insights",
              desc: "Multi-source verified subscription numbers, lot calculations, and timeline tracking.",
            },
            {
              title: "Built for Informed Research",
              desc: "Calm Capital provides objective information and analytical tools, not investment recommendations.",
            },
          ].map((feature, idx) => (
            <div key={idx} className="p-4 rounded-2xl bg-slate-50/50 dark:bg-white/[0.01] border border-line space-y-1.5">
              <h3 className="text-sm font-bold text-[#102A43] dark:text-white">{feature.title}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{feature.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Call to Action Section */}
      <div className="rounded-3xl p-8 bg-brand/10 border border-[#1c9bda]/20 text-center space-y-4">
        <h2 className="text-xl font-bold text-slate-855 dark:text-white">
          Ready to start your IPO research?
        </h2>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            onClick={() => navigateToTab("open")}
            className="px-6 py-3 rounded-2xl bg-[#1c9bda] text-white text-xs font-bold shadow-md hover:brightness-110 transition-all cursor-pointer border-0"
          >
            Explore Open IPOs →
          </button>
          <button
            onClick={() => navigateToTab("overview")}
            className="px-6 py-3 rounded-2xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-white text-xs font-bold hover:bg-slate-200 dark:hover:bg-white/20 transition-all cursor-pointer border border-line"
          >
            Explore All IPOs →
          </button>
        </div>
      </div>
    </div>
  );
}

/* =====================================================================
   LEGAL INFORMATION PAGES (Privacy, Terms, Disclaimer)
===================================================================== */
function LegalHeader({ title, onBack }) {
  return (
    <div className="border-b border-line pb-4 mb-6">
      <button
        onClick={onBack}
        className="flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white transition-colors cursor-pointer border-0 bg-transparent mb-3 animate-pulse"
      >
        ← Back to Dashboard
      </button>
      <h1 className="text-2xl md:text-3xl font-black text-slate-850 dark:text-white tracking-tight leading-tight">
        {title}
      </h1>
    </div>
  );
}

function PrivacyPage({ onBack }) {
  return (
    <div className="bg-panel border border-line rounded-3xl p-6 md:p-8 space-y-6">
      <LegalHeader title="Privacy Policy" onBack={onBack} />
      
      <div className="text-[15px] leading-relaxed text-slate-655 dark:text-slate-350 space-y-6">
        <p>
          At Calm Capital, accessible from calmcapital.space, one of our main priorities is the privacy of our visitors. This Privacy Policy document contains types of information that is collected and recorded by Calm Capital and how we use it.
        </p>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">1. Information We Collect</h2>
          <p>
            We collect information in the following ways when you use our platform:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li><strong>Usage Data:</strong> We automatically collect information about how you interact with our platform (such as tabs clicked, pages viewed, and timing).</li>
            <li><strong>Device Information:</strong> We collect technical parameters including browser type, operating system version, screen resolution, and theme preference (light/dark mode).</li>
            <li><strong>Watchlist Data:</strong> If you use our watchlist feature, your selections are stored locally in your browser's local storage. This data never leaves your device unless you backup/sync it explicitly.</li>
          </ul>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">2. How We Use Your Information</h2>
          <p>
            We use the collected information to:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Provide, operate, and maintain the platform's core dashboard, metrics, and tools.</li>
            <li>Improve, personalize, and expand platform usability and layout.</li>
            <li>Understand and analyze how you navigate the site to refine page load times and user experience.</li>
            <li>Monitor and prevent technical issues, performance bottlenecks, or security abnormalities.</li>
          </ul>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">3. Cookies & Local Storage</h2>
          <p>
            Like any other website, Calm Capital uses cookies and browser local storage. These are used to store information including visitors' preferences, such as selected theme (light/dark), watchlist items, and the last active dashboard tab. This allows us to provide a consistent, fast, and high-quality user experience without requiring users to log in or create an account.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">4. Web Analytics</h2>
          <p>
            We may use third-party analytics services (such as Google Analytics) to monitor and analyze the use of our service. These services track page views, tab visits, and search query terms. This data helps us understand search trends and optimize search index crawlability.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">5. External Links</h2>
          <p>
            Our service contains links to external websites that are not operated by us (for example, official SEBI filing links or registrar allotment websites). If you click on a third-party link, you will be directed to that third party's site. We strongly advise you to review the Privacy Policy of every site you visit, as we have no control over and assume no responsibility for their content or policies.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">6. Google Sign-In &amp; Gmail Data Privacy</h2>
          <p>
            Calm Capital offers Google Single Sign-On (SSO) as an optional convenience to isolate your private Forex Trading Journal and synchronize your Family PAN Vault across devices. In strict compliance with Google API Services User Data Policies:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li><strong>Requested Scopes:</strong> We only access standard Google OAuth profile identity scopes (your Name, verified Gmail address, and profile photo URL).</li>
            <li><strong>Zero Inbox or File Access:</strong> We never request, read, or process your personal Gmail messages, attachments, Google Drive files, calendar events, or contacts.</li>
            <li><strong>No Data Monetization or Resale:</strong> Your Google identity and trading journal data are encrypted and strictly private. We never share, rent, or sell your email address or activity to third parties, brokerages, or advertisers.</li>
          </ul>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">6. Forex Trading Journal &amp; Calculator Privacy</h2>
          <p>
            When you use our Global Forex Desk, Trading Journal, or Profit &amp; Position Size Calculators:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li><strong>Local &amp; Vault Storage:</strong> Trade entries, lot sizes, currency pairs, stop-loss levels, and journal notes are stored client-side in your device's browser memory or isolated user cloud vault.</li>
            <li><strong>No Strategy Sharing:</strong> Calm Capital never reads, monitors, transmits, or sells your proprietary trading strategies, win rates, or trade logs to third-party brokers, prop firms, or advertisers.</li>
            <li><strong>Prop Account Simulation:</strong> Any prop firm challenge levels ($5,000 to $200,000) or demo balances you configure are simulated parameters for mathematical discipline tracking.</li>
          </ul>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">7. Contact Information</h2>
          <p>
            If you have any questions or suggestions about our Privacy Policy, do not hesitate to contact us at <a href="mailto:yash@calmcapital.space" className="text-[#1c9bda] hover:underline font-semibold">yash@calmcapital.space</a>.
          </p>
        </div>
      </div>
    </div>
  );
}

function TermsPage({ onBack }) {
  return (
    <div className="bg-panel border border-line rounded-3xl p-6 md:p-8 space-y-6">
      <LegalHeader title="Terms of Use" onBack={onBack} />
      
      <div className="text-[15px] leading-relaxed text-slate-655 dark:text-slate-350 space-y-6">
        <p>
          Welcome to Calm Capital. By accessing and using our website (calmcapital.space), you agree to comply with and be bound by the following Terms of Use. If you disagree with any part of these terms, please do not use our service.
        </p>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">1. Informational Nature of Platform</h2>
          <p>
            Calm Capital is a platform designed purely for educational and informational purposes. All information provided, including subscription multiples, allotment schedules, and financial summaries, is compiled from publicly available data sources. We do not provide investment, tax, or legal advice.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">2. User Responsibility</h2>
          <p>
            You acknowledge that any investment decisions you make are solely your responsibility. You should perform your own research, verify all metrics against official regulatory filings, and consult a certified SEBI-registered financial advisor before applying for any IPO or buying/selling securities.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">3. Data Accuracy & Limitations</h2>
          <p>
            While we strive to keep all metrics up to date and correct, we do not guarantee the completeness, accuracy, reliability, or availability of the information on the website. Live metrics such as subscription figures change during bidding and are final only after the issue closes.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">4. Intellectual Property</h2>
          <p>
            All logos, branding, layout designs, calculator tools, and software logic on Calm Capital are the intellectual property of the platform developers unless otherwise specified. You may view and print content for personal, non-commercial use only.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">4. Global Forex Desk &amp; Analytical Tools Terms</h2>
          <p>
            The Forex section—including live currency rates, economic calendar feeds, pip and position sizing calculators, and discipline trading journals—is designed strictly as an educational and mathematical modeling utility:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li><strong>Not a Broker or Exchange:</strong> Calm Capital does not execute currency trades, operate an electronic trading platform (ETP), hold client margins, accept financial deposits, or act as an intermediary or dealer.</li>
            <li><strong>Jurisdictional Compliance:</strong> Users are solely responsible for ensuring their trading activities comply with applicable regional laws. For Indian residents, foreign currency derivative transactions are governed strictly by the Reserve Bank of India (RBI) under FEMA; trading on unapproved electronic trading platforms is prohibited by law.</li>
            <li><strong>Simulated Modeling:</strong> Calculators provide theoretical estimates based on interbank pricing algorithms and standard contract multipliers. Market slippage, spreads, and broker commission structures may vary in live execution.</li>
          </ul>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">5. Limitation of Liability</h2>
          <p>
            In no event shall Calm Capital, its developers, or its affiliates be liable for any direct, indirect, special, or consequential damages or financial losses arising out of or in connection with the use of the platform or the reliance on any data presented.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">6. Google Sign-In &amp; User Accounts</h2>
          <p>
            By opting into Google Sign-In, you authorize Calm Capital to verify your identity via Google Identity Services to unlock authenticated features (your private Discipline Trading Journal and synchronized Family PAN Vault). You remain responsible for maintaining the security of your Google account credentials. Calm Capital is not responsible for any unauthorized activity resulting from a compromised Google account.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">7. Contact</h2>
          <p>
            If you have any questions, concerns, feedback, or requests regarding these Terms of Use or the Calm Capital platform, you can contact us at:
          </p>
          <p className="font-semibold">
            Email:{" "}
            <a href="mailto:yash@calmcapital.space" className="text-[#1c9bda] hover:underline font-semibold">yash@calmcapital.space</a>
          </p>
        </div>
      </div>
    </div>
  );
}

function RefundPolicyPage({ onBack }) {
  return (
    <div className="bg-panel border border-line rounded-3xl p-6 md:p-8 space-y-6">
      <LegalHeader title="Refund & Cancellation Policy" onBack={onBack} />
      <div className="text-[15px] leading-relaxed text-slate-655 dark:text-slate-350 space-y-6">
        <p className="text-xs text-muted">Last updated: 18 December 2026</p>
        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">1. What you are buying</h2>
          <p>Calm Capital Premium is a digital subscription that unlocks Premium features on calmcapital.space for a fixed period: 30 days (Monthly plan) or 365 days (Yearly plan). Each purchase is a one-time payment. Access is linked to the Google account you are signed in with and starts immediately after a successful payment.</p>
        </div>
        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">2. Cancellation</h2>
          <p>Plans do not renew automatically and we never charge you again without a new purchase. There is nothing to cancel: if you do not buy again, Premium access simply ends when your current period expires.</p>
        </div>
        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">3. Refunds</h2>
          <p>Because Premium is digital content that is delivered instantly, payments are non-refundable once access has been activated, including for partially used periods.</p>
          <p>We will refund you in full in these cases:</p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>You were charged more than once for the same purchase (duplicate payment).</li>
            <li>Money was debited but Premium was not activated on your account and we are unable to activate it.</li>
            <li>You were charged an incorrect amount because of a technical error on our side.</li>
          </ul>
        </div>
        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">4. How to request a refund</h2>
          <p>Email <a href="mailto:yash@calmcapital.space" className="text-[#1c9bda] hover:underline font-semibold">yash@calmcapital.space</a> within 7 days of the payment with the Google account email you used and the Razorpay payment ID (shown in your payment confirmation). We reply within 2 working days.</p>
          <p>Approved refunds are made to the original payment method through Razorpay and usually reach you within 5–7 working days, depending on your bank.</p>
        </div>
        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">5. Failed payments</h2>
          <p>If a payment fails but money is debited, your bank or Razorpay normally reverses it automatically within 5–7 working days. If it has not been reversed after that, contact us and we will help.</p>
        </div>
      </div>
    </div>
  );
}

function ContactPage({ onBack }) {
  return (
    <div className="bg-panel border border-line rounded-3xl p-6 md:p-8 space-y-6">
      <LegalHeader title="Contact Us" onBack={onBack} />
      <div className="text-[15px] leading-relaxed text-slate-655 dark:text-slate-350 space-y-6">
        <p>Questions about Calm Capital, your Premium subscription, a payment or a refund? Email us and we will get back to you within 2 working days.</p>
        <div className="rounded-2xl border border-line bg-panel-2 p-5">
          <p className="text-xs text-muted">Email</p>
          <a href="mailto:yash@calmcapital.space" className="text-lg text-[#1c9bda] hover:underline font-semibold">yash@calmcapital.space</a>
          <p className="text-xs text-muted mt-3">For payment issues, include the Google account email you signed in with and your Razorpay payment ID.</p>
        </div>
        <p className="text-sm">See also our <a href="/refund-policy" className="text-[#1c9bda] hover:underline">Refund &amp; Cancellation Policy</a>, <a href="/terms" className="text-[#1c9bda] hover:underline">Terms of Use</a> and <a href="/privacy" className="text-[#1c9bda] hover:underline">Privacy Policy</a>.</p>
      </div>
    </div>
  );
}

function DisclaimerPage({ onBack }) {
  return (
    <div className="bg-panel border border-line rounded-3xl p-6 md:p-8 space-y-6">
      <LegalHeader title="Regulatory Disclaimer" onBack={onBack} />
      
      <div className="text-[15px] leading-relaxed text-slate-655 dark:text-slate-350 space-y-6">
        <div className="p-4 bg-amber-500/5 border border-amber-500/20 rounded-2xl">
          <p className="font-bold text-amber-800 dark:text-amber-400 flex items-center gap-1.5 text-sm">
            <AlertTriangle size={15} /> SEBI Regulatory Status Disclosure
          </p>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed font-semibold">
            Calm Capital is a platform focused on making IPO research and statistics easy to understand. We are NOT registered with the Securities and Exchange Board of India (SEBI) as a certified investment adviser, research analyst, or portfolio manager. Nothing on this website constitutes a recommendation to subscribe, apply, purchase, or trade in any securities market offerings.
          </p>
        </div>
        <div className="p-4 bg-blue-500/5 border border-blue-500/20 rounded-2xl">
          <p className="font-bold text-blue-800 dark:text-blue-400 flex items-center gap-1.5 text-sm">
            <Globe size={15} /> Global Forex &amp; Macro Regulatory Warning
          </p>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed font-semibold">
            Calm Capital provides currency rate data, economic calendars, and mathematical calculators strictly for educational and discipline tracking purposes. Forex, CFD, and leveraged derivatives trading carry substantial risk of loss and are not appropriate for all investors. Indian residents must strictly adhere to RBI and FEMA regulations regarding permitted currency pairs and authorized domestic exchanges.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">1. Informational & Educational Scope</h2>
          <p>
            All materials published on Calm Capital—including financial highlights, debt ratios, allotment timelines, subscription counts, and Calm Capital Scores—are for informational and educational purposes only. They are not intended as financial advisory, nor do they constitute a solicitation or offer to buy or sell securities.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">2. Subscription &amp; Score Disclaimer</h2>
          <p>
            Subscription figures are the official bid-to-offer multiples published by NSE and BSE; they change during bidding and are final only after the issue closes. The Calm Capital Score is a rules-based checklist built from these figures and the company's offer document, tested on past IPOs. Past results do not guarantee future listings. Calm Capital does not publish grey-market premiums and does not facilitate or encourage any off-market trading of IPO shares. Listing gains are never guaranteed.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">3. Data Source Accuracy</h2>
          <p>
            Data presented on Calm Capital is sourced from public records, registrar portals, news publications, and official exchange websites. Although we employ multi-source verification and crosscheck metrics, errors may occasionally occur. Before taking action, you should check the official Draft Red Herring Prospectus (DRHP) or Red Herring Prospectus (RHP) filed with SEBI or exchange portals.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">4. No Investment Guarantees</h2>
          <p>
            We do not make guarantees, assurances, or predictions regarding the accuracy, completeness, listing price, allotment odds, or performance of any IPO. Bidding for IPOs involves risk, and you may lose part or all of your invested capital. You must consult with a certified financial advisor to assess your risk profile before investing.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">5. Global Forex Desk &amp; RBI FEMA Regulatory Compliance</h2>
          <p>
            Foreign exchange (Forex) rate tracking, economic calendars, pip calculators, and discipline trading journals provided on Calm Capital are exclusively for analytical simulation, educational modeling, and personal discipline record-keeping. Under Reserve Bank of India (RBI) circulars and the Foreign Exchange Management Act (FEMA), Indian residents are strictly prohibited from trading foreign currencies on unapproved electronic trading platforms (ETPs) or remitting funds abroad for speculative margin FX trading. Resident Indian users must trade only RBI-approved currency derivative pairs (e.g. USDINR, EURINR, GBPINR, JPYINR) through SEBI-registered brokers on recognized Indian exchanges (NSE/BSE). Calm Capital does not provide trading execution, broker services, margin facilities, or foreign remittances.
          </p>
        </div>
      
        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">6. Contact for Legal &amp; Compliance Queries</h2>
          <p>
            For any regulatory, compliance, or data inquiries, reach out directly to:
          </p>
          <p className="font-semibold">
            Email:{" "}
            <a href="mailto:yash@calmcapital.space" className="text-[#1c9bda] hover:underline font-semibold">yash@calmcapital.space</a>
          </p>
        </div>

      </div>
    </div>
  );
}
