// Pipeline step: Market Demand consensus -> public/live-data.json
//
//   node scripts/update-market-demand.mjs            (writes)
//   node scripts/update-market-demand.mjs --dry-run  (prints only)
//   MARKET_DEMAND=off node scripts/update-market-demand.mjs   (kill switch: removes all)
//
// For every IPO that is Upcoming / Open / Closed (not listed), collects the
// quote from each tracker in sources/market-demand.mjs and publishes
// patch.marketDemand = { value, pct, agree, of, sources, mode, at } when at
// least 2 trackers quote it: their agreed value (3+ agree), or the lower median
// (see consensus()). Fewer than 2 quotes: the last value is
// held for HOLD_HOURS, then removed.

import { chromium } from "playwright";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCES, scrapeSource, matchIpo, consensus } from "./sources/market-demand.mjs";
import { marketDemandBacked, marketDemandOver } from "../src/ipoCore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LIVE = path.join(__dirname, "..", "public", "live-data.json");
const IPOS = path.join(__dirname, "..", "public", "ipos.json");
const DRY = process.argv.includes("--dry-run");
const OFF = String(process.env.MARKET_DEMAND || "on").toLowerCase() === "off";

const live = JSON.parse(await readFile(LIVE, "utf8"));
const base = JSON.parse(await readFile(IPOS, "utf8"));
const ipos = Array.isArray(base) ? base : base.ipos;
const strip = (p) => { delete p.marketDemand; delete p.gmp; delete p.estListing; delete p.gmpHistory; };

if (OFF) {
  for (const p of Object.values(live.ipos || {})) strip(p);
  if (!DRY) await writeFile(LIVE, JSON.stringify(live, null, 2), "utf8");
  console.log("MARKET_DEMAND=off — removed all Market Demand values.");
  process.exit(0);
}

const todayIst = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
// Not yet listed (listing date in the future or unknown), and priced.
// Not yet listed, or listing today with no listing price yet (listing morning before ~10 AM). Priced.
const candidates = ipos.filter((i) => i && (i.priceMax || i.priceMin) && !marketDemandOver(i) && (i.status !== "Listed" || i.listing === todayIst));

