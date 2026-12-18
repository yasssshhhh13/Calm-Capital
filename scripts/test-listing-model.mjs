// Checks the browser tree evaluator against sklearn's own predictions
// (public/listing-model.json "checks") and the feature transforms.
import fs from "node:fs";
import { predictRaw, listingFeatures, predictListingGain, bandFor } from "../src/listingModel.js";

const model = JSON.parse(fs.readFileSync(new URL("../public/listing-model.json", import.meta.url), "utf8"));
let fails = 0;
const check = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) fails++; };

for (const [i, c] of model.checks.entries()) {
  const p = predictRaw(model, c.x);
  check(Math.abs(p - c.pred) < 0.01, `matches sklearn #${i}: ${p.toFixed(3)} vs ${c.pred}`);
}

const f = listingFeatures({ qib: 100, nii: 50, retail: 20, total: 60, issueSize: 500, fin: { pat: 10, revenue: 100, eps: 2 }, priceMax: 60 });
check(Math.abs(f.lqib - Math.log1p(100)) < 1e-9 && Math.abs(f.lsize - Math.log1p(500)) < 1e-9, "log transforms");
check(f.pe === 30 && f.margin === 10 && f.profitable === 1, "P/E from price/EPS, margin, profitable");
const g = listingFeatures({ qib: 1, nii: 1, retail: 1, total: 1, issueSize: null, fin: null, priceMax: 100 });
check(g.pe === null && g.margin === null && g.profitable === null && g.lsize === null, "missing financials stay null");

const hot = predictListingGain(model, listingFeatures({ qib: 200, nii: 300, retail: 50, total: 150, issueSize: 800, fin: { pat: 50, revenue: 400, pe: 30 }, priceMax: 100 }));
const cold = predictListingGain(model, listingFeatures({ qib: 0.8, nii: 0.5, retail: 0.9, total: 0.8, issueSize: 3000, fin: { pat: -20, revenue: 400 }, priceMax: 100 }));
check(hot > cold + 20, `hot IPO (${hot.toFixed(1)}%) far above cold IPO (${cold.toFixed(1)}%)`);
check(bandFor(model, 30)?.label === "25 to 50%" && bandFor(model, -5)?.label === "Below 0%" && bandFor(model, 80)?.label === "Above 50%", "band lookup");

console.log(fails ? `\n${fails} FAILED` : "\nAll listing model checks passed");
process.exit(fails ? 1 : 0);
