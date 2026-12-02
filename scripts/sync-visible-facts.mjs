// Keep every IPO that is visible on the site in line with its offer document.
//
// Why this exists: the older consensus step only overwrote a stored value when
// two live sources agreed. In practice only one source ever answered, so
// values captured at discovery time (often from the DRAFT prospectus, e.g. an
// "up to ₹3,000 Cr" placeholder) stayed on the site forever.
//
// This step reads each visible IPO's Chittorgarh page (which restates the
// final RHP), validates the numbers (see chittorgarh-facts.mjs) and applies
// them, recording the source on every field. Best-effort: on any failure the
// existing data is left untouched.
//
// Usage: node scripts/sync-visible-facts.mjs [--dry]

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isIpoVisible } from "../src/seo.js";
import { isSameCompanyName } from "./lib/match.mjs";
import { fetchText, htmlToText, parseFacts, listChittorgarhIpos } from "./sources/chittorgarh-facts.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const IPOS_PATH = path.join(ROOT, "public", "ipos.json");
const LIVE_PATH = path.join(ROOT, "public", "live-data.json");
const DRY = process.argv.includes("--dry");

const NUMERIC = ["priceMin", "priceMax", "lot", "faceValue", "issueSize", "freshIssue", "ofs"];
const DATES = ["open", "close", "allotment", "refund", "demat", "listing"];

const norm = (s) => String(s || "").toLowerCase().replace(/limited/g, "ltd").replace(/private/g, "pvt").replace(/[^a-z]/g, "");
const sameNum = (a, b) => a != null && b != null && Math.abs(Number(a) - Number(b)) <= Math.max(Math.abs(Number(b)) * 0.001, 0.005);
const sameExchange = (a, b) => norm(a).replace("emerge", "sme") === norm(b).replace("emerge", "sme");
const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return fallback; }
}

