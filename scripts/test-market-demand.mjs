// Offline checks for the Market Demand rules (no network).
// Run: node scripts/test-market-demand.mjs
import { consensus, parseInvestorgainGmp, SOURCES } from "./sources/market-demand.mjs";
import { validMarketDemand, marketDemandBacked, marketDemandOver } from "../src/ipoCore.js";
import fs from "node:fs";

let failed = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) failed++; };
const q = (...v) => v.map((gmp, i) => ({ source: `s${i}`, gmp }));

ok(SOURCES.map((s) => s.key).sort().join(",") === "ipogyani,ipowiz", "only IPOWiz and IPOGyani are used (owner)");
c = undefined;

var c = consensus(q(271, 271, 271, 271), 539);
ok(c?.value === 271 && c.mode === "consensus" && c.agree === 4, "4 trackers agree → consensus");
c = consensus(q(119, 114, 98, 98), 425);
ok(c?.value === 98 && c.mode === "median" && c.of === 4, "spread-out trackers (Carlsberg 23 Dec) → lower median ₹98, not blank");
c = consensus(q(5, 5, 15, 15, 11), 142);
ok(c?.value === 11 && c.mode === "median", "5 spread quotes → middle value ₹11");
ok(consensus(q(50, 20, 20, 0), 81) === null, "wildly apart quotes (spread > 40% of price) → withheld");
c = consensus(q(20, 20), 81);
ok(c?.value === 20 && c.mode === "median" && c.of === 2, "2 trackers agreeing → shown");
c = consensus(q(10, 14), 300);
ok(c?.value === 10, "2 trackers differing → lower one (₹10)");
c = consensus(q(20), 81);
ok(c?.value === 20 && c.mode === "single", "only 1 tracker quotes → that value");
c = consensus(q(119, 118.18), 425);
ok(c?.value === 118.18 && c.mode === "median", "IPOWiz ₹119 + IPOGyani ₹118.18 → ₹118.18 (lower)");
c = consensus([{ source: "ipowiz", gmp: 0 }, { source: "ipogyani", gmp: 12 }], 108);
ok(c?.value === 12, "IPOWiz ₹0 (not updated) + IPOGyani ₹12 → ₹12");
c = consensus(q(0, 0), 108);
ok(c?.value === 0, "both ₹0 → ₹0");
ok(consensus(q(5, 60), 100) === null, "2 trackers wildly apart → withheld");
c = consensus(q(0, 0, 0, 1), 75);
ok(c?.value === 0 && c.mode === "consensus", "zero premium is a real value");
for (const vals of [q(119, 114, 98, 98), q(5, 5, 15, 15, 11), q(1, 2, 30, 31), q(10, 40, 41)]) {
  const r = consensus(vals, 425);
  if (r) ok(vals.some((v) => v.gmp === r.value), `published value ${r.value} is one a tracker quotes`);
}

const now = new Date().toISOString();
const ipo = (md) => ({ status: "Open", priceMax: 425, lot: 35, marketDemand: md });
ok(validMarketDemand(ipo({ value: 98, agree: 2, of: 4, mode: "median", at: now }))?.lotProfit === 3430, "site shows median value and est. profit per lot (₹98 × 35)");
{ const once = validMarketDemand(ipo({ value: 98, agree: 2, of: 4, mode: "median", at: now }));
  ok(validMarketDemand(ipo(once))?.value === 98, "median value survives a second validation (client re-merge)"); }
ok(validMarketDemand(ipo({ value: 98, agree: 2, of: 2, mode: "median", at: now }))?.value === 98, "value from 2 trackers is shown");
ok(validMarketDemand(ipo({ value: 98, agree: 1, of: 1, mode: "single", at: now }))?.value === 98, "value from 1 trusted tracker is shown");
ok(validMarketDemand(ipo({ value: 98, agree: 1, of: 1, at: now })) === null, "value without a mode from 1 tracker is rejected");
ok(validMarketDemand(ipo({ value: 98, agree: 2, of: 4, at: now })) === null, "2-agree without median mode is rejected");
ok(validMarketDemand(ipo({ value: 98, agree: 3, of: 4, at: now })) !== null, "old 3-agree format still accepted");

