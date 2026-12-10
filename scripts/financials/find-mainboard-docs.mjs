#!/usr/bin/env node
// Find the best offer-document PDF on SEBI for every MAINBOARD IPO in public/ipos.json.
//
// Preference: RHP / Prospectus (abridged prospectus preferred, it is small and carries the
// "Summary of Restated Financial Information" table) > UDRHP > original DRHP.
// Addenda / corrigenda / errata are never selected.
//
// Sources (no search endpoint - it blocks automated clients):
//   SEBI > Filings > Public Issues listings, paginated through the same AJAX call the site uses
//   (POST /sebiweb/ajax/home/getnewslistinfo.jsp, doDirect=<0-based page>):
//     smid=10  Draft Offer Documents filed with SEBI   (DRHP / UDRHP)
//     smid=11  Red Herring Documents filed with ROC    (RHP)
//     smid=12  Final Offer Documents filed with ROC    (Prospectus)
//   Each listing row carries the filing page URL and (usually) the abridged prospectus link.
//   The filing page embeds the main PDF as an iframe "../../../web/?file=<sebi_data/attachdocs/...pdf>".
//
// Usage:
//   node scripts/financials/find-mainboard-docs.mjs [--tmp DIR] [--cache DIR] [--only id1,id2]
//        [--no-verify] [--since YYYY-MM-DD] [--max-pdf-mb 80]
//   --tmp    where PDFs are downloaded for verification (deleted afterwards). Default: OS temp.
//   --cache  if given, listing pages are cached there as JSON for 12h (re-runs become fast).
//   --since  stop crawling listings once rows are older than this date. Default: 2 months before
//            the oldest DRHP-month referenced in ipos.json (min 2023-01-01).
//
// Output: data/financials/doc-index-mainboard.json

import { readFile, writeFile, mkdir, rm, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");
const IPOS_JSON = path.join(ROOT, "public", "ipos.json");
const OUT_JSON = path.join(ROOT, "data", "financials", "doc-index-mainboard.json");

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const SEBI = "https://www.sebi.gov.in";
const AJAX = `${SEBI}/sebiweb/ajax/home/getnewslistinfo.jsp`;
const LISTINGS = [
  { smid: 10, kind: "draft", smText: "Draft Offer Documents filed with SEBI" },
  { smid: 11, kind: "RHP", smText: "Red Herring Documents filed with ROC" },
  { smid: 12, kind: "Prospectus", smText: "Final Offer Documents filed with ROC" },
];
const DELAY_MS = 1100;

// ---------------------------------------------------------------- CLI
const argv = process.argv.slice(2);
const arg = (name, def = null) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : def;
};
const flag = (name) => argv.includes(name);
const TMP_DIR = path.resolve(arg("--tmp", path.join(tmpdir(), "ipo-doc-verify")));
const CACHE_DIR = arg("--cache") ? path.resolve(arg("--cache")) : null;
const ONLY = arg("--only") ? new Set(arg("--only").split(",").map((s) => s.trim())) : null;
const NO_VERIFY = flag("--no-verify");
const MAX_PDF_BYTES = Number(arg("--max-pdf-mb", "80")) * 1024 * 1024;
const PYTHON = process.env.PYTHON || "python";

// ---------------------------------------------------------------- polite HTTP
let lastReq = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function politeFetch(url, opts = {}, { tries = 4, binary = false, maxBytes = Infinity } = {}) {
  let err;
  for (let attempt = 0; attempt < tries; attempt++) {
    const wait = lastReq + DELAY_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastReq = Date.now();
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), binary ? 180000 : 45000);
      const res = await fetch(url, {
        ...opts,
        signal: ctl.signal,
        headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9", ...(opts.headers || {}) },
      });
      try {
        if (res.status === 404) return { status: 404, body: null };
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (binary) {
          const len = Number(res.headers.get("content-length") || 0);
          if (len && len > maxBytes) return { status: 413, body: null, length: len };
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > maxBytes) return { status: 413, body: null, length: buf.length };
          return { status: res.status, body: buf };
        }
        const text = await res.text();
        if (/Unauthorized Request Blocked/i.test(text)) throw new Error("SEBI: Unauthorized Request Blocked");
        return { status: res.status, body: text };
      } finally {
        clearTimeout(timer);
      }
    } catch (e) {
      err = e;
      const backoff = 2000 * 2 ** attempt;
      console.warn(`  ! ${e.message} for ${url.slice(0, 120)} - retry in ${backoff / 1000}s`);
      await sleep(backoff);
    }
  }
  throw err;
}