async function main() {
  const ipos = readJson(IPOS_PATH, []);
  const live = readJson(LIVE_PATH, { ipos: {} });
  const visible = ipos.filter((i) => { try { return isIpoVisible(i); } catch { return false; } });
  const now = new Date().toISOString();
  const log = [];
  let changed = 0;

  // Find missing Chittorgarh links by name.
  const missing = visible.filter((i) => !i.chittorgarhUrl);
  if (missing.length) {
    const list = await listChittorgarhIpos();
    for (const ipo of missing) {
      const hit = list.find((l) => isSameCompanyName(ipo.company || ipo.name, l.name.replace(/\s+IPO$/i, "")));
      if (hit) { ipo.chittorgarhUrl = hit.url; log.push(`${ipo.id}: linked ${hit.url}`); changed++; }
    }
  }

  for (const ipo of visible) {
    if (!ipo.chittorgarhUrl) { log.push(`${ipo.id}: no source page found — left as is`); continue; }
    let parsed;
    try {
      parsed = parseFacts(htmlToText(await fetchText(ipo.chittorgarhUrl)));
    } catch (err) {
      log.push(`${ipo.id}: fetch failed (${err.message}) — left as is`);
      continue;
    }
    const { fields: f, rejected } = parsed;
    if (rejected.length) log.push(`${ipo.id}: rejected ${rejected.join(", ")}`);
    if (f.priceMax == null && f.issueSize == null && f.open == null) { log.push(`${ipo.id}: page had no facts — left as is`); continue; }

    const verification = { ...(ipo.verification || {}) };
    const mark = (field, value, note) => {
      verification[field] = { status: "sourced", value, sources: ["rhp"], ref: ipo.chittorgarhUrl, note, updatedAt: now };
    };
    const set = (field, value) => {
      if (value == null) return;
      const same = field === "listedAt" ? ipo[field] != null && Math.abs(ipo[field] - value) < 0.005
        : NUMERIC.includes(field) ? sameNum(ipo[field], value) : String(ipo[field] ?? "") === String(value);
      if (!same) { log.push(`${ipo.id}: ${field} ${JSON.stringify(ipo[field])} → ${JSON.stringify(value)}`); ipo[field] = value; changed++; }
    };

    for (const k of NUMERIC) {
      if (f[k] == null) continue;
      set(k, f[k]);
      mark(k, f[k], k === "issueSize" && f.issueShares ? `${f.issueShares.toLocaleString("en-IN")} shares × ₹${f.priceMax} checked` : undefined);
    }
    // Page gave the total but not the split: keep our split only if it adds up.
    if (f.issueSize != null && f.freshIssue == null && f.ofs == null) {
      const sum = Number(ipo.freshIssue || 0) + Number(ipo.ofs || 0);
      if (!sameNum(sum, f.issueSize)) { set("freshIssue", null); ipo.freshIssue = null; ipo.ofs = null; log.push(`${ipo.id}: cleared fresh/OFS split that did not add up`); }
    }
    for (const k of DATES) {
      if (f[k] == null) continue;
      set(k, f[k]);
      mark(k, f[k]);
    }
    if (f.exchange && !sameExchange(ipo.exchange, f.exchange)) set("exchange", f.exchange);
    if (f.registrar && norm(ipo.registrar).slice(0, 10) !== norm(f.registrar).slice(0, 10)) set("registrar", f.registrar);
    if (f.leadManagers?.length) {
      const ours = norm(ipo.leadManager);
      const listed = f.leadManagers.some((x) => ours && (norm(x).startsWith(ours.slice(0, 10)) || ours.startsWith(norm(x).slice(0, 10))));
      if (!listed || f.leadManagers.length > 1) set("leadManager", f.leadManagers.join(", "));
    }
    const listedYet = ipo.listing && ipo.listing <= istToday();
    if (f.listedAt != null && listedYet) {
      set("listedAt", f.listedAt);
      mark("listedAt", f.listedAt, `${f.listedAtExchange} listing-day open`);
    }
    // Company description, strengths and sector from the RHP text — replacing
    // generated filler ("…is a newly announced IPO in the General sector").
    const filler = (s) => /newly announced (Mainboard|SME) IPO|has filed its DRHP with SEBI and is preparing/i.test(s || "");
    if (f.about && (filler(ipo.about) || !ipo.about || ipo.about !== f.about)) set("about", f.about);
    if (f.strengths?.length && JSON.stringify(ipo.strengths) !== JSON.stringify(f.strengths)) {
      ipo.strengths = f.strengths; changed++; log.push(`${ipo.id}: strengths from RHP (${f.strengths.length})`);
    }
    if (Array.isArray(ipo.strengths) && ipo.strengths.some((s) => /^Established presence in the .* industry$|^Experienced promoter group and leadership team$/i.test(s)) && !f.strengths?.length) {
      ipo.strengths = []; changed++; log.push(`${ipo.id}: removed boilerplate strengths`);
    }
    if (Array.isArray(ipo.risks) && ipo.risks.some((s) => /Subject to regulatory approvals and market conditions|Industry competitive pressures and operating scale constraints/i.test(s))) {
      ipo.risks = []; changed++; log.push(`${ipo.id}: removed boilerplate risks`);
    }
    if (f.sector && ipo.sector !== f.sector) set("sector", f.sector);

    ipo.verification = verification;

    // The live overlay is merged over ipos.json in the app — keep it consistent.
    const patch = live.ipos?.[ipo.id];
    if (patch) {
      if (patch.priceMax != null && f.priceMax != null) patch.priceMax = f.priceMax;
      if (patch.listedAt != null && f.listedAt != null && listedYet) patch.listedAt = f.listedAt;
      if (patch.verification) patch.verification = { ...patch.verification, ...verification };
    }
    await new Promise((r) => setTimeout(r, 900));
  }

  console.log(`[facts] ${visible.length} visible IPOs checked, ${changed} value(s) corrected`);
  for (const line of log) console.log("  " + line);
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### IPO facts check\n${visible.length} visible IPOs, ${changed} correction(s)\n\n${log.map((l) => `- ${l}`).join("\n")}\n`);
  }
  if (!DRY && changed) {
    fs.writeFileSync(IPOS_PATH, JSON.stringify(ipos, null, 2) + "\n");
    fs.writeFileSync(LIVE_PATH, JSON.stringify(live, null, 2) + "\n");
  }
}

main().catch((err) => { console.warn("[facts] failed:", err.message); process.exit(0); });
