#!/usr/bin/env node
// Find the offer-document PDF (RHP / Prospectus, else DRHP) for every SME IPO
// in public/ipos.json and write data/financials/doc-index-sme.json.
//
// Why not NSE/BSE directly: from a plain client, www.nseindia.com/api/* returns
// 403 (curl) / ERR_HTTP2_PROTOCOL_ERROR (headless Chromium), and BSE's
// GetPublicIssData only covers current/forthcoming issues. The PDFs themselves
// ARE downloadable from nsearchives.nseindia.com / bsesme.com / bseindia.com.
// So we discover links from the IPO's InvestorGain page (has a DRHP / RHP /
// Final Prospectus table) with Chittorgarh as a fallback, and only accept a
// page whose company name matches strictly. Every chosen document is
// downloaded and the company name is verified on pages 1-3.
//
// Usage:
//   node scripts/financials/find-sme-docs.mjs [--only id1,id2] [--no-verify]
//        [--cache <dir>] [--keep-cache]
//
// Needs: Node 18+, `python` with pdfplumber (for verification).

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");
const IPOS_PATH = path.join(ROOT, "public", "ipos.json");
const OUT_PATH = path.join(ROOT, "data", "financials", "doc-index-sme.json");

const args = process.argv.slice(2);
const argVal = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const ONLY = argVal("--only") ? new Set(argVal("--only").split(",")) : null;
const VERIFY = !args.includes("--no-verify");
const KEEP_CACHE = args.includes("--keep-cache");
const CACHE_DIR = argVal("--cache") || path.join(os.tmpdir(), "calm-capital-sme-docs");

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const DELAY_MS = 1000;
const MAX_PDF_BYTES = 120 * 1024 * 1024;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);

// ---------------------------------------------------------------- names ----
const decodeEntities = (s) => String(s || "")
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));

const STOP = new Set(["limited", "ltd", "private", "pvt", "the", "co"]);

// Core name: lower-case, no legal suffix, no IPO boilerplate.
function coreName(s) {
  return decodeEntities(s).toLowerCase()
    .replace(/\b(sme\s+)?ipo\b.*$/i, "")         // "X SME IPO Details 2026" -> "X"
    .replace(/\b(private|pvt\.?|limited|ltd\.?)\b/g, " ")
    .replace(/\s+/g, " ").trim();
}
// "Q&T Foods" -> "qtfoods", "S.K.Offset" -> "skoffset", "M P Steel" -> "mpsteel"
const compact = (s) => coreName(s).replace(/[^a-z0-9]/g, "");
const tokens = (s) => coreName(s).replace(/&/g, " ").replace(/[.]/g, "").split(/[^a-z0-9]+/).filter((t) => t && !STOP.has(t));

// Strict: compact forms equal, or identical significant-token sets.
function sameCompany(a, b) {
  const ca = compact(a), cb = compact(b);
  if (!ca || !cb) return false;
  if (ca === cb) return true;
  const ta = [...new Set(tokens(a))].sort().join(" "), tb = [...new Set(tokens(b))].sort().join(" ");
  return ta.length > 0 && ta === tb;
}

// ----------------------------------------------------------------- http ----
function headersFor(url) {
  const h = { "user-agent": UA, "accept-language": "en-US,en;q=0.9", accept: "*/*" };
  const host = new URL(url).hostname;
  if (/nseindia\.com$/.test(host)) h.referer = "https://www.nseindia.com/";
  else if (/bse(india|sme)\.com$/.test(host)) h.referer = "https://www.bseindia.com/";
  return h;
}

let lastReq = 0;
async function politeFetch(url, { binary = false, tries = 4 } = {}) {
  let err;
  for (let i = 0; i < tries; i++) {
    const wait = lastReq + DELAY_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastReq = Date.now();
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), binary ? 240000 : 45000);
      const r = await fetch(url, { headers: headersFor(url), redirect: "follow", signal: ctl.signal });
      if (r.status === 404 || r.status === 410 || r.status === 403) { clearTimeout(t); throw Object.assign(new Error(`HTTP ${r.status}`), { fatal: true }); }
      if (!r.ok) { clearTimeout(t); throw new Error(`HTTP ${r.status}`); }
      const body = binary ? Buffer.from(await r.arrayBuffer()) : await r.text();
      clearTimeout(t);
      lastReq = Date.now();
      return { body, contentType: r.headers.get("content-type") || "", finalUrl: r.url };
    } catch (e) {
      err = e;
      if (e.fatal) break;
      await sleep(2000 * 2 ** i);
    }
  }
  throw err;
}

