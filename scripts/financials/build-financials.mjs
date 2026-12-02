#!/usr/bin/env node
/**
 * Build public/financials.json from IPO offer documents (RHP / DRHP / Prospectus).
 *
 *   node scripts/financials/build-financials.mjs            # process new/changed docs
 *   node scripts/financials/build-financials.mjs --force    # re-extract everything
 *   node scripts/financials/build-financials.mjs --only id1,id2
 *
 * Inputs : data/financials/doc-index-mainboard.json, data/financials/doc-index-sme.json
 *          (produced by find-mainboard-docs.mjs / find-sme-docs.mjs)
 * Output : public/financials.json  { generatedAt, items: { <ipoId>: record } }
 *
 * The document is the source of truth. A record is "verified" only when the
 * summary table parsed cleanly (units + periods read from the document), the
 * company name matches the document, and the hard sanity checks pass.
 * Anything else is stored as "needs-review" and is NOT shown on the site.
 */
import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "public/financials.json");
const CACHE = path.join(ROOT, ".cache/offer-docs");
const PARSER = path.join(ROOT, "scripts/financials/parse_summary_table.py");
const PYTHON = process.env.PYTHON || "python";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const MAX_PDF_BYTES = 80 * 1024 * 1024;

const args = process.argv.slice(2);
const FORCE = args.includes("--force");
const ONLY = args.includes("--only") ? new Set(args[args.indexOf("--only") + 1].split(",")) : null;

const readJson = (p, fallback) => {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return fallback; }
};

// ---------------------------------------------------------------- name check
const STOP = new Set(["limited", "ltd", "private", "pvt", "the", "and", "of", "india", "co", "company", "corporation", "corp", "&"]);
function nameTokens(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((t) => t && !STOP.has(t));
}
function nameMatches(ipoName, text) {
  const hay = " " + String(text || "").toLowerCase().replace(/[^a-z0-9]/g, " ").replace(/\s+/g, " ") + " ";
  const hayCompact = hay.replace(/\s/g, "");
  const toks = nameTokens(ipoName);
  if (!toks.length) return false;
  // Initial-style names ("Q&T Foods", "M P Steel"): compare compacted letters too.
  const compact = toks.join("");
  if (toks.some((t) => t.length <= 2) && hayCompact.includes(compact)) return true;
  return toks.every((t) => hay.includes(" " + t + " ") || (t.length > 3 && hay.includes(" " + t)));
}

// ---------------------------------------------------------------- download
function pdfFromZip(zipBuf) {
  const script = [
    "import io, sys, zipfile",
    "z = zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))",
    "pdfs = [i for i in z.infolist() if i.filename.lower().endswith('.pdf') and i.file_size > 0]",
    "if not pdfs: sys.exit(3)",
    "key = lambda i: (any(k in i.filename.lower() for k in ('prospectus', 'drhp', 'rhp')), i.file_size)",
    "sys.stdout.buffer.write(z.read(max(pdfs, key=key)))",
  ].join("\n");
  const r = spawnSync(PYTHON, ["-I", "-c", script], { input: zipBuf, maxBuffer: MAX_PDF_BYTES * 2, timeout: 120000 });
  if (r.status !== 0 || !r.stdout?.length) throw new Error("zip had no readable PDF");
  return Buffer.from(r.stdout);
}

