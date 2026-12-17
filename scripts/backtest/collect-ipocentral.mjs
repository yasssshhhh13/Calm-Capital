// Backtest data collector: ~10 years of mainboard IPOs from IPO Central's
// public pages (yearly lists + one page per IPO).
//
//   node scripts/backtest/collect-ipocentral.mjs 2016 2026
//
// Output: scripts/backtest/data/ipocentral.json (one record per IPO)
//   { name, year, url, issuePrice, listingReturnPct, sub: {qib,nii,retail,total},
//     fin: { years:[...], revenue:[...], profit:[...], margin:[...] }, issueSize }
// Polite: one page at a time, 1.2 s apart, resumable (skips IPOs already saved).

import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";

const OUT_DIR = new URL("./data/", import.meta.url);
const OUT = new URL("./data/ipocentral.json", import.meta.url);
const [fromY = 2016, toY = 2026] = process.argv.slice(2).map(Number);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (s) => {
  if (s == null) return null;
  let t = String(s).replace(/INR|Rs\.?|₹|,|\s|%|x|times/gi, "").trim();
  const neg = /^\(.*\)$/.test(t) || /^[-–−]/.test(t);
  t = t.replace(/[()–−-]/g, "");
  const n = parseFloat(t);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
};

await mkdir(OUT_DIR, { recursive: true });
let db = [];
try { db = JSON.parse(await readFile(OUT, "utf8")); } catch { /* fresh */ }
const plausible = (sub) => sub && sub.total != null && sub.qib != null && Object.values(sub).every((v) => v == null || (v >= 0 && v <= 5000));
// v3: allocation tables are no longer misread; re-fetch anything not parsed from a dated table.
db = db.filter((r) => (r.v === 3 || (r.v === 2 && r.subDay)) && plausible(r.sub) && (r.issuePrice || r.priceText));
const done = new Set(db.map((r) => r.url));
const save = () => writeFile(OUT, JSON.stringify(db, null, 1));

