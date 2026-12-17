// Pipeline step: Market Demand consensus -> public/live-data.json
//
//   node scripts/update-market-demand.mjs            (writes)
//   node scripts/update-market-demand.mjs --dry-run  (prints only)
//   MARKET_DEMAND=off node scripts/update-market-demand.mjs   (kill switch: removes all)
//
// For every IPO that is Upcoming / Open / Closed (not listed), collects the
// quote from each tracker in sources/market-demand.mjs and publishes
// patch.marketDemand = { value, pct, agree, of, sources, at } only when at
// least 3 trackers agree. Otherwise the IPO gets no Market Demand at all.

import { chromium } from "playwright";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCES, scrapeSource, matchIpo, consensus } from "./sources/market-demand.mjs";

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
const candidates = ipos.filter((i) => i && (i.priceMax || i.priceMin) && i.status !== "Listed" && (!i.listing || i.listing > todayIst));

const browser = await chromium.launch();
const page = await browser.newPage({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" });
await page.route("**/*", (r) => (["image", "media", "font"].includes(r.request().resourceType()) ? r.abort() : r.continue()));

const quotes = new Map(); // ipo.id -> [{ source, gmp }]
let sourcesOk = 0;
for (const src of SOURCES) {
  try {
    const rows = await scrapeSource(page, src);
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
    console.log(`  ${src.label.padEnd(11)} rows ${String(rows.length).padStart(3)} matched ${matched}`);
  } catch (e) {
    console.log(`  ${src.label.padEnd(11)} FAILED: ${e.message.slice(0, 120)}`);
  }
}
await browser.close();

const at = new Date().toISOString();
let published = 0, withheld = 0;
live.ipos ||= {};
for (const ipo of candidates) {
  const list = quotes.get(ipo.id) || [];
  const price = ipo.priceMax || ipo.priceMin;
  const c = sourcesOk >= 3 ? consensus(list, price) : null;
  const patch = live.ipos[ipo.id];
  if (!c) {
    if (patch) strip(patch);
    if (list.length) { withheld++; console.log(`  withheld ${ipo.id}: ${list.map((q) => `${q.source}=${q.gmp}`).join(", ")}`); }
    continue;
  }
  const p = (live.ipos[ipo.id] ||= {});
  strip(p);
  p.marketDemand = { value: c.value, pct: Math.round((c.value / price) * 10000) / 100, agree: c.agree, of: c.of, sources: c.sources, at };
  published++;
  console.log(`  ${ipo.id.padEnd(34)} ₹${c.value} (${p.marketDemand.pct}%)  ${c.agree}/${c.of} agree  [${list.map((q) => `${q.source}=${q.gmp}`).join(", ")}]`);
}
// Listed / unknown IPOs never carry Market Demand.
const keep = new Set(candidates.map((i) => i.id));
for (const [id, p] of Object.entries(live.ipos)) if (!keep.has(id)) strip(p);

console.log(`Market Demand: ${published} published, ${withheld} withheld (no ${3}-source agreement), sources responding ${sourcesOk}/${SOURCES.length}`);
if (!DRY) await writeFile(LIVE, JSON.stringify(live, null, 2), "utf8");
