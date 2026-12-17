// Backtest: which simple, explainable rules pick mainboard IPOs that close
// listing day at least +5% above the official issue price?
//
//   node scripts/backtest/analyze.mjs
// Reads  scripts/backtest/data/verified.json (IPO Central data + NSE bhavcopy check)
// Writes scripts/backtest/data/results.json and prints a report.
//
// Ground truth = NSE bhavcopy: listing-day CLOSE vs official issue price.
// Rules are chosen on 2016-2022 ("train") and then checked, unchanged, on
// 2023-2026 ("test") so we don't fit the score to noise.

import { readFile, writeFile } from "node:fs/promises";

const DATA = new URL("./data/", import.meta.url);
const all = JSON.parse(await readFile(new URL("verified.json", DATA), "utf8"));
const TARGET = 5;

// "(64.4)" -> -64.4, "1,234.5" -> 1234.5, "–" -> null, "37.07 – 39.10" -> 39.10 (upper)
function val(s) {
  if (s == null) return null;
  const t = String(s).replace(/,/g, "").trim();
  if (!t || /^[-–—]+$/.test(t) || /n\.?a/i.test(t)) return null;
  const neg = /^\(.*\)$/.test(t) || /^-\s*\d/.test(t);
  const nums = t.match(/\d+(\.\d+)?/g);
  if (!nums) return null;
  const v = Number(nums[nums.length - 1]);
  return neg ? -v : v;
}
// Index of the latest full financial year column (skip H1 / 9M / Q / stub periods).
function lastFullFy(years) {
  for (let i = years.length - 1; i >= 0; i--) {
    const y = String(years[i] || "");
    if (/(h1|h2|9m|6m|3m|q[1-4]|month|stub|dec|sep|jun)/i.test(y)) continue;
    if (/(fy|20\d\d|mar)/i.test(y)) return i;
  }
  return -1;
}

function features(r) {
  const s = r.sub || {};
  const f = { qib: s.qib ?? null, nii: s.nii ?? null, retail: s.retail ?? null, total: s.total ?? null };
  const fin = r.fin;
  if (fin && fin.years?.length) {
    const i = lastFullFy(fin.years);
    if (i >= 0) {
      const rev = val(fin.revenue[i]), pat = val(fin.profit[i]);
      const revPrev = i > 0 ? val(fin.revenue[i - 1]) : null, patPrev = i > 0 ? val(fin.profit[i - 1]) : null;
      f.fy = fin.years[i];
      f.rev = rev; f.pat = pat;
      f.margin = rev && pat != null ? (pat / rev) * 100 : null;
      f.revGrowth = rev != null && revPrev ? ((rev - revPrev) / Math.abs(revPrev)) * 100 : null;
      f.patGrowth = pat != null && patPrev ? ((pat - patPrev) / Math.abs(patPrev)) * 100 : null;
      // profitable in each of the full years shown (max 3)
      const fullIdx = fin.years.map((y, k) => k).filter((k) => k <= i).slice(-3);
      const pats = fullIdx.map((k) => val(fin.profit[k]));
      f.profitAllYears = pats.length >= 2 && pats.every((p) => p != null && p > 0);
    }
  }
  const ra = r.ratios;
  if (ra && ra.years?.length) {
    const i = lastFullFy(ra.years);
    const j = i >= 0 ? i : ra.years.length - 1;
    // PE on the issue price is usually only filled for the last column
    const pes = ra.pe.map(val).filter((v) => v != null);
    f.pe = pes.length ? pes[pes.length - 1] : null;
    f.ronw = val(ra.ronw[j]);
  }
  return f;
}

// Second source: IPOs where IPO Central and our own stored exchange figures
// disagree by more than 5% on any category are excluded (we can't tell which is right).
let conflicts = new Set();
try {
  const cc = JSON.parse(await readFile(new URL("crosscheck.json", DATA), "utf8"));
  for (const x of cc.rows) for (const v of Object.values(x.fields)) if (Math.abs(v.ipoCentral - v.ours) > Math.max(0.05, 0.05 * Math.abs(v.ours))) conflicts.add(x.name);
} catch { /* no cross-check file */ }
const dOf = (c) => { const m = String(c || "").match(/\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}/); return m ? Date.parse(m[0] + " UTC") : NaN; };

