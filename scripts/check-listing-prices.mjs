// Audit: every listed IPO's listing price (listedAt) against NSE's official
// listing-day OPEN from the NSE bhavcopy archive.
//
//   node scripts/check-listing-prices.mjs          (report only)
//   node scripts/check-listing-prices.mjs --fix    (set listedAt to NSE's open where it differs)
//   node scripts/check-listing-prices.mjs --fix --days=20   (pipeline: recent listings only)
//
// Matching on the listing day: a symbol new that day (absent the previous
// trading day) whose previous close equals our issue price (upper or lower
// band) and whose NSE name shares the company's first word. BSE-only
// listings are reported as "not on NSE" and left unchanged.

import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";

const ROOT = new URL("../", import.meta.url);
const CACHE = new URL("scripts/backtest/data/bhav/", ROOT);
await mkdir(CACHE, { recursive: true });
const FIX = process.argv.includes("--fix");
const DAYS = Number((process.argv.find((a) => a.startsWith("--days=")) || "").split("=")[1]) || null; // only IPOs listed in the last N days
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const pad = (n) => String(n).padStart(2, "0");

function unzipFirst(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  const cd = buf.readUInt32LE(e + 16), method = buf.readUInt16LE(cd + 10), csize = buf.readUInt32LE(cd + 20), lho = buf.readUInt32LE(cd + 42);
  const start = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28);
  const data = buf.subarray(start, start + csize);
  return (method === 8 ? inflateRawSync(data) : data).toString("utf8");
}
async function bhav(ds) {
  const file = new URL(`${ds}.csv`, CACHE);
  try { await access(file); const t = await readFile(file, "utf8"); return parse(t); } catch { /* fetch */ }
  const d = new Date(ds + "T00:00:00Z");
  const url = ds >= "2024-07-08"
    ? `https://nsearchives.nseindia.com/content/cm/BhavCopy_NSE_CM_0_0_0_${ds.replace(/-/g, "")}_F_0000.csv.zip`
    : `https://nsearchives.nseindia.com/content/historical/EQUITIES/${d.getUTCFullYear()}/${MON[d.getUTCMonth()]}/cm${pad(d.getUTCDate())}${MON[d.getUTCMonth()]}${d.getUTCFullYear()}bhav.csv.zip`;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0", Referer: "https://www.nseindia.com/" } });
  if (!res.ok) { await writeFile(file, ""); return null; }
  const csv = unzipFirst(Buffer.from(await res.arrayBuffer()));
  await writeFile(file, csv);
  return parse(csv);
}
function parse(csv) {
  if (!csv) return null;
  const lines = csv.trim().split(/\r?\n/);
  const h = lines[0].split(",").map((x) => x.trim());
  const ix = (...n) => n.map((x) => h.indexOf(x)).find((i) => i >= 0);
  const c = { sym: ix("SYMBOL", "TckrSymb"), series: ix("SERIES", "SctySrs"), open: ix("OPEN", "OpnPric"), close: ix("CLOSE", "ClsPric"), prev: ix("PREVCLOSE", "PrvsClsgPric"), name: ix("FinInstrmNm") };
  const m = new Map();
  for (const l of lines.slice(1)) {
    const f = l.split(",");
    if (!["EQ", "BE", "BZ", "SM", "ST"].includes(f[c.series])) continue;
    m.set(f[c.sym], { sym: f[c.sym], series: f[c.series], open: +f[c.open], close: +f[c.close], prev: +f[c.prev], name: c.name != null ? f[c.name] : "" });
  }
  return m;
}
async function prevDay(ds) {
  const d = new Date(ds + "T00:00:00Z");
  for (let k = 1; k <= 8; k++) {
    const p = new Date(d.getTime() - k * 86400e3);
    if (p.getUTCDay() === 0 || p.getUTCDay() === 6) continue;
    const b = await bhav(p.toISOString().slice(0, 10));
    if (b && b.size) return b;
  }
  return null;
}
const word = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !/^(the|ltd|limited|india)$/.test(w))[0] || "";

const raw = JSON.parse(await readFile(new URL("public/ipos.json", ROOT), "utf8"));
const ipos = Array.isArray(raw) ? raw : raw.ipos;
const live = JSON.parse(await readFile(new URL("public/live-data.json", ROOT), "utf8"));
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const res = { match: 0, fixed: 0, differs: [], notOnNse: [], noData: 0 };
for (const ipo of ipos) {
  if (!ipo.listedAt || !ipo.listing || ipo.listing > today) continue;
  if (DAYS && (Date.parse(today) - Date.parse(ipo.listing)) / 86400e3 > DAYS) continue;
  const day = await bhav(ipo.listing);
  const prev = day ? await prevDay(ipo.listing) : null;
  if (!day || !prev) { res.noData++; continue; }
  const w = word(ipo.company || ipo.name);
  const cands = [...day.values()].filter((x) => !prev.has(x.sym) && [ipo.priceMax, ipo.priceMin].some((p) => p && Math.abs(x.prev - p) < 0.01) && (word(x.name) === w || x.sym.toLowerCase().startsWith(w.slice(0, 4))));
  if (cands.length !== 1) { res.notOnNse.push(`${ipo.id} (${ipo.type}, ${ipo.listing}, ours ${ipo.listedAt})`); continue; }
  const x = cands[0];
  if (Math.abs(x.open - ipo.listedAt) <= 0.06) { res.match++; continue; }
  res.differs.push(`${ipo.id}: ours ${ipo.listedAt} vs NSE open ${x.open} (${x.sym}, issue ${x.prev}, close ${x.close})`);
  if (FIX) {
    ipo.listedAt = x.open;
    if (live.ipos?.[ipo.id]) live.ipos[ipo.id].listedAt = x.open;
    res.fixed++;
  }
}
console.log(`Listed IPOs checked against NSE: ${res.match} match, ${res.differs.length} differ, ${res.notOnNse.length} not found on NSE (BSE-only or no unique match), ${res.noData} no bhavcopy`);
for (const d of res.differs) console.log("  DIFF", d);
for (const d of res.notOnNse) console.log("  NOT ON NSE", d);
if (FIX && res.fixed) {
  await writeFile(new URL("public/ipos.json", ROOT), JSON.stringify(raw, null, 2));
  await writeFile(new URL("public/live-data.json", ROOT), JSON.stringify(live, null, 2));
  console.log(`Fixed ${res.fixed} listing price(s) to NSE's official open.`);
}