// Every published consensus() result must pass the shared rule (pipeline, sanitize and site agree).
for (const vals of [q(119, 114, 98, 98), q(5, 5, 15, 15, 11), q(20, 20), q(10, 14), q(271, 271, 271)]) {
  const r = consensus(vals, 300);
  ok(r && marketDemandBacked(r), `consensus [${vals.map((v) => v.gmp)}] passes the shared rule`);
}
// No pipeline script may carry its own copy of the rule (the 23 Dec sanitize bug).
for (const f of ["sanitize-and-sync.mjs", "update-market-demand.mjs"]) {
  const src = fs.readFileSync(new URL(`./${f}`, import.meta.url), "utf8");
  ok(/marketDemandBacked/.test(src) && !/md\.agree\s*>=/.test(src), `${f} uses the shared Market Demand rule`);
}

// Site builds still open in old phone tabs re-check Market Demand with their own
// rule. What the pipeline publishes must pass ALL of them, or those users see none.
{
  const src = fs.readFileSync(new URL("./update-market-demand.mjs", import.meta.url), "utf8");
  const m = src.match(/p\.marketDemand = \{[^}]*\}/);
  ok(!!m && /ok: true/.test(m[0]) && /agree: 3\b/.test(m[0]), "pipeline publishes ok:true and legacy agree:3");
  const published = { value: 6, pct: 3.9, ok: true, agree: 3, trackers: 1, of: 2, mode: "median", at: now };
  const oldRules = {
    "before 23 Dec": (md) => md.agree >= 3,
    "23 Dec 17:13": (md) => md.agree >= 3 || (md.mode === "median" && md.of >= 3),
    "23 Dec 17:57": (md) => md.agree >= 3 || (md.mode === "median" && md.of >= 2),
    "23 Dec 22:00": (md) => md.agree >= 3 || (["median", "single", "consensus"].includes(md.mode) && md.of >= 1),
  };
  for (const [name, rule] of Object.entries(oldRules)) ok(rule(published), `site build "${name}" still shows the value`);
  ok(marketDemandBacked(published) && validMarketDemand(ipo(published))?.value === 6, "current site shows it");
}

// Listing day: keep Market Demand until the real listing price is in.
{
  const t = Date.parse("2026-12-24T09:00:00+05:30");
  ok(!marketDemandOver({ status: "Listed", listing: "2026-12-24" }, t), "listing morning, no price yet → still shown");
  ok(marketDemandOver({ status: "Listed", listing: "2026-12-24", listedAt: 509 }, t), "listing price in → hidden (real listing shown)");
  ok(marketDemandOver({ status: "Listed", listing: "2026-12-23" }, t), "day after listing → hidden");
  ok(!marketDemandOver({ status: "Closed", listing: "2026-12-28" }, t), "closed, lists later → shown");
}

const html = String.raw`x{\"~orderby1\":1,\"~ipo_status1\":\"C\",\"Price (₹)\":\"425\",\"~gmp_percent_calc\":\"26.82\",\"~ipo_name\":\"Carlsberg India\"},{\"~orderby1\":2,\"Price (₹)\":\"539\",\"~gmp_percent_calc\":\"50.28\",\"~ipo_name\":\"Anjali Labtech\"},{\"~orderby1\":3,\"Price (₹)\":\"\",\"~gmp_percent_calc\":\"0.00\",\"~ipo_name\":\"No Price Yet\"}`;
const rows = parseInvestorgainGmp(html);
ok(rows.length === 2, "InvestorGain rows parsed; IPO without a price skipped");
ok(rows[0]?.name === "Carlsberg India" && rows[0].gmp === 114 && rows[0].price === 425, "InvestorGain GMP = % × price (26.82% × ₹425 → ₹114)");
ok(rows[1]?.gmp === 271, "Anjali 50.28% × ₹539 → ₹271");

console.log(failed ? `\n${failed} market demand checks FAILED` : "\nAll market demand checks passed");
process.exit(failed ? 1 : 0);
