// Second-source check for subscription figures: compare IPO Central's final
// QIB / NII / Retail / Total with what our own pipeline stored (InvestorGain /
// exchange figures in public/ipos.json) for every IPO present in both, and
// our listing price with NSE's listing-day open from the bhavcopy.
//
//   node scripts/backtest/crosscheck-ours.mjs
// Reads  scripts/backtest/data/verified.json, public/ipos.json
// Writes scripts/backtest/data/crosscheck.json

import { readFile, writeFile } from "node:fs/promises";

const DATA = new URL("./data/", import.meta.url);
const bt = JSON.parse(await readFile(new URL("verified.json", DATA), "utf8"));
const oursRaw = JSON.parse(await readFile(new URL("../../public/ipos.json", import.meta.url), "utf8"));
const ours = Array.isArray(oursRaw) ? oursRaw : oursRaw.ipos;

const norm = (s) => String(s || "").toLowerCase().replace(/\(.*?\)/g, "").replace(/\b(limited|ltd|india|the|ipo|private|pvt)\b/g, "").replace(/[^a-z0-9]/g, "");
const byName = new Map(ours.filter((o) => o.type !== "SME").map((o) => [norm(o.company || o.name), o]));
const close = (a, b) => a != null && b != null && Math.abs(a - b) <= Math.max(0.05, Math.abs(b) * 0.02);

const out = [];
const tally = { pairs: 0, fieldsCompared: 0, fieldsAgree: 0, listingCompared: 0, listingAgree: 0 };
for (const r of bt) {
  if (!r.sub || r.sub.total == null) continue;
  const n = norm(r.name);
  let o = byName.get(n);
  if (!o) for (const [k, v] of byName) if (k.length >= 6 && n.length >= 6 && (k.startsWith(n) || n.startsWith(k))) { o = v; break; }
  if (!o || !o.sub) continue;
  // same IPO? listing year must agree
  if (o.listing && String(o.listing).slice(0, 4) !== String(r.listingDate || r.year).slice(0, 4)) continue;
  tally.pairs++;
  const theirs = { qib: o.sub.qib, nii: o.sub.nii ?? o.sub.hni, retail: o.sub.retail, total: o.sub.overall ?? o.sub.total };
  const fields = {};
  for (const k of ["qib", "nii", "retail", "total"]) {
    if (r.sub[k] == null || theirs[k] == null) continue;
    tally.fieldsCompared++;
    const ok = close(r.sub[k], theirs[k]);
    if (ok) tally.fieldsAgree++;
    fields[k] = { ipoCentral: r.sub[k], ours: theirs[k], agree: ok };
  }
  let listing = null;
  if (o.listedAt && r.nse?.open) {
    tally.listingCompared++;
    const ok = Math.abs(o.listedAt - r.nse.open) <= 0.06;
    if (ok) tally.listingAgree++;
    listing = { oursListedAt: o.listedAt, nseOpen: r.nse.open, agree: ok };
  }
  out.push({ name: r.name, id: o.id, fields, listing });
}
await writeFile(new URL("crosscheck.json", DATA), JSON.stringify({ tally, rows: out }, null, 1));
console.log("Cross-check vs our stored data:", tally);
for (const x of out) {
  const bad = Object.entries(x.fields).filter(([, v]) => !v.agree).map(([k, v]) => `${k} IC ${v.ipoCentral} vs ours ${v.ours}`);
  if (x.listing && !x.listing.agree) bad.push(`listing ours ${x.listing.oursListedAt} vs NSE open ${x.listing.nseOpen}`);
  if (bad.length) console.log("  DIFF", x.name, "|", bad.join("; "));
}