const browser = await chromium.launch();
const page = await browser.newPage({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" });
await page.route("**/*", (r) => (["image", "media", "font"].includes(r.request().resourceType()) ? r.abort() : r.continue()));

const quotes = new Map(); // ipo.id -> [{ source, gmp }]
let sourcesOk = 0;
const debug = { at: null, sources: {}, ipos: {} }; // data/market-demand-debug.json (why each IPO was published / held / withheld)
for (const src of SOURCES) {
  try {
    let rows;
    try { rows = await scrapeSource(page, src); } catch (e) { rows = []; console.log(`  ${src.label} first try failed: ${e.message.slice(0, 80)}`); }
    // One retry after a pause: trackers sometimes serve an empty/slow page for a
    // single run (IPOGyani 0 rows at 07:35 UTC 25 Dec, fine before and after).
    if (!rows.length) { await page.waitForTimeout(20000); rows = await scrapeSource(page, src); }
    let matched = 0;
    for (const row of rows) {
      const ipo = matchIpo(row, candidates);
      if (!ipo) continue;
      const list = quotes.get(ipo.id) || [];
      if (list.some((q) => q.source === src.key)) continue;
      list.push({ source: src.key, gmp: row.gmp });
      quotes.set(ipo.id, list);
      matched++;
    }
    if (process.env.DEBUG_MD) console.log(src.key, JSON.stringify(rows.slice(0, 3)));
    if (rows.length) sourcesOk++;
    debug.sources[src.key] = { rows: rows.length, matched };
    console.log(`  ${src.label.padEnd(11)} rows ${String(rows.length).padStart(3)} matched ${matched}`);
  } catch (e) {
    console.log(`  ${src.label.padEnd(11)} FAILED: ${e.message.slice(0, 120)}`);
    debug.sources[src.key] = { rows: 0, error: e.message.slice(0, 160) };
  }
}
await browser.close();

const at = new Date().toISOString();
let published = 0, withheld = 0, held = 0;
// A run that misses agreement (a tracker hiccup, or one quote briefly out of
// line) keeps the last real 3+-tracker consensus for up to HOLD_HOURS, with its
// original "at" time, instead of wiping it. That stopped values flickering
// on and off every 30 minutes. After HOLD_HOURS with no fresh agreement it goes.
const HOLD_HOURS = 24; // site hides values > 26 h old and shows "as of <time>" once > 1 h old
const holdable = (md) => marketDemandBacked(md) && Date.now() - Date.parse(md.at || 0) < HOLD_HOURS * 3600e3;
live.ipos ||= {};
for (const ipo of candidates) {
  const list = quotes.get(ipo.id) || [];
  const price = ipo.priceMax || ipo.priceMin;
  const c = sourcesOk >= 1 ? consensus(list, price) : null;
  const patch = live.ipos[ipo.id];
  if (!c) {
    if (patch && holdable(patch.marketDemand)) {
      const md = patch.marketDemand;
      strip(patch); patch.marketDemand = md; held++;
      debug.ipos[ipo.id] = { result: "held", heldFrom: md.at, quotes: list };
      console.log(`  held     ${ipo.id}: last consensus ₹${md.value} from ${md.at}; now [${list.map((q) => `${q.source}=${q.gmp}`).join(", ")}]`);
      continue;
    }
    if (patch) strip(patch);
    if (list.length) { withheld++; debug.ipos[ipo.id] = { result: "withheld", quotes: list }; console.log(`  withheld ${ipo.id}: ${list.map((q) => `${q.source}=${q.gmp}`).join(", ")}`); }
    continue;
  }
  const p = (live.ipos[ipo.id] ||= {});
  strip(p);
  // ok: true = approved by this step (the site trusts it; no second copy of the rule).
  // agree is a legacy approval flag: site builds older than 23 Dec 2026 (still open in
  // phone tabs for days) accepted only agree >= 3 and showed NOTHING otherwise. The real
  // tracker count is in "trackers"; the UI never shows either.
  p.marketDemand = { value: c.value, pct: Math.round((c.value / price) * 10000) / 100, ok: true, agree: 3, trackers: c.agree, of: c.of, sources: c.sources, mode: c.mode, at };
  published++;
  debug.ipos[ipo.id] = { result: "published", mode: c.mode, value: c.value, agree: c.agree, of: c.of, quotes: list };
  console.log(`  ${ipo.id.padEnd(34)} ₹${c.value} (${p.marketDemand.pct}%)  ${c.mode === "median" ? `lower of ${c.of}` : c.mode === "single" ? `from ${c.sources[0]}` : `${c.agree}/${c.of} agree`}  [${list.map((q) => `${q.source}=${q.gmp}`).join(", ")}]`);
}
// Listed / unknown IPOs never carry Market Demand.
const keep = new Set(candidates.map((i) => i.id));
for (const [id, p] of Object.entries(live.ipos)) if (!keep.has(id)) strip(p);

debug.at = at; debug.sourcesOk = sourcesOk;
// Consecutive empty runs per tracker, so the owner alert ignores a one-off blip
// (IPOGyani empty for single runs on 25 Dec and 27 Dec, fine before and after).
{
  let prev = {};
  try { prev = JSON.parse(await readFile(path.join(__dirname, "..", "data", "market-demand-debug.json"), "utf8")).sources || {}; } catch {}
  for (const [k, v] of Object.entries(debug.sources)) v.emptyRuns = v.rows > 0 ? 0 : (Number(prev[k]?.emptyRuns) || 0) + 1;
}
if (!DRY) {
  const dbg = path.join(__dirname, "..", "data", "market-demand-debug.json");
  await import("node:fs").then((fs) => { fs.mkdirSync(path.dirname(dbg), { recursive: true }); fs.writeFileSync(dbg, JSON.stringify(debug, null, 2) + "\n"); });
}
console.log(`Market Demand: ${published} published, ${held} held (last consensus < ${HOLD_HOURS} h), ${withheld} withheld (< 2 trackers quoting, or quotes wildly apart), sources responding ${sourcesOk}/${SOURCES.length}`);
if (!DRY) await writeFile(LIVE, JSON.stringify(live, null, 2), "utf8");
