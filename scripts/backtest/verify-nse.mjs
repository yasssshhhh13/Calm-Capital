// Second-source check for every backtest IPO, using NSE's official daily
// bhavcopy (exchange record) on the listing date:
//   - on listing day NSE's "previous close" for a new stock = its issue price
//   - CLOSE = official listing-day close
// We find the stock among symbols that are new that day (absent the previous
// trading day) whose previous close equals the issue price, then recompute the
// listing return and compare with IPO Central's figure.
//
//   node scripts/backtest/verify-nse.mjs
// Reads  scripts/backtest/data/ipocentral.json
// Writes scripts/backtest/data/verified.json (each record + nse{...} + checks)

import { chromium } from "playwright";
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";

// Minimal unzip: first entry of a zip, via the central directory.
function unzipFirst(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("not a zip");
  const cd = buf.readUInt32LE(e + 16);
  const method = buf.readUInt16LE(cd + 10);
  const csize = buf.readUInt32LE(cd + 20);
  const lho = buf.readUInt32LE(cd + 42);
  const start = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28);
  const data = buf.subarray(start, start + csize);
  return (method === 8 ? inflateRawSync(data) : data).toString("utf8");
}

const DATA = new URL("./data/", import.meta.url);
const CACHE = new URL("./data/bhav/", import.meta.url);
await mkdir(CACHE, { recursive: true });
const db = JSON.parse(await readFile(new URL("ipocentral.json", DATA), "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

// ── 1. Listing dates from IPO Central's yearly tables ───────────────────────
async function listingDates(years) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" });
  const out = {};
  for (const y of years) {
    await page.goto(`https://ipocentral.in/ipo-${y}/`, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForTimeout(1200);
    Object.assign(out, await page.evaluate(() => {
      const m = {};
      for (const t of document.querySelectorAll("table")) {
        if (!t.rows.length) continue;
        const head = [...t.rows[0].cells].map((c) => c.innerText.trim().toLowerCase());
        const iD = head.findIndex((h) => /listing date/.test(h));
        if (iD < 0) continue;
        for (const tr of [...t.rows].slice(1)) {
          const a = tr.cells[0]?.querySelector("a");
          if (a) m[a.href.split("#")[0]] = tr.cells[iD]?.innerText.trim();
        }
      }
      return m;
    }));
    await sleep(1000);
  }
  await browser.close();
  return out;
}

function parseDate(s, year) {
  if (!s) return null;
  const t = s.trim();
  let m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); // M/D/YYYY (US style on these tables)
  if (m) return `${m[3]}-${pad(m[1])}-${pad(m[2])}`;
  m = t.match(/^(\d{1,2})\s+([A-Za-z]{3,})\.?\s+(\d{4})$/); // 30 Dec 2025 / 4 January 2023
  if (m) { const mi = MON.indexOf(m[2].slice(0, 3).toUpperCase()); if (mi >= 0) return `${m[3]}-${pad(mi + 1)}-${pad(m[1])}`; }
  m = t.match(/^([A-Za-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m) { const mi = MON.indexOf(m[1].slice(0, 3).toUpperCase()); if (mi >= 0) return `${m[3]}-${pad(mi + 1)}-${pad(m[2])}`; }
  return null;
}

// ── 2. NSE bhavcopy (cached) ────────────────────────────────────────────────
async function bhav(dateStr) {
  const d = new Date(dateStr + "T00:00:00Z");
  const file = new URL(`${dateStr}.csv`, CACHE);
  try { await access(file); return parseBhav(await readFile(file, "utf8")); } catch { /* fetch */ }
  const newFmt = dateStr >= "2024-07-08";
  const url = newFmt
    ? `https://nsearchives.nseindia.com/content/cm/BhavCopy_NSE_CM_0_0_0_${dateStr.replace(/-/g, "")}_F_0000.csv.zip`
    : `https://nsearchives.nseindia.com/content/historical/EQUITIES/${d.getUTCFullYear()}/${MON[d.getUTCMonth()]}/cm${pad(d.getUTCDate())}${MON[d.getUTCMonth()]}${d.getUTCFullYear()}bhav.csv.zip`;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0", Referer: "https://www.nseindia.com/" } });
  if (!res.ok) { await writeFile(file, ""); return null; } // holiday / no file
  const zip = new URL(`${dateStr}.zip`, CACHE);
  await writeFile(zip, Buffer.from(await res.arrayBuffer()));
  const csv = unzipFirst(Buffer.from(await readFile(zip)));
  await writeFile(file, csv);
  await sleep(300);
  return parseBhav(csv);
}

function parseBhav(csv) {
  if (!csv) return null;
  const lines = csv.trim().split(/\r?\n/);
  const h = lines[0].split(",").map((x) => x.trim());
  const ix = (...names) => names.map((n) => h.indexOf(n)).find((i) => i >= 0);
  const c = {
    sym: ix("SYMBOL", "TckrSymb"), series: ix("SERIES", "SctySrs"), close: ix("CLOSE", "ClsPric"),
    open: ix("OPEN", "OpnPric"), prev: ix("PREVCLOSE", "PrvsClsgPric"), isin: ix("ISIN"), name: ix("FinInstrmNm"),
  };
  const rows = new Map();
  for (const l of lines.slice(1)) {
    const f = l.split(",");
    const series = f[c.series];
    if (!["EQ", "BE", "BZ", "SM", "ST"].includes(series)) continue;
    rows.set(f[c.sym], { sym: f[c.sym], series, open: +f[c.open], close: +f[c.close], prev: +f[c.prev], isin: f[c.isin], name: c.name != null ? f[c.name] : null });
  }
  return rows;
}

async function prevTradingDay(dateStr) {
  const d = new Date(dateStr + "T00:00:00Z");
  for (let k = 1; k <= 8; k++) {
    const p = new Date(d.getTime() - k * 86400000);
    if (p.getUTCDay() === 0 || p.getUTCDay() === 6) continue;
    const s = ymd(p);
    const b = await bhav(s);
    if (b && b.size) return b;
  }
  return null;
}

// "INR 347 – 366 per share" -> {lo:347, hi:366}; "INR 1,215" -> {lo:1215, hi:1215}
function band(text) {
  const nums = String(text || "").replace(/,/g, "").match(/\d+(\.\d+)?/g);
  if (!nums) return null;
  const v = nums.map(Number).filter((x) => x > 0 && x < 100000).slice(0, 2);
  return v.length ? { lo: Math.min(...v), hi: Math.max(...v) } : null;
}
// "Hindustan Aeronautics Limited" -> "hal"
const acronym = (s) => String(s || "").replace(/\(.*?\)/g, "").split(/[^A-Za-z]+/).filter((w) => w && !/^(of|and|the|&)$/i.test(w)).map((w) => w[0].toLowerCase()).join("");
const ALIAS = { niacl: /new india assurance/i, bectorfood: /bector/i, aubank: /au small finance/i, cams: /computer age|\bcams\b/i, hal: /hindustan aeronautics/i };
const norm = (s) => String(s || "").toLowerCase().replace(/limited|ltd|india|the|ipo|\(.*?\)/g, "").replace(/[^a-z]/g, "");

// ── 3. Run ──────────────────────────────────────────────────────────────────
const years = [...new Set(db.map((r) => r.year))].sort();
console.log("Reading listing dates for", years.join(","));
const dates = await listingDates(years);

const out = [];
let ok = 0, mismatch = 0, notFound = 0, noDate = 0;
for (const r of db) {
  if (/invit|reit\b|\btrust\b/i.test(r.name)) { out.push({ ...r, excluded: "InvIT/REIT" }); continue; }
  const listDate = parseDate(dates[r.url], r.year) || parseDate(r.listingDateText, r.year);
  const rec = { ...r, listingDate: listDate, nse: null, checks: {} };
  if (!listDate) { noDate++; rec.checks.listing = "no-date"; out.push(rec); continue; }
  const day = await bhav(listDate);
  const prev = day ? await prevTradingDay(listDate) : null;
  if (!day || !prev) { notFound++; rec.checks.listing = "no-bhavcopy"; out.push(rec); continue; }
  const fresh = [...day.values()].filter((x) => !prev.has(x.sym));
  const n = norm(r.name);
  const ac = acronym(r.name);
  const b = band(r.priceText);
  const icPrice = r.issuePrice || b?.hi || null;
  const nameHit = (x) => {
    const sy = norm(x.sym), nm = norm(x.name || '');
    if (ALIAS[sy] && ALIAS[sy].test(r.name)) return true;
    if (ac.length >= 3 && (sy === ac || sy.startsWith(ac))) return true;
    return (nm && (nm.startsWith(n.slice(0, 6)) || n.startsWith(nm.slice(0, 6)))) || (sy.length >= 3 && (n.startsWith(sy.slice(0, 4)) || sy.startsWith(n.slice(0, 4))));
  };
  // NSE's previous close on listing day is normally the official issue price;
  // IPO Central quotes the retail price when retail got a discount (* rows),
  // so the official price can be up to ~12% above IPO Central's price.
  const priceHit = (x) => icPrice && x.prev >= icPrice - 0.01 && x.prev <= icPrice * 1.12 + 0.01;
  let cands = fresh.filter((x) => priceHit(x) && nameHit(x));
  let matchBy = "price+name";
  if (!cands.length) { cands = fresh.filter((x) => icPrice && Math.abs(x.prev - icPrice) < 0.01); matchBy = "exact-price"; }
  if (cands.length > 1) { const nh = cands.filter(nameHit); if (nh.length) cands = nh; }
  // Still tied (two new listings at the same price): keep the symbol sharing the longest prefix with the name.
  if (cands.length > 1) {
    const lcp = (x) => { const sy = norm(x.sym); let k = 0; while (k < sy.length && sy[k] === n[k]) k++; return k; };
    const best = Math.max(...cands.map(lcp));
    const top = cands.filter((x) => lcp(x) === best);
    if (best >= 3 && top.length === 1) { cands = top; matchBy += "+prefix"; }
  }
  if (!cands.length) { cands = fresh.filter(nameHit); matchBy = "name"; } // listing-auction era: prev close = discovered price
  if (cands.length !== 1) {
    notFound++;
    rec.checks.listing = cands.length ? 'ambiguous' : 'not-on-nse-that-day';
    rec.nseCandidates = (cands.length ? cands : fresh).slice(0, 8).map((x) => `${x.sym}@${x.prev}`);
    out.push(rec);
    continue;
  }
  const x = cands[0];
  // Official issue price: NSE's previous close on listing day, unless NSE shows
  // a discovered price (pre-2019 special pre-open era) that sits outside the band.
  const official = b && (x.prev < b.lo - 0.01 || x.prev > b.hi + 0.01) ? (r.issuePrice || b.hi) : x.prev;
  const retOn = (p) => Math.round(((x.close - p) / p) * 10000) / 100;
  const nseRet = retOn(official);
  const icRet = icPrice ? retOn(icPrice) : null; // on IPO Central's price (retail price where discounted)
  rec.nse = { symbol: x.sym, series: x.series, prevClose: x.prev, officialIssuePrice: official, nameOnNse: x.name, open: x.open, close: x.close, returnPct: nseRet, returnOnIcPrice: icRet, isin: x.isin, matchBy };
  const diffs = [nseRet, icRet].filter((v) => v != null).map((v) => Math.abs(v - (r.listingReturnPct ?? NaN)));
  const diff = diffs.length && r.listingReturnPct != null ? Math.min(...diffs) : null;
  rec.checks.listing = diff != null && diff <= 0.6 ? "match" : "mismatch";
  // Retail-discount IPOs: IPO Central quotes the return on the discounted retail price.
  if (rec.checks.listing === "mismatch" && r.listingReturnPct != null) {
    const implied = x.close / (1 + r.listingReturnPct / 100);
    if (implied < official && implied >= official * 0.88 && Math.abs(implied - Math.round(implied)) <= 0.3) { rec.checks.listing = "match-retail-price"; rec.nse.impliedRetailPrice = Math.round(implied); }
  }
  rec.checks.listingDiff = diff != null ? Math.round(diff * 100) / 100 : null;
  // IPO Central's own page also prints the NSE close; check it against the bhavcopy.
  const pc = r.pageNseClose ? Number(String(r.pageNseClose).replace(/,/g, "").match(/\d+(\.\d+)?/)?.[0]) : null;
  if (pc) rec.checks.pageCloseVsBhav = Math.abs(pc - x.close) <= 0.06 ? "match" : `differs (${pc} vs ${x.close})`;
  if (rec.checks.listing.startsWith("match")) ok++; else mismatch++;
  out.push(rec);
}
await writeFile(new URL("verified.json", DATA), JSON.stringify(out, null, 1));
console.log(`IPOs: ${db.length} | listing return matches NSE: ${ok} | differs: ${mismatch} | not found on NSE that day: ${notFound} | no listing date: ${noDate}`);
for (const r of out.filter((r) => r.checks?.listing === "mismatch")) console.log("  MISMATCH", r.year, r.name, "IPOCentral", r.listingReturnPct, "NSE", r.nse.returnPct, "on IC price", r.nse.returnOnIcPrice, `(official issue ${r.nse.officialIssuePrice}, close ${r.nse.close}, by ${r.nse.matchBy})`);
for (const r of out.filter((r) => r.checks?.pageCloseVsBhav && r.checks.pageCloseVsBhav !== "match")) console.log("  PAGE CLOSE", r.year, r.name, r.checks.pageCloseVsBhav);
console.log("match methods:", JSON.stringify(out.reduce((m, r) => { if (r.nse) m[r.nse.matchBy] = (m[r.nse.matchBy] || 0) + 1; return m; }, {})));
for (const r of out.filter((r) => /not-on|ambig/.test(r.checks?.listing || ""))) console.log("  NOT FOUND", r.year, r.name, r.listingDate, "issue", r.issuePrice, "new that day:", (r.nseCandidates || []).join(" "));