// Universe: NSE-verified mainboard listings, no InvITs/REITs.
const rows = [];
const dropped = { excluded: 0, noNse: 0, noSub: 0, subDateMismatch: 0, sourceConflict: 0 };
for (const r of all) {
  if (r.excluded) { dropped.excluded++; continue; }
  if (!r.nse) { dropped.noNse++; continue; }
  const f = features(r);
  if (f.total == null || f.qib == null) { dropped.noSub++; continue; }
  // Subscription must be this IPO's: its date within 20 days before listing.
  if (r.subDay && r.listingDate) {
    const gap = (Date.parse(r.listingDate + "T00:00:00Z") - dOf(r.subDay)) / 86400e3;
    if (!(gap >= 0 && gap <= 20)) { dropped.subDateMismatch++; continue; }
  }
  if (conflicts.has(r.name)) { dropped.sourceConflict++; continue; }
  rows.push({ name: r.name, year: r.year, symbol: r.nse.symbol, ret: r.nse.returnPct, win: r.nse.returnPct >= TARGET, check: r.checks.listing, ...f });
}

const med = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
function evalRule(set, fn) {
  const known = set.filter((x) => fn(x) !== null);
  const pass = known.filter((x) => fn(x) === true), fail = known.filter((x) => fn(x) === false);
  return {
    n: known.length, pass: pass.length,
    hitPass: pct(pass.filter((x) => x.win).length, pass.length),
    hitFail: pct(fail.filter((x) => x.win).length, fail.length),
    medPass: med(pass.map((x) => x.ret)), medFail: med(fail.map((x) => x.ret)),
    lossPass: pct(pass.filter((x) => x.ret < 0).length, pass.length),
  };
}
const gte = (k, t) => (x) => (x[k] == null ? null : x[k] >= t);
const lte = (k, t) => (x) => (x[k] == null ? null : x[k] > 0 && x[k] <= t);

const train = rows.filter((x) => x.year <= 2022), test = rows.filter((x) => x.year >= 2023);
const RULES = {};
for (const t of [5, 10, 25, 50, 100]) RULES[`QIB >= ${t}x`] = gte("qib", t);
for (const t of [5, 10, 25, 50, 100]) RULES[`NII >= ${t}x`] = gte("nii", t);
for (const t of [2, 3, 5, 10, 20]) RULES[`Retail >= ${t}x`] = gte("retail", t);
for (const t of [5, 10, 25, 50, 100]) RULES[`Total >= ${t}x`] = gte("total", t);
RULES["NII >= 25x & Retail >= 10x (current)"] = (x) => (x.nii == null || x.retail == null ? null : x.nii >= 25 && x.retail >= 10);
RULES["Profit > 0 (last FY)"] = (x) => (x.pat == null ? null : x.pat > 0);
RULES["Profitable every year shown"] = (x) => (x.pat == null ? null : !!x.profitAllYears);
for (const t of [5, 8, 10, 15]) RULES[`PAT margin >= ${t}%`] = gte("margin", t);
for (const t of [0, 10, 20]) RULES[`Revenue growth >= ${t}%`] = gte("revGrowth", t);
for (const t of [0, 20]) RULES[`Profit growth >= ${t}%`] = gte("patGrowth", t);
for (const t of [12, 15, 20]) RULES[`RoNW >= ${t}%`] = gte("ronw", t);
for (const t of [30, 45, 60]) RULES[`P/E <= ${t}`] = lte("pe", t);
RULES["Current financial pillar (PAT>0, margin>=8 or RoNW>=12, P/E<=45)"] = (x) => {
  if (x.pat == null) return null;
  if (x.pat <= 0) return false;
  const good = (x.margin ?? 0) >= 8 || (x.ronw ?? 0) >= 12;
  const fair = x.pe == null ? true : x.pe > 0 && x.pe <= 45;
  return good && fair;
};