// ---------------------------------------------------------------- helpers
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, "0");
function parseSebiDate(s) {
  const m = /^([A-Za-z]{3})[a-z]*\s+(\d{1,2}),\s*(\d{4})$/.exec((s || "").trim());
  if (!m || !MONTHS[m[1].toLowerCase()]) return null;
  return `${m[3]}-${pad(MONTHS[m[1].toLowerCase()])}-${pad(m[2])}`;
}
function decodeEntities(s) {
  return (s || "")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&ndash;/g, "–")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}
function absUrl(u) {
  if (!u) return null;
  let s = decodeEntities(u).trim().replace(/\\/g, "/");
  try {
    s = new URL(s, `${SEBI}/filings/public-issues/x/y.html`).href;
  } catch {
    return null;
  }
  // normalise encoding (listing links sometimes contain raw spaces)
  try {
    const url = new URL(s);
    url.pathname = url.pathname
      .split("/")
      .map((seg) => encodeURIComponent(safeDecode(seg)).replace(/%28/g, "(").replace(/%29/g, ")"))
      .join("/");
    return url.href;
  } catch {
    return s;
  }
}
function safeDecode(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
const addDays = (iso, d) => {
  const t = new Date(iso + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
};

// ---------------------------------------------------------------- name normalisation
const STOP = new Set(["limited", "ltd", "private", "pvt", "the", "and", "co"]);
const LOOSE_STOP = new Set(["india", "i"]);
function tokens(name) {
  const t = (name || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "") // investor's -> investors
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  return t.filter((w) => !STOP.has(w));
}
/** strict key: concatenation of significant tokens (so "M P Steel" == "MP Steel", "Cult.fit" == "Cultfit") */
const strictKey = (name) => tokens(name).join("");
/** loose key: also ignores "india" / "(i)" (e.g. "Orient Cables" vs "Orient Cables (India)") */
const looseKey = (name) => tokens(name).filter((w) => !LOOSE_STOP.has(w)).join("");

/** Split a SEBI listing title into company part and doc-type suffix. */
function splitTitle(title) {
  const t = decodeEntities(title);
  const m = /^(.*?\b(?:limited|ltd\.?))(?=$|[\s\-–—_:.(]|\b)(.*)$/i.exec(t);
  if (m) return { company: m[1].trim(), suffix: m[2].replace(/^[\s\-–—_:.]+/, "").trim() };
  const m2 = /^(.*?)\s*[-–—_]\s*((?:u?drhp|rhp|red herring|prospectus|addendum|corrigendum|erratum|draft).*)$/i.exec(t);
  if (m2) return { company: m2[1].trim(), suffix: m2[2].trim() };
  return { company: t, suffix: "" };
}

const REJECT_RE = /addendum|corrigendum|erratum|errata|notice|advertisement|withdraw|clarification|annexure/i;

function classify(row) {
  const { suffix } = splitTitle(row.title);
  const s = suffix.toLowerCase();
  if (REJECT_RE.test(row.title)) return null;
  if (row.kind === "RHP") return "RHP";
  if (row.kind === "Prospectus") return /red herring|\brhp\b/i.test(s) ? "RHP" : "Prospectus";
  if (/\budrhp/i.test(s) || /updated draft/i.test(s)) return "UDRHP";
  return "DRHP";
}

/** Candidate names for one IPO (cleaned company, display name, SEBI slug). */
function ipoNames(ipo) {
  const out = new Set();
  const clean = (n) => {
    if (!n) return null;
    let s = String(n);
    const m = /^(.*?\b(?:limited|ltd\.?))(?=$|[\s\-–—_:.(])/i.exec(s);
    if (m) s = m[1];
    s = s.replace(/\s*[-–—_]\s*(u?drhp|addendum|corrigendum|second|first|third)\b.*$/i, "");
    return s.trim() || null;
  };
  // legalName: registered name when the brand differs (e.g. OYO → Oravel Stays Limited)
  [clean(ipo.legalName), clean(ipo.company), clean(ipo.name)].forEach((n) => n && out.add(n));
  const slug = slugName(ipo.drhp);
  if (slug) out.add(slug);
  return [...out];
}
function slugName(url) {
  const m = /filings\/public-issues\/[a-z]{3}-\d{4}\/(.+?)_\d+\.html/i.exec(url || "");
  if (!m) return null;
  let s = m[1];
  const lm = /^(.*?-(?:limited|ltd))(?:-|$)/.exec(s);
  if (lm) s = lm[1];
  else s = s.replace(/-(u?drhp|addendum|corrigendum|rhp|prospectus).*$/, "");
  return s.replace(/-/g, " ");
}
function drhpLinkMonth(url) {
  const m = /filings\/public-issues\/([a-z]{3})-(\d{4})\//i.exec(url || "");
  if (!m || !MONTHS[m[1].toLowerCase()]) return null;
  return `${m[2]}-${pad(MONTHS[m[1].toLowerCase()])}-01`;
}

// ---------------------------------------------------------------- listings
function parseListing(html, kind) {
  const rows = [];
  const parts = html.split(/<tr role=['"]row['"][^>]*>/i).slice(1);
  for (const part of parts) {
    const dm = /<td>\s*([A-Z][a-z]{2} \d{1,2}, \d{4})\s*<\/td>/.exec(part);
    // Row text is "<title><br><a href='abridged.pdf'>... Abridged Prospectus</a>" - raw on the first
    // (server-rendered) page, HTML-escaped inside the AJAX pages. Normalise both to raw HTML.
    // (the anchor's title="" attribute repeats that HTML, so skip it with a lazy match up to class="points">)
    const am = /<a href=\s*["']([^"']+)["'][\s\S]*?class=["']points["']\s*>([\s\S]*?)<\/a>\s*(?:<\/a>\s*)?(?:<\/td>|<\/tr>|$)/i.exec(part);
    if (!dm || !am) continue;
    let inner = am[2];
    for (let k = 0; k < 3 && /&(lt|gt|amp|quot|#39);/.test(inner); k++) inner = decodeEntities(inner); // sometimes double-escaped
    const cut = inner.search(/<(br|span|a|em)\b/i);
    const titleHtml = cut >= 0 ? inner.slice(0, cut) : inner;
    // extra links appended to a row: abridged prospectus (wanted) or corrigendum/addendum (ignored)
    let ab = null;
    for (const lm of inner.matchAll(/<a\b[^>]*href=\s*["']([^"']+)["'][^>]*>([\s\S]*?)(?:<\/a>|$)/gi)) {
      const text = lm[2].replace(/<[^>]+>/g, " ");
      if (/corrig|addend|errat/i.test(text + lm[1])) continue;
      if (/abridged|abrid|_p\.pdf$/i.test(text + " " + lm[1])) {
        ab = [lm[0], lm[1], text];
        break;
      }
    }
    rows.push({
      kind,
      date: parseSebiDate(dm[1]),
      title: decodeEntities(titleHtml.replace(/<[^>]+>/g, " ")),
      pageUrl: absUrl(am[1]),
      abridgedUrl: ab ? absUrl(ab[1]) : null,
      abridgedTitle: ab ? decodeEntities(ab[2]) : null,
    });
  }
  const tm = /of (\d+) records/.exec(html);
  return { rows, total: tm ? Number(tm[1]) : null };
}

async function fetchListingPage(L, page) {
  const cacheFile = CACHE_DIR && path.join(CACHE_DIR, `listing-${L.smid}-${page}.html`);
  if (cacheFile && existsSync(cacheFile)) {
    const st = await stat(cacheFile);
    if (Date.now() - st.mtimeMs < 12 * 3600 * 1000) return parseListing(await readFile(cacheFile, "utf8"), L.kind);
  }
  const body = new URLSearchParams({
    nextValue: "1",
    next: "n",
    search: "",
    fromDate: "",
    toDate: "",
    fromYear: "",
    toYear: "",
    deptId: "-1",
    sid: "3",
    ssid: "15",
    smid: String(L.smid),
    ssidhidden: "15",
    intmid: "-1",
    sText: "Filings",
    ssText: "Public Issues",
    smText: L.smText,
    doDirect: String(page),
  }).toString();
  const res = await politeFetch(AJAX, {
    method: "POST",
    body,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Referer: `${SEBI}/sebiweb/home/HomeAction.do?doListing=yes&sid=3&ssid=15&smid=${L.smid}`,
      "X-Requested-With": "XMLHttpRequest",
    },
  });
  const parsed = parseListing(res.body || "", L.kind);
  if (cacheFile && parsed.rows.length) await writeFile(cacheFile, res.body);
  return parsed;
}

async function crawlListing(L, since) {
  const all = [];
  for (let page = 0; page < 400; page++) {
    const { rows, total } = await fetchListingPage(L, page);
    if (!rows.length) break;
    all.push(...rows);
    const oldest = rows.map((r) => r.date).filter(Boolean).sort()[0];
    process.stdout.write(`  smid=${L.smid} page ${page + 1}${total ? "/" + Math.ceil(total / 25) : ""} oldest ${oldest}\r`);
    if (oldest && oldest < since) break;
    if (total && (page + 1) * 25 >= total) break;
  }
  process.stdout.write("\n");
  return all;
}

// ---------------------------------------------------------------- filing page + PDF
async function resolveFilingPage(pageUrl) {
  const res = await politeFetch(pageUrl);
  const html = res.body || "";
  let main = null;
  const iframe = /[?&]file=([^"'&\s>]+\.pdf)/i.exec(html);
  if (iframe) main = absUrl(safeDecode(iframe[1]));
  if (!main) {
    const m = /(?:https?:\/\/www\.sebi\.gov\.in\/)?(sebi_data\/attachdocs\/[^"'<>\s]+\.pdf)/i.exec(html);
    if (m) main = absUrl("/" + m[1]);
  }
  let abridged = null;
  const ab = /(?:https?:\/\/www\.sebi\.gov\.in\/)?(sebi_data\/commondocs\/[^"'<>]+?_p\.pdf)/i.exec(html);
  if (ab) abridged = absUrl("/" + ab[1]);
  const dm = /date_value'?"?>\s*<h5>\s*([A-Z][a-z]{2} \d{1,2}, \d{4})/.exec(html);
  return { main, abridged, date: dm ? parseSebiDate(dm[1]) : null };
}

const PY_EXTRACT = `
import sys, pdfplumber
p, n = sys.argv[1], int(sys.argv[2])
out = []
with pdfplumber.open(p) as pdf:
    for pg in pdf.pages[:n]:
        out.append(pg.extract_text() or "")
sys.stdout.buffer.write("\\n".join(out).encode("utf-8", "replace"))
`;

async function pdfFirstPagesText(url, tag) {
  await mkdir(TMP_DIR, { recursive: true });
  const res = await politeFetch(url, {}, { binary: true, maxBytes: MAX_PDF_BYTES, tries: 3 });
  if (res.status === 404) return { ok: false, why: "404" };
  if (res.status === 413) return { ok: false, why: `too large (${Math.round((res.length || 0) / 1e6)}MB)` };
  const buf = res.body;
  if (!buf || buf.slice(0, 5).toString() !== "%PDF-") return { ok: false, why: "not a PDF" };
  const file = path.join(TMP_DIR, `${tag.replace(/[^a-z0-9-]/gi, "_")}.pdf`);
  await writeFile(file, buf);
  try {
    const r = spawnSync(PYTHON, ["-I", "-c", PY_EXTRACT, file, "3"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0) return { ok: false, why: "pdfplumber failed: " + (r.stderr || "").trim().split("\n").pop() };
    return { ok: true, text: r.stdout || "", bytes: buf.length };
  } finally {
    await rm(file, { force: true });
  }
}

function nameInText(names, text) {
  const t = tokens(text);
  const strictText = t.join("");
  const looseText = t.filter((w) => !LOOSE_STOP.has(w)).join("");
  for (const n of names) {
    const k = strictKey(n);
    if (k.length >= 3 && strictText.includes(k)) return true;
  }
  for (const n of names) {
    const k = looseKey(n);
    if (k.length >= 5 && looseText.includes(k)) return true;
  }
  return false;
}

// ---------------------------------------------------------------- main
async function main() {
  const t0 = Date.now();
  const ipos = JSON.parse(await readFile(IPOS_JSON, "utf8"));
  let mb = ipos.filter((x) => x.type === "Mainboard");
  if (ONLY) mb = mb.filter((x) => ONLY.has(x.id));
  console.log(`Mainboard IPOs: ${mb.length}`);
  if (CACHE_DIR) await mkdir(CACHE_DIR, { recursive: true });

  const months = ipos.filter((x) => x.type === "Mainboard").map((x) => drhpLinkMonth(x.drhp)).filter(Boolean).sort();
  const since = arg("--since") || [addDays(months[0] || "2024-01-01", -62), "2023-01-01"].sort().pop();
  console.log(`Crawling SEBI listings back to ${since} ...`);
  const rows = [];
  for (const L of LISTINGS) rows.push(...(await crawlListing(L, since)));
  console.log(`Listing rows: ${rows.length}`);

  // index rows by strict + loose key of the company part of the title
  const byStrict = new Map();
  const byLoose = new Map();
  for (const r of rows) {
    r.company = splitTitle(r.title).company;
    r.docType = classify(r);
    const sk = strictKey(r.company);
    const lk = looseKey(r.company);
    if (sk) (byStrict.get(sk) || byStrict.set(sk, []).get(sk)).push(r);
    if (lk) (byLoose.get(lk) || byLoose.set(lk, []).get(lk)).push(r);
  }

  const items = {};
  const unmatched = [];
  const RANK = { RHP: 3, Prospectus: 3, UDRHP: 2, DRHP: 1 };

  for (const [i, ipo] of mb.entries()) {
    const names = ipoNames(ipo);
    const strictKeys = new Set(names.map(strictKey).filter((k) => k.length >= 3));
    const looseKeys = new Set(names.map(looseKey).filter((k) => k.length >= 5));
    let cands = [...strictKeys].flatMap((k) => byStrict.get(k) || []);
    let matchMode = "strict";
    if (!cands.length) {
      cands = [...looseKeys].flatMap((k) => byLoose.get(k) || []);
      matchMode = "loose(india/(i) ignored)";
    }
    cands = [...new Map(cands.map((c) => [c.pageUrl, c])).values()];
    const all = cands.length;
    const rejectedAddenda = cands.filter((c) => !c.docType).length;
    cands = cands.filter((c) => c.docType);

    // date sanity
    const linkMonth = drhpLinkMonth(ipo.drhp);
    const listedBy = ipo.status === "Listed" && ipo.listing ? addDays(ipo.listing, 3) : null;
    const notes = [];
    cands = cands.filter((c) => {
      if (listedBy && c.date && c.date > listedBy) return false; // filed after listing: a different (later) issue
      if ((c.docType === "RHP" || c.docType === "Prospectus") && linkMonth && c.date && c.date < addDays(linkMonth, -45))
        return false; // final docs older than the DRHP we know of: an earlier, abandoned attempt
      return true;
    });

    const label = `[${i + 1}/${mb.length}] ${ipo.id}`;
    if (!cands.length) {
      const reason = all
        ? rejectedAddenda === all
          ? "only addendum/corrigendum filings found in listings"
          : "matching filings failed date sanity checks"
        : `no listing title matched names ${JSON.stringify(names)}`;
      console.log(`${label}: UNMATCHED - ${reason}`);
      unmatched.push({ id: ipo.id, name: ipo.company || ipo.name, reason });
      continue;
    }
    // rank: doc class, then has abridged, then date
    cands.sort(
      (a, b) =>
        RANK[b.docType] - RANK[a.docType] ||
        Number(!!b.abridgedUrl) - Number(!!a.abridgedUrl) ||
        (b.docType === "Prospectus") - (a.docType === "Prospectus") ||
        String(b.date).localeCompare(String(a.date))
    );
    const best = cands[0];
    const alt = cands.filter((c) => c !== best).map((c) => `${c.docType} ${c.date}`);
    if (alt.length) notes.push(`other candidates: ${alt.slice(0, 5).join(", ")}`);
    if (matchMode !== "strict") notes.push(`name match ${matchMode}`);

    let fp = { main: null, abridged: null, date: null };
    try {
      fp = await resolveFilingPage(best.pageUrl);
    } catch (e) {
      notes.push(`filing page fetch failed: ${e.message}`);
    }
    const abridgedUrl = best.abridgedUrl || fp.abridged;
    const mainUrl = fp.main;

    let pdfUrl = abridgedUrl || mainUrl;
    let abridged = !!abridgedUrl;
    let nameVerified = false;
    if (!pdfUrl) notes.push("no PDF link found on filing page");
    else if (!NO_VERIFY) {
      const tryOrder = [abridgedUrl, mainUrl].filter(Boolean);
      for (const u of tryOrder) {
        try {
          const r = await pdfFirstPagesText(u, ipo.id);
          if (!r.ok) {
            notes.push(`${u === abridgedUrl ? "abridged" : "main"} PDF: ${r.why}`);
            continue;
          }
          pdfUrl = u;
          abridged = u === abridgedUrl;
          nameVerified = nameInText([best.company, ...names], r.text);
          if (!nameVerified) notes.push(`company name not found on first pages of ${abridged ? "abridged" : "main"} PDF`);
          break;
        } catch (e) {
          notes.push(`PDF fetch failed: ${e.message}`);
        }
      }
    }

    items[ipo.id] = {
      docType: best.docType,
      title: best.title,
      pageUrl: best.pageUrl,
      pdfUrl,
      abridged,
      mainPdfUrl: mainUrl,
      abridgedPdfUrl: abridgedUrl,
      filedDate: best.date || fp.date || null,
      nameVerified,
      note: notes.join("; "),
    };
    console.log(`${label}: ${best.docType} ${best.date} ${abridged ? "abridged" : "main"} verified=${nameVerified} | ${best.title}`);
  }

  const out = { generatedAt: new Date().toISOString(), since, items, unmatched };
  await mkdir(path.dirname(OUT_JSON), { recursive: true });
  if (ONLY && existsSync(OUT_JSON)) {
    // partial run: merge into existing index
    const prev = JSON.parse(await readFile(OUT_JSON, "utf8"));
    out.items = { ...prev.items, ...items };
    out.unmatched = [...(prev.unmatched || []).filter((u) => !ONLY.has(u.id) && !items[u.id]), ...unmatched];
    for (const id of Object.keys(items)) out.unmatched = out.unmatched.filter((u) => u.id !== id);
    for (const u of unmatched) delete out.items[u.id];
  }
  await writeFile(OUT_JSON, JSON.stringify(out, null, 2) + "\n");

  const counts = {};
  for (const it of Object.values(out.items)) counts[it.docType] = (counts[it.docType] || 0) + 1;
  const verified = Object.values(out.items).filter((x) => x.nameVerified).length;
  console.log(`\nDone in ${Math.round((Date.now() - t0) / 1000)}s ->`, path.relative(ROOT, OUT_JSON));
  console.log("by docType:", counts, "| nameVerified:", verified, "| unmatched:", out.unmatched.length);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