const browser = await chromium.launch();
const page = await browser.newPage({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" });
await page.route(/\.(png|jpe?g|gif|webp|svg|woff2?|mp4)(\?|$)|googlesyndication|doubleclick|google-analytics|googletagmanager/, (r) => r.abort());

async function load(url) {
  for (let a = 1; a <= 3; a++) {
    try {
      const r = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
      if (r && r.status() >= 400) throw new Error("HTTP " + r.status());
      await page.waitForTimeout(800);
      return true;
    } catch (e) {
      console.warn(`  load fail ${a}/3 ${url}: ${e.message.split("\n")[0]}`);
      await sleep(3000 * a);
    }
  }
  return false;
}

// 1) Yearly lists -> { name, url, issuePrice, listingReturnPct }
async function yearList(y) {
  if (!(await load(`https://ipocentral.in/ipo-${y}/`))) return [];
  return page.evaluate((year) => {
    const rows = [];
    for (const t of document.querySelectorAll("table")) {
      if (!t.rows.length) continue;
      const head = [...t.rows[0].cells].map((c) => c.innerText.trim().toLowerCase());
      const iName = 0;
      const iPrice = head.findIndex((h) => /(ipo|issue|allotment) price/.test(h));
      const iRet = head.findIndex((h) => /listing[- ]?(day )?(return|change)/.test(h));
      if (iRet < 0) continue;
      for (const tr of [...t.rows].slice(1)) {
        const a = tr.cells[iName]?.querySelector("a");
        if (!a) continue;
        rows.push({
          name: tr.cells[iName].innerText.trim(),
          url: a.href.split("#")[0],
          year,
          issuePriceText: iPrice >= 0 ? tr.cells[iPrice]?.innerText.trim() : null,
          listingReturnText: tr.cells[iRet]?.innerText.trim(),
        });
      }
    }
    return rows;
  }, y);
}

// 2) IPO page -> subscription (final day), financials, size
async function ipoPage(url) {
  if (!(await load(url))) return null;
  const main = await parsePage();
  // 2023-24 pages keep subscription on a separate "<name>-ipo-subscription-status/" page
  if (main && main.sub.total == null && main.subLink) {
    await sleep(1200);
    if (await load(main.subLink)) { const sp = await parsePage(); if (sp && sp.sub.total != null) { main.sub = sp.sub; main.subDay = sp.subDay; main.subSource = main.subLink; } }
  }
  return main;
}

function parsePage() {
  return page.evaluate(() => {
    const cellsOf = (tr) => [...tr.cells].map((c) => c.innerText.trim().replace(/\s+/g, " "));
    const out = { sub: {}, fin: null, details: {} };
    const oldSub = {};
    for (const t of document.querySelectorAll("table")) {
      const rows = [...t.rows].map(cellsOf);
      const flat = rows.map((r) => r.join(" | ")).join("\n").toLowerCase();
      // Older layout: rows starting with QIB / NII / Retail / Total (columns = days).
      // Skip allocation / reservation tables ("QIB | 50%", "Not more than 35%",
      // shares offered) — their numbers are percentages or share counts.
      const isAllocation = /%|alloc|reserv|portion|not (more|less) than/i.test(flat);
      if (!isAllocation && (/^qib\b/m.test(flat.replace(/\| /g, "")) || rows.some((r) => /^qib/i.test(r[0])))) {
        for (const r of rows) {
          const k = (r[0] || "").toLowerCase();
          const vals = r.slice(1).filter((x) => { const t = x.replace(/x$/i, ""); if (!/^[\d.,]+$/.test(t)) return false; if (/,/.test(t) && !/\./.test(t)) return false; const v = parseFloat(t.replace(/,/g, "")); return v <= 5000; });
          const last = vals.length ? vals[vals.length - 1] : null;
          if (!last) continue;
          if (/^qib/.test(k)) oldSub.qib ??= last;
          else if (/^(nii|hni|non[- ]institutional)/.test(k)) oldSub.nii ??= last;
          else if (/^(retail|rii)/.test(k)) oldSub.retail ??= last;
          else if (/^(total|overall)/.test(k)) oldSub.total ??= last;
        }
      }
      const h0 = (rows[0] || []).map((x) => x.toLowerCase());
      if (!/qib/.test(h0[0] || "") && h0.slice(1).some((x) => /^qib/.test(x)) && !out.sub.total) {
        const col = (re) => h0.findIndex((x) => re.test(x));
        const ci = { qib: col(/^qib/), nii: col(/^(nii|hni|non)/), retail: col(/^(retail|rii)/), total: col(/^(total|overall)/) };
        const dOf = (c) => { const m = String(c || "").match(/\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}/); return m ? Date.parse(m[0]) : NaN; };
        const dateRows = rows.filter((r) => !isNaN(dOf(r[0])));
        if (dateRows.length) {
          const latest = dateRows.reduce((a, b) => (dOf(b[0]) > dOf(a[0]) ? b : a));
          for (const [k, i] of Object.entries(ci)) if (i >= 0 && /^[\d.,]+x?$/i.test(latest[i] || "")) out.sub[k] = latest[i].replace(/x$/i, "");
          out.subDay = latest[0];
        }
      }
      // Financials table: header row has FY / year columns, rows Revenue / Profit
      const head = rows[0] || [];
      if (head.some((h) => /(fy|20\d\d|march|mar)/i.test(h)) && rows.some((r) => /revenue|total income/i.test(r[0] || ""))) {
        const pick = (re) => rows.find((r) => re.test(r[0] || ""));
        out.fin ??= {
          years: head.slice(1),
          revenue: pick(/revenue|total income/i)?.slice(1) || [],
          profit: pick(/net (profit|income)|profit after tax|\bpat\b|comprehensive income|profit/i)?.slice(1) || [],
          margin: pick(/margin/i)?.slice(1) || [],
          netWorth: pick(/net ?worth|equity/i)?.slice(1) || [],
          profitLabel: pick(/net (profit|income)|profit after tax|\bpat\b|comprehensive income|profit/i)?.[0] || null,
        };
      }
      if (head.some((h) => /(fy|20\d\d)/i.test(h)) && rows.some((r) => /^(pe ratio|p\/e|ronw|roe)/i.test(r[0] || ""))) {
        const pick = (re) => rows.find((r) => re.test(r[0] || ""));
        out.ratios ??= {
          years: head.slice(1),
          eps: pick(/^eps/i)?.slice(1) || [],
          pe: pick(/^(pe ratio|p\/e)/i)?.slice(1) || [],
          ronw: pick(/^(ronw|roe)/i)?.slice(1) || [],
        };
      }
      // Details table
      for (const r of rows) {
        const k = (r[0] || "").toLowerCase();
        if (/total ipo size|issue size|ipo size/.test(k)) out.details.size ??= r[1];
        if (/price band|issue price|ipo price/.test(k)) out.details.price ??= r[1];
        if (/listing date/.test(k)) out.details.listingDate ??= r[1];
        if (/opening price on nse/.test(k)) out.details.nseOpen ??= r[1];
        if (/closing price on nse/.test(k)) out.details.nseClose ??= r[1];
      }
    }
    const sl = [...document.querySelectorAll("a")].map((a) => a.href.split("#")[0]).find((h) => /ipocentral\.in\/[a-z0-9-]+-ipo-subscription-status\/?$/i.test(h) && !/live-latest/.test(h));
    out.subLink = sl || null;
    // Prefer the dated day-by-day table; fall back to the older row layout.
    if (out.sub.total == null && oldSub.total != null) { out.sub = oldSub; out.subMethod = "rows"; }
    else if (out.sub.total != null) out.subMethod = "dated";
    return out;
  });
}

const years = [];
for (let y = fromY; y <= toY; y++) years.push(y);
for (const y of years) {
  const list = await yearList(y);
  const uniq = [...new Map(list.map((r) => [r.url, r])).values()];
  console.log(`[${y}] ${uniq.length} IPOs listed`);
  for (const r of uniq) {
    if (done.has(r.url)) continue;
    await sleep(1200);
    const d = await ipoPage(r.url);
    const rec = {
      name: r.name, year: y, url: r.url,
      issuePrice: num(r.issuePriceText),
      listingReturnPct: num(r.listingReturnText),
      sub: d ? Object.fromEntries(Object.entries(d.sub).map(([k, v]) => [k, num(v)])) : {},
      fin: d?.fin || null,
      issueSizeText: d?.details.size || null,
      priceText: d?.details.price || null,
      listingDateText: d?.details.listingDate || null,
      pageNseOpen: d?.details.nseOpen || null,
      pageNseClose: d?.details.nseClose || null,
      subDay: d?.subDay || null,
      subSource: d?.subSource || null,
      ratios: d?.ratios || null,
      subMethod: d?.subMethod || null,
      v: 3,
      ok: !!d,
    };
    db.push(rec); done.add(r.url);
    console.log(`  ${r.name.padEnd(40).slice(0, 40)} ret=${rec.listingReturnPct} sub=${JSON.stringify(rec.sub)} fin=${rec.fin ? rec.fin.years.length + "y" : "-"}`);
    if (db.length % 10 === 0) await save();
  }
  await save();
}
await save();
await browser.close();
console.log("saved", db.length, "records");