const report = { target: `listing-day close >= +${TARGET}% vs official issue price (NSE bhavcopy)`, dropped, counts: { all: rows.length, train: train.length, test: test.length },
  baseRate: { all: pct(rows.filter((x) => x.win).length, rows.length), train: pct(train.filter((x) => x.win).length, train.length), test: pct(test.filter((x) => x.win).length, test.length) },
  rules: {} };
for (const [k, fn] of Object.entries(RULES)) report.rules[k] = { train: evalRule(train, fn), test: evalRule(test, fn), all: evalRule(rows, fn) };

// Points score: how often did IPOs with 0..N pillars passed hit the target?
export function pillarTable(set, pillars) {
  const by = {};
  for (const x of set) {
    const res = pillars.map((p) => p(x));
    if (res.some((v) => v === null)) continue; // only IPOs where every pillar is known
    const k = res.filter((v) => v === true).length;
    (by[k] ||= []).push(x);
  }
  return Object.fromEntries(Object.entries(by).map(([k, xs]) => [k, { n: xs.length, hit: pct(xs.filter((x) => x.win).length, xs.length), median: med(xs.map((x) => x.ret)), lossRate: pct(xs.filter((x) => x.ret < 0).length, xs.length) }]));
}
report.rows = rows;
await writeFile(new URL("results.json", DATA), JSON.stringify(report, null, 1));

console.log(report.target);
console.log("Universe:", report.counts, "dropped:", dropped, "base rate (share that hit +5%):", report.baseRate);
const fmt = (e) => `${String(e.pass).padStart(3)}/${String(e.n).padEnd(3)} pass hit ${String(e.hitPass ?? "-").padStart(5)}% | fail hit ${String(e.hitFail ?? "-").padStart(5)}% | med ${e.medPass?.toFixed(1) ?? "-"} vs ${e.medFail?.toFixed(1) ?? "-"}`;
for (const [k, v] of Object.entries(report.rules)) console.log(k.padEnd(62).slice(0, 62), "TRAIN", fmt(v.train), "|| TEST", fmt(v.test));

// ── Candidate 3-pillar scores ───────────────────────────────────────────────
const fin = {
  "PAT>0": (x) => (x.pat == null ? null : x.pat > 0),
  "PAT>0 & RoNW>=12": (x) => (x.pat == null ? null : x.pat > 0 && (x.ronw == null ? (x.margin ?? 0) >= 8 : x.ronw >= 12)),
  "current fin": RULES["Current financial pillar (PAT>0, margin>=8 or RoNW>=12, P/E<=45)"],
};
const DESIGNS = {};
for (const q of [10, 25, 50]) for (const [nn, rr] of [[10, 5], [25, 10], [50, 10]]) for (const [fk, ff] of Object.entries(fin)) {
  DESIGNS[`QIB>=${q} | NII>=${nn}&Ret>=${rr} | ${fk}`] = [gte("qib", q), (x) => (x.nii == null || x.retail == null ? null : x.nii >= nn && x.retail >= rr), ff];
}
DESIGNS["CURRENT: NII>=25&Ret>=10 | current fin | QIB>=50"] = [RULES["NII >= 25x & Retail >= 10x (current)"], fin["current fin"], gte("qib", 50)];
report.designs = {};
const line = (t) => [3, 2, 1, 0].map((k) => (t[k] ? `${k}/3: ${String(t[k].hit).padStart(5)}% n=${String(t[k].n).padEnd(3)}` : `${k}/3:   -`)).join(" | ");
console.log("\n3-pillar designs (share listing >= +5%, by pillars passed)");
for (const [k, ps] of Object.entries(DESIGNS)) {
  const t = { train: pillarTable(train, ps), test: pillarTable(test, ps), all: pillarTable(rows, ps) };
  report.designs[k] = t;
  console.log(k.padEnd(48), "TRAIN", line(t.train), "\n", "".padEnd(47), "TEST ", line(t.test));
}
await writeFile(new URL("results.json", DATA), JSON.stringify(report, null, 1));
