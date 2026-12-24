/**
 * Pure IPO logic shared by the website (App.jsx) and the server (Premium
 * email digest, similar-past-IPOs API): name cleanup, live status, financials,
 * the CalmCapital Score, Listing Strength and Market Demand validity.
 * No React and no browser APIs here, so api/ functions can import it.
 */
const price = (i) => i.priceMax || i.priceMin;
// Same as App's getComputedStatus(ipo) with no explicit date.
const getComputedStatus = (ipo) => (!ipo ? "Upcoming" : ipo.status || liveStatus(ipo, new Date()));

export const cleanCompanyName = (name) => {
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
/** The ONE tracker-support rule for Market Demand, shared by the pipeline
 *  (update-market-demand, sanitize-and-sync) and the site. Trackers are IPOWiz +
 *  IPOGyani only: lower of the two ("median"), or the one that quotes ("single"). */
export const marketDemandBacked = (md) => !!md && typeof md.value === "number" && Number.isFinite(md.value) && (md.ok === true || md.agree >= 3 || (["median", "single", "consensus"].includes(md.mode) && md.of >= 1));

/** Market Demand ends when the actual listing price is known, or after the listing day. */
export function marketDemandOver(ipo, now = Date.now()) {
  if (Number(ipo?.listedAt) > 0) return true;
  const today = new Date(now + 5.5 * 3600e3).toISOString().slice(0, 10);
  return !!(ipo?.listing && String(ipo.listing).slice(0, 10) < today) || (ipo?.status === "Listed" && !ipo?.listing);
}

export function validMarketDemand(ipo) {
  const md = ipo?.marketDemand;
  if (!marketDemandBacked(md)) return null;
  const age = Date.now() - Date.parse(md.at || 0);
  if (!(age >= 0 && age < 26 * 3600e3)) return null;
  // Hidden once the real listing price is in (or the listing day has passed). On the
  // listing morning (status Listed, no price yet, before ~10 AM) it stays visible.
  if (marketDemandOver(ipo)) return null;
  const price = ipo.priceMax || ipo.priceMin;
  const pct = price ? Math.round((md.value / price) * 10000) / 100 : null;
  // Estimates only (labelled "est." everywhere): issue price + Market Demand,
  // and Market Demand x shares in one lot.
  const estListing = price ? Math.round((price + md.value) * 100) / 100 : null;
  const lot = Number(ipo.lot) > 0 ? Number(ipo.lot) : null;
  const lotProfit = lot ? Math.round(md.value * lot) : null;
  return { value: md.value, pct, ok: true, agree: md.agree, of: md.of || md.agree, mode: md.mode || "consensus", at: md.at, estListing, lot, lotProfit };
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


// Computes the IPO's status live from today's date instead of a fixed field,
// so "Open"/"Upcoming"/"Closed"/"Listed" is always correct for whatever day
// the dashboard is opened on — not just the day the data was last refreshed.
export function liveStatus(ipo, today) {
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


/** Replaces legacy `fin` with the verified offer-document record (financials.json item). */
export function applyDocFinancials(ipo, rec) {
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


// Validates financial data objects to ensure accuracy and consistency.
// Returns a validated fin object, or null (N/A) if verification fails.
export function validateFinancials(ipo) {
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
export function companyTokens(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/\b(limited|ltd|pvt|private|and|&|the|of|india|co|company|corporation|corp)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

/** True when two IPO names refer to the same company (prevents DRHP stub duplicates). */
export function isSameCompanyName(a, b) {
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
export function dedupeIpoList(ipos) {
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


/**
 * Server-side equivalent of App's getLiveIPOS(): baseline ipos.json + the
 * live-data.json overlay + verified financials, with live status, validated
 * financials and fresh Market Demand only. (No visibility filter.)
 */
export function mergeIpos({ base = [], overlay = {}, finDocs = {}, now = new Date() }) {
  const map = new Map();
  for (const ipo of base) {
    const key = ipo && (ipo.id || ipo.slug);
    if (key) map.set(key, { ...ipo, company: cleanCompanyName(ipo.company || ipo.name), name: cleanCompanyName(ipo.name || ipo.company) });
  }
  for (const [id, patch] of Object.entries(overlay || {})) {
    if (!id || !patch) continue;
    const existing = map.get(id);
    let merged = existing
      ? { ...existing, ...patch, sub: patch.sub ? { ...(existing.sub || {}), ...patch.sub } : existing.sub }
      : { id, company: patch.company || patch.name || id, type: patch.type || "SME", ...patch };
    merged.company = cleanCompanyName(merged.company);
    merged.name = cleanCompanyName(merged.name);
    map.set(id, merged);
  }
  const list = [...map.values()].map((m) => {
    const x = applyDocFinancials({ ...m, status: liveStatus(m, now) }, finDocs[m.id]);
    if (x.status !== "Listed") { x.listedAt = null; x.currentPrice = null; }
    x.gmp = null; x.estListing = null; x.gmpHistory = [];
    x.marketDemand = validMarketDemand(x);
    if (x.fin) x.fin = validateFinancials(x);
    return x;
  });
  return dedupeIpoList(list);
}