async function download(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) return dest;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/pdf,*/*" }, redirect: "follow" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const len = Number(res.headers.get("content-length") || 0);
      if (len > MAX_PDF_BYTES) throw new Error(`too large (${len} bytes)`);
      let buf = Buffer.from(await res.arrayBuffer());
      // Some exchanges publish the offer document as a ZIP: take the main PDF
      // inside (prefer a name containing prospectus/DRHP/RHP, else the largest).
      if (buf.subarray(0, 2).toString() === "PK") buf = pdfFromZip(buf);
      if (buf.subarray(0, 5).toString() !== "%PDF-") throw new Error("not a PDF");
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, buf);
      return dest;
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
}

function parsePdf(file) {
  const r = spawnSync(PYTHON, ["-I", PARSER, file, "--max-pages", "160"], {
    encoding: "utf8", timeout: 240000, maxBuffer: 32 * 1024 * 1024,
  });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error((r.stderr || "parser failed").trim().split("\n").pop());
  return JSON.parse(r.stdout);
}

// ---------------------------------------------------------------- checks
const near = (a, b, tolAbs) => Math.abs(a - b) <= tolAbs;
function sanity(rec) {
  const hard = [], soft = [];
  const i = rec.latestFullYear;
  const v = (k) => (rec.values[k] ? rec.values[k][i] : null);
  const pat = v("pat"), rev = v("revenueOps"), ti = v("totalIncome"), nw = v("netWorth");
  const eps = v("epsBasic") ?? v("eps"), ronw = v("ronw"), ebitda = v("ebitda");
  const top = Math.max(rev ?? -Infinity, ti ?? -Infinity);

  if (i == null) hard.push("no full-year column");
  if (pat == null) hard.push("PAT missing");
  if (rev == null && ti == null) hard.push("revenue/total income missing");
  if (pat != null && Number.isFinite(top) && Math.abs(pat) > top * 1.5 && Math.abs(pat) > 1) soft.push("|PAT| exceeds income (holding/exceptional items?)");
  if (pat != null && eps != null && pat !== 0 && eps !== 0 && Math.sign(pat) !== Math.sign(eps)) hard.push("EPS sign differs from PAT");
  if (ebitda != null && pat != null && ebitda < pat - 0.5 && pat > 0) soft.push("EBITDA below PAT (other income?)");
  if (rev != null && ti != null && ti < rev - 0.5) soft.push("total income below revenue from operations");
  if (ronw != null && pat != null && nw) {
    const calc = (pat / nw) * 100;
    if (pat !== 0 && ronw !== 0 && Math.sign(ronw) !== Math.sign(pat) && nw > 0) soft.push("RoNW sign differs from PAT");
    else if (!near(calc, ronw, Math.max(10, Math.abs(ronw) * 0.35))) soft.push(`RoNW ${ronw}% vs PAT/NW ${calc.toFixed(1)}%`);
  }
  if (!rec.nameVerified) hard.push("company name not found on document's first pages");
  return { hard, soft };
}

// ---------------------------------------------------------------- record
function buildRecord(ipo, doc, parsed) {
  const periods = (parsed.periods || []).map((p) => ({
    label: p.stub ? p.label : (p.fy || p.label),
    fy: p.fy || null,
    months: p.months ?? null,
    stub: !!p.stub,
  }));
  const values = {};
  for (const [k, f] of Object.entries(parsed.fields || {})) values[k] = f.values;
  const latestFullYear = periods.findIndex((p) => p.months === 12);
  const rec = {
    source: {
      docType: doc.docType, title: doc.title || null, pdfUrl: doc.pdfUrl, pageUrl: doc.pageUrl || null,
      filedDate: doc.filedDate || null, exchange: doc.exchange || null,
    },
    unit: "₹ Cr",
    unitRaw: parsed.unitRaw,
    heading: parsed.heading,
    periods,
    values,
    labels: Object.fromEntries(Object.entries(parsed.fields || {}).map(([k, f]) => [k, f.label])),
    latestFullYear: latestFullYear >= 0 ? latestFullYear : null,
    nameVerified: nameMatches(ipo.company || ipo.name, parsed.firstPagesText) || !!doc.nameVerified,
    extractedAt: new Date().toISOString(),
  };
  const { hard, soft } = sanity(rec);
  rec.checks = { failed: hard, warnings: soft };
  rec.status = hard.length ? "needs-review" : "verified";
  return rec;
}

// ---------------------------------------------------------------- main
async function main() {
  const ipos = readJson(path.join(ROOT, "public/ipos.json"), []);
  const byId = new Map((Array.isArray(ipos) ? ipos : ipos.ipos || []).map((i) => [i.id, i]));
  const index = {
    ...(readJson(path.join(ROOT, "data/financials/doc-index-mainboard.json"), {}).items || {}),
    ...(readJson(path.join(ROOT, "data/financials/doc-index-sme.json"), {}).items || {}),
  };
  const out = readJson(OUT, { items: {} });
  out.items = out.items || {};

  const todo = Object.entries(index).filter(([id, doc]) => {
    if (!doc?.pdfUrl || !byId.has(id)) return false;
    if (ONLY && !ONLY.has(id)) return false;
    const prev = out.items[id];
    return FORCE || !prev || prev.source?.pdfUrl !== doc.pdfUrl || prev.status !== "verified";
  });
  console.log(`[financials] ${todo.length} document(s) to process (${Object.keys(index).length} indexed)`);

  let ok = 0, review = 0, failed = 0;
  for (const [id, doc] of todo) {
    const ipo = byId.get(id);
    const file = path.join(CACHE, `${id}.pdf`);
    try {
      await download(doc.pdfUrl, file);
      const parsed = parsePdf(file);
      if (parsed.error) {
        out.items[id] = { source: { docType: doc.docType, pdfUrl: doc.pdfUrl, pageUrl: doc.pageUrl || null }, status: "needs-review", checks: { failed: [parsed.error], warnings: [] }, extractedAt: new Date().toISOString() };
        review++;
        console.log(`  ✗ ${id}: ${parsed.error}`);
        continue;
      }
      const rec = buildRecord(ipo, doc, parsed);
      out.items[id] = rec;
      if (rec.status === "verified") ok++; else review++;
      console.log(`  ${rec.status === "verified" ? "✓" : "?"} ${id} [${rec.unitRaw}] ${rec.periods.map((p) => p.label).join(" | ")}${rec.checks.failed.length ? " — " + rec.checks.failed.join("; ") : ""}`);
    } catch (e) {
      failed++;
      console.log(`  ! ${id}: ${e.message}`);
    }
    // keep progress if interrupted
    if ((ok + review + failed) % 10 === 0) fs.writeFileSync(OUT, JSON.stringify({ ...out, generatedAt: new Date().toISOString() }, null, 2));
  }
  out.generatedAt = new Date().toISOString();
  out.items = Object.fromEntries(Object.entries(out.items).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  const verified = Object.values(out.items).filter((r) => r.status === "verified").length;
  console.log(`[financials] this run: ${ok} verified, ${review} needs-review, ${failed} errors · total verified ${verified}`);
}

main().catch((e) => {
  console.error("[financials] fatal:", e);
  process.exit(1);
});
