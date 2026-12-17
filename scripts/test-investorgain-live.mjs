// Live smoke test for the InvestorGain adapter: loads the real pages and
// prints what each column resolves to. Run: node scripts/test-investorgain-live.mjs
import { chromium } from "playwright";
import { readFile } from "node:fs/promises";
import { GMP_URL, extractTable, columnMap, collectFacts, scrapeSubscription } from "./sources/investorgain.mjs";

const iposBase = JSON.parse(await readFile(new URL("../public/ipos.json", import.meta.url), "utf8"));
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(GMP_URL, { waitUntil: "domcontentloaded", timeout: 45000 });
await page.waitForSelector("table tbody tr td", { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(1500);
const rows = await extractTable(page, "gmp");
console.log("columns:", JSON.stringify(columnMap(rows.headers)));
const facts = collectFacts(rows);
for (const f of facts.slice(0, 8)) console.log(f.name.padEnd(34), JSON.stringify(f.fields));
const sub = await scrapeSubscription(page, iposBase);
const res = sub.result || sub;
for (const [id, v] of Object.entries(res).slice(0, 8)) console.log("SUB", id.padEnd(30), JSON.stringify(v).slice(0, 140));
await browser.close();
