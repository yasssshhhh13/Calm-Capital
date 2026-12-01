#!/usr/bin/env node
/**
 * Hourly: keep public/financials.json correct for every IPO the site shows.
 *
 *  1. Visible IPOs (isIpoVisible: upcoming ≤30d, open/closed, listed ≤7d).
 *  2. Find offer documents for those that have none yet, or whose document is
 *     still a DRHP (the RHP is filed shortly before the issue opens).
 *  3. Extract financials for new/changed documents (build-financials skips
 *     records that are already verified for the same PDF).
 *
 * Each step is best-effort: a finder failing never blocks the others.
 */
import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import { isIpoVisible } from "../../src/seo.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8")); } catch { return d; } };

const ipos = readJson("public/ipos.json", []);
const visible = (Array.isArray(ipos) ? ipos : []).filter((i) => isIpoVisible(i));
const index = {
  ...(readJson("data/financials/doc-index-mainboard.json", {}).items || {}),
  ...(readJson("data/financials/doc-index-sme.json", {}).items || {}),
};

const needsDoc = (ipo) => {
  const doc = index[ipo.id];
  if (!doc?.pdfUrl) return true;
  // Upgrade DRHP → RHP/Prospectus once the issue is close or live.
  return doc.docType === "DRHP" || doc.docType === "UDRHP" ? ipo.status !== "Listed" : false;
};

const mb = visible.filter((i) => i.type !== "SME" && needsDoc(i)).map((i) => i.id);
const sme = visible.filter((i) => i.type === "SME" && needsDoc(i)).map((i) => i.id);
console.log(`[financials] ${visible.length} visible IPOs · docs to look up: mainboard ${mb.length}, SME ${sme.length}`);

function run(label, args) {
  console.log(`\n[financials] ${label}`);
  const r = spawnSync(process.execPath, args, { cwd: ROOT, stdio: "inherit", timeout: 20 * 60 * 1000 });
  if (r.status !== 0) console.warn(`[financials] ${label} exited ${r.status ?? r.signal} — continuing`);
}

if (mb.length) run("find mainboard documents", ["scripts/financials/find-mainboard-docs.mjs", "--only", mb.join(",")]);
if (sme.length) run("find SME documents", ["scripts/financials/find-sme-docs.mjs", "--only", sme.join(",")]);
run("extract financials", ["scripts/financials/build-financials.mjs", "--only", visible.map((i) => i.id).join(",")]);