// -------------------------------------------------------- link discovery ----
// Parse every <a> with a title like "<Name> [SME ]IPO <DocLabel>".
function extractDocLinks(html) {
  const out = [];
  for (const m of html.matchAll(/<a\b([^>]*)>/gi)) {
    const attrs = m[1];
    const title = decodeEntities((attrs.match(/\btitle="([^"]*)"/i) || [])[1] || "");
    const href = decodeEntities((attrs.match(/\bhref="([^"]*)"/i) || [])[1] || "");
    if (!href || !/^https?:/i.test(href)) continue;
    const tm = title.match(/^(.*?)\s*(?:SME\s+)?IPO\s+(DRHP|RHP|Final Prospectus|Prospectus|Draft Prospectus)\s*$/i);
    if (!tm) continue;
    const label = tm[2].toLowerCase();
    const docType = label === "rhp" ? "RHP" : label.includes("draft") || label === "drhp" ? "DRHP" : "Prospectus";
    out.push({ name: tm[1].trim(), docType, url: href.trim(), label: tm[2] });
  }
  // de-dup by url
  const seen = new Set();
  return out.filter((l) => (seen.has(l.url) ? false : (seen.add(l.url), true)));
}

const h1Of = (html) => decodeEntities(((html.match(/<h1[^>]*>([^<]*)/i) || [])[1] || "").trim());

async function discover(ipo) {
  const notes = [];
  const sources = [
    ["InvestorGain", ipo.investorgainUrl],
    ["Chittorgarh", ipo.chittorgarhUrl],
  ].filter(([, u]) => u);
  let all = [];
  let pageUrl = null;
  for (const [src, url] of sources) {
    let html;
    try { html = (await politeFetch(url)).body; } catch (e) { notes.push(`${src} fetch failed: ${e.message}`); continue; }
    const h1 = h1Of(html);
    if (!sameCompany(h1, ipo.company) && !sameCompany(h1, ipo.name)) {
      notes.push(`${src} page name mismatch ("${h1}")`);
      continue;
    }
    const links = extractDocLinks(html).filter((l) => sameCompany(l.name, ipo.company) || sameCompany(l.name, ipo.name));
    if (!pageUrl) pageUrl = url;
    for (const l of links) if (!all.some((a) => a.url === l.url)) all.push({ ...l, source: src, pageUrl: url });
    // InvestorGain's table is complete; only consult Chittorgarh if nothing usable.
    if (all.some((l) => l.docType !== "DRHP" && /\.pdf(\?|$)/i.test(l.url))) break;
  }
  return { links: all, pageUrl, notes };
}

// ------------------------------------------------------------ ranking ----
const isExchangeHost = (u) => /(nsearchives\.nseindia\.com|bsesme\.com|bseindia\.com)/i.test(u);
const kindOf = (u) => /sebi\.gov\.in\/filings\/.*\.html/i.test(u) ? "sebi" : /\.zip(\?|$)/i.test(u) ? "zip" : "pdf";

function rank(l) {
  const kind = kindOf(l.url);
  const final = l.docType !== "DRHP";
  // lower is better
  let r = 0;
  if (kind === "pdf" || kind === "sebi") r += final ? 0 : 100;   // final-doc PDF first, then DRHP PDF
  else r += final ? 200 : 300;                                    // zips last
  if (kind === "sebi") r += 5;
  if (!isExchangeHost(l.url) && kind !== "sebi") r += 10;         // prefer exchange-hosted
  if (l.docType === "RHP") r += 1;                                // Prospectus ⊇ RHP, both fine
  return r;
}

// SEBI filing page -> embedded PDF
async function resolveSebi(url) {
  const { body } = await politeFetch(url);
  const m = body.match(/file=(https?:\/\/[^'"&]+\.pdf)/i) || body.match(/(https?:\/\/www\.sebi\.gov\.in\/sebi_data\/attachdocs\/[^'"]+\.pdf)/i);
  return m ? m[1] : null;
}

// ------------------------------------------------------- verification ----
const PY = String.raw`
import sys, json, zipfile, io, re
import pdfplumber
p = sys.argv[1]
res = {"member": None, "pages": [], "numPages": None, "error": None}
try:
    data = open(p, "rb").read()
    if data[:2] == b"PK":
        z = zipfile.ZipFile(io.BytesIO(data))
        pdfs = [i for i in z.infolist() if i.filename.lower().endswith(".pdf")]
        def score(i):
            n = i.filename.lower()
            bad = any(k in n for k in ("gid", "general information", "abridged", "addendum", "corrigendum", "application", "form"))
            good = any(k in n for k in ("rhp", "prospectus", "drhp", "red herring"))
            return (bad, not good, -i.file_size)
        pdfs.sort(key=score)
        if not pdfs:
            raise Exception("zip has no pdf")
        res["member"] = pdfs[0].filename
        data = z.read(pdfs[0])
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        res["numPages"] = len(pdf.pages)
        for pg in pdf.pages[:3]:
            try:
                res["pages"].append(pg.extract_text() or "")
            except Exception as e:
                res["pages"].append("")
except Exception as e:
    res["error"] = str(e)[:300]
sys.stdout.write(json.dumps(res))
`;

function extractFirstPages(file) {
  const r = spawnSync("python", ["-I", "-c", PY, file], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 180000 });
  if (r.error) return { error: r.error.message, pages: [] };
  try { return JSON.parse(r.stdout); } catch { return { error: (r.stderr || "no output").slice(0, 300), pages: [] }; }
}

const MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
function dateFromText(t) {
  const m = t.match(/Dated?\s*[:\-]?\s*([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?\s*,?\s*(20\d\d)/i)
        || t.match(/Dated?\s*[:\-]?\s*(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s*,?\s*(20\d\d)/i);
  if (!m) return null;
  let mon, day;
  if (/^\d/.test(m[1])) { day = +m[1]; mon = MONTHS[m[2].toLowerCase()]; } else { mon = MONTHS[m[1].toLowerCase()]; day = +m[2]; }
  if (!mon || !day || day > 31) return null;
  return `${m[3]}-${String(mon).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
function dateFromUrl(u) {
  let m = decodeURIComponent(u).match(/_(20\d\d)(\d\d)(\d\d)\d{6}\b/);            // bsesme _YYYYMMDDhhmmss
  if (m && +m[2] <= 12 && +m[3] <= 31) return `${m[1]}-${m[2]}-${m[3]}`;
  m = u.match(/Registration_(\d\d)(\d\d)(20\d\d)\d{6}/);                          // NSE Registration_DDMMYYYYhhmmss
  if (m && +m[2] <= 12) return `${m[3]}-${m[2]}-${m[1]}`;
  m = u.match(/_(\d\d)(\d\d)(20\d\d)\d{4}\.zip/i);                               // bseindia _DDMMYYYYhhmm.zip
  if (m && +m[2] <= 12) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

function classifyCover(text) {
  const t = text.slice(0, 4000).toUpperCase();
  if (/\b(ADDENDUM|CORRIGENDUM)\b/.test(t.slice(0, 600))) return "addendum";
  if (/DRAFT\s+RED\s+HERRING|DRAFT\s+PROSPECTUS/.test(t)) return "DRHP";
  if (/RED\s+HERRING\s+PROSPECTUS/.test(t)) return "RHP";
  if (/\bPROSPECTUS\b/.test(t)) return "Prospectus";
  return null;
}

function nameOnPages(pages, ipo) {
  const text = pages.join("\n");
  const flat = text.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const n of [ipo.company, ipo.name]) {
    const c = compact(n);
    if (c.length >= 4 && flat.includes(c)) return true;
  }
  // all significant tokens present as words (handles "Engg." vs "Engineering"-free variants)
  const words = new Set(text.toLowerCase().replace(/[.]/g, "").split(/[^a-z0-9&]+/));
  const tk = tokens(ipo.company);
  return tk.length > 0 && tk.every((t) => words.has(t));
}

// Streaming download with a stall timeout (some company/lead-manager hosts
// trickle at ~50 KB/s) and an overall deadline; retried with backoff.
const STALL_MS = 30000, TOTAL_MS = 300000;
async function streamDownload(url, tries = 3) {
  let err;
  for (let i = 0; i < tries; i++) {
    const wait = lastReq + DELAY_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastReq = Date.now();
    const ctl = new AbortController();
    let stall = setTimeout(() => ctl.abort(new Error("stalled")), STALL_MS);
    const total = setTimeout(() => ctl.abort(new Error("too slow")), TOTAL_MS);
    try {
      const r = await fetch(url, { headers: headersFor(url), redirect: "follow", signal: ctl.signal });
      if ([403, 404, 410].includes(r.status)) throw Object.assign(new Error(`HTTP ${r.status}`), { fatal: true });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const chunks = []; let n = 0;
      for await (const ch of r.body) {
        clearTimeout(stall); stall = setTimeout(() => ctl.abort(new Error("stalled")), STALL_MS);
        chunks.push(ch); n += ch.length;
        if (n > MAX_PDF_BYTES) throw Object.assign(new Error(`too large (>${MAX_PDF_BYTES} bytes)`), { fatal: true });
      }
      return { body: Buffer.concat(chunks.map((c) => Buffer.from(c))), contentType: r.headers.get("content-type") || "" };
    } catch (e) {
      err = ctl.signal.aborted && ctl.signal.reason ? ctl.signal.reason : e;
      if (e.fatal || /too slow/.test(err.message)) break;
      await sleep(2000 * 2 ** i);
    } finally {
      clearTimeout(stall); clearTimeout(total); lastReq = Date.now();
    }
  }
  throw err;
}

async function download(url) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const f = path.join(CACHE_DIR, crypto.createHash("sha1").update(url).digest("hex") + ".bin");
  if (fs.existsSync(f) && fs.statSync(f).size > 1000) return { file: f, cached: true };
  const { body, contentType } = await streamDownload(url);
  const magic = body.subarray(0, 5).toString("latin1");
  if (!magic.startsWith("%PDF") && !magic.startsWith("PK")) throw new Error(`not a PDF/zip (${contentType}, ${body.length} bytes)`);
  if (body.length > MAX_PDF_BYTES) throw new Error(`too large (${body.length} bytes)`);
  fs.writeFileSync(f, body);
  return { file: f, cached: false };
}

// ---------------------------------------------------------------- main ----
async function processIpo(ipo) {
  const { links, pageUrl, notes } = await discover(ipo);
  if (!links.length) return { unmatched: notes.length ? notes.join("; ") : "no offer-document links found on InvestorGain/Chittorgarh" };

  const cands = links.map((l) => ({ ...l, rank: rank(l) })).sort((a, b) => a.rank - b.rank);
  const alternates = cands.map((c) => ({ docType: c.docType, url: c.url }));
  let fallback = null;

  for (const c of cands) {
    let pdfUrl = c.url;
    const kind = kindOf(c.url);
    if (kind === "sebi") {
      try { pdfUrl = await resolveSebi(c.url); } catch (e) { notes.push(`sebi page failed: ${e.message}`); continue; }
      if (!pdfUrl) { notes.push("sebi page had no pdf"); continue; }
    }
    const entry = {
      docType: c.docType, exchange: ipo.exchange, title: `${c.name} ${c.label}`, pageUrl: c.pageUrl, pdfUrl,
      filedDate: dateFromUrl(pdfUrl), nameVerified: false, note: "",
      format: kindOf(pdfUrl) === "zip" ? "zip" : "pdf", host: new URL(pdfUrl).hostname, source: c.source,
    };
    if (!VERIFY) { entry.note = "not verified (--no-verify)"; return { entry, alternates }; }

    let dl;
    try { dl = await download(pdfUrl); } catch (e) { notes.push(`${c.docType} ${kind} download failed (${e.message}): ${pdfUrl}`); continue; }
    const x = extractFirstPages(dl.file);
    if (!KEEP_CACHE && !dl.cached) { try { fs.unlinkSync(dl.file); } catch {} }
    if (x.error) { notes.push(`${c.docType} unreadable (${x.error}): ${pdfUrl}`); continue; }
    const cover = classifyCover(x.pages.join("\n"));
    if (cover === "addendum") { notes.push(`skipped addendum/corrigendum: ${pdfUrl}`); continue; }
    if (cover && cover !== c.docType) {
      // trust the cover page over the site's label
      notes.push(`site label ${c.docType}, cover says ${cover}`);
      entry.docType = cover;
    }
    entry.filedDate = dateFromText(x.pages.join("\n")) || entry.filedDate;
    entry.numPages = x.numPages;
    if (x.member) entry.zipMember = x.member;
    entry.nameVerified = nameOnPages(x.pages, ipo);
    if (entry.nameVerified) {
      const z = entry.docType === "DRHP" && cands.find((k) => k.docType !== "DRHP" && kindOf(k.url) === "zip");
      if (z) {
        entry.finalDocZip = z.url;
        notes.push(`final ${z.docType} only available as zip (finalDocZip) - it has newer financials than this DRHP`);
      }
      if (entry.format === "zip") notes.push("only a zip was available for the preferred doc; PDF is inside (zipMember)");
      entry.note = notes.join("; ");
      return { entry, alternates };
    }
    notes.push(`name not found on pp.1-3 of ${c.docType}: ${pdfUrl}`);
    if (!fallback) fallback = entry;
  }
  if (fallback) { fallback.note = notes.join("; "); return { entry: fallback, alternates }; }
  return { unmatched: `all candidate documents failed: ${notes.join("; ")}` };
}

async function main() {
  const t0 = Date.now();
  const all = JSON.parse(fs.readFileSync(IPOS_PATH, "utf8"));
  const sme = all.filter((x) => x.type === "SME" && (!ONLY || ONLY.has(x.id)));
  log(`SME IPOs: ${sme.length}; verify=${VERIFY}; cache=${CACHE_DIR}`);

  let prev = { items: {}, unmatched: [] };
  if (ONLY && fs.existsSync(OUT_PATH)) prev = JSON.parse(fs.readFileSync(OUT_PATH, "utf8"));
  const items = { ...prev.items };
  let unmatched = (prev.unmatched || []).filter((u) => !ONLY || !ONLY.has(u.id));

  for (const [i, ipo] of sme.entries()) {
    let r;
    try { r = await processIpo(ipo); } catch (e) { r = { unmatched: `error: ${e.message}` }; }
    if (r.entry) {
      items[ipo.id] = { ...r.entry, alternates: r.alternates };
      unmatched = unmatched.filter((u) => u.id !== ipo.id);
      log(`[${i + 1}/${sme.length}] ${ipo.id}: ${r.entry.docType} ${r.entry.format} verified=${r.entry.nameVerified} ${r.entry.pdfUrl}`);
    } else {
      delete items[ipo.id];
      unmatched.push({ id: ipo.id, name: ipo.company || ipo.name, reason: r.unmatched });
      log(`[${i + 1}/${sme.length}] ${ipo.id}: UNMATCHED ${r.unmatched}`);
    }
  }

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify({ generatedAt: new Date().toISOString(), items, unmatched }, null, 2));
  const v = Object.values(items);
  const count = (f) => v.reduce((m, x) => ((m[f(x)] = (m[f(x)] || 0) + 1), m), {});
  log(`done in ${((Date.now() - t0) / 1000).toFixed(0)}s -> ${OUT_PATH}`);
  log("docType", count((x) => x.docType), "exchange", count((x) => x.exchange), "format", count((x) => x.format));
  log("nameVerified", v.filter((x) => x.nameVerified).length, "/", v.length, "unmatched", unmatched.length);
}

main().catch((e) => { console.error(e); process.exit(1); });
