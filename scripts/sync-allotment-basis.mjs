/**
 * Real allotment chances from the official Basis of Allotment.
 *
 * Once the registrar finalises allotment, Chittorgarh's subscription page
 * publishes the Basis of Allotment table (from the registrar's document):
 * per category, the number of applications and the number of allottees.
 * The real chance of getting shares is allottees / applications.
 *
 * Stored on each IPO in public/ipos.json as:
 *   allotmentBasis: {
 *     source, fetchedAt,
 *     categories: { retail: { offered, applications, allottees, times }, snii, bnii, nii, qib, employee, ... }
 *   }
 *
 * Before the basis is published the site shows only what is provably true
 * from share subscription (see allotmentChance in src/App.jsx) — never an
 * invented "applications" figure.
 *
 * Run by the data workflow after sanitize. Never fails the run.
 */
import { readFile, writeFile } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { isIpoVisible, istTodayYmd } from "../src/seo.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const IPOS_PATH = path.join(ROOT, "public", "ipos.json");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const MAX_FETCHES = 25;

const decode = (s) =>
  s.replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&#8377;|&#x20b9;/gi, "₹")
    .replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();
const num = (s) => {
  const m = String(s || "").replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
};
const attr = (tag, name) => {
  const m = new RegExp(`${name}\\s*=\\s*["']?(\\d+)`, "i").exec(tag);
  return m ? Number(m[1]) : 1;
};

/** Column label → our category key. */
function keyOf(label) {
  const l = label.toLowerCase();
  if (/ex\.?\s*anchor/.test(l)) return "qib";
  if (/anchor/.test(l)) return "anchor";
  if (/total\s*qib/.test(l)) return "qibTotal";
  if (/above|>\s*₹?\s*10/.test(l) || /bnii|big/.test(l)) return "bnii";
  if (/below|<\s*₹?\s*10/.test(l) || /snii|small/.test(l)) return "snii";
  if (/total\s*nii/.test(l)) return "nii";
  if (/^nii|non.?inst/.test(l)) return "nii";
  if (/retail|individual/.test(l)) return "retail";
  if (/employee/.test(l)) return "employee";
  if (/shareholder/.test(l)) return "shareholder";
  if (/policy/.test(l)) return "policyholder";
  if (/market\s*maker/.test(l)) return "marketMaker";
  if (/^total$/.test(l)) return "total";
  return null;
}

/** Parse the "boa-table" (two header rows with colspan/rowspan). */
export function parseBasisOfAllotment(html) {
  const tbl = /<table[^>]*boa-table[^>]*>([\s\S]*?)<\/table>/i.exec(html);
  if (!tbl) return null;
  const thead = /<thead[^>]*>([\s\S]*?)<\/thead>/i.exec(tbl[1]);
  const tbody = /<tbody[^>]*>([\s\S]*?)<\/tbody>/i.exec(tbl[1]);
  if (!thead || !tbody) return null;

  const headRows = thead[1].match(/<tr[\s\S]*?<\/tr>/gi) || [];
  const top = (headRows[0] || "").match(/<th[^>]*>[\s\S]*?<\/th>/gi) || [];
  const sub = ((headRows[1] || "").match(/<th[^>]*>[\s\S]*?<\/th>/gi) || []).map(decode);
  const labels = [];
  let si = 0;
  top.forEach((th, i) => {
    if (i === 0) return; // "Category" label column
    const text = decode(th);
    const cs = attr(th.split(">")[0], "colspan");
    if (cs > 1) for (let k = 0; k < cs; k++) labels.push(sub[si++] || text);
    else labels.push(text);
  });

  const rows = {};
  for (const tr of tbody[1].match(/<tr[\s\S]*?<\/tr>/gi) || []) {
    const cells = (tr.match(/<td[^>]*>[\s\S]*?<\/td>/gi) || []).map(decode);
    if (cells.length < 2) continue;
    rows[cells[0].toLowerCase()] = cells.slice(1);
  }
  const row = (re) => Object.entries(rows).find(([k]) => re.test(k))?.[1];
  const apps = row(/no\.? of applications/);
  const allottees = row(/no\.? of allottees/);
  const offered = row(/allocation/);
  const times = row(/times subscribed/);
  const applied = row(/no\.? of shares applied/);
  if (!apps || !allottees) return null;

  const categories = {};
  labels.forEach((label, i) => {
    const key = keyOf(label);
    if (!key || categories[key]) return;
    const a = num(apps[i]);
    const w = num(allottees[i]);
    if (!(a > 0) || !(w > 0) || !Number.isInteger(a) || !Number.isInteger(w)) return;
    categories[key] = { applications: a, allottees: w, offered: num(offered?.[i]), applied: num(applied?.[i]), times: num(times?.[i]) };
  });
  return Object.keys(categories).length ? categories : null;
}

async function main() {
  const raw = await readFile(IPOS_PATH, "utf-8");
  const crlf = raw.includes("\r\n");
  const ipos = JSON.parse(raw);
  const today = istTodayYmd();

  const targets = ipos.filter((i) => {
    if (!isIpoVisible(i) || !i.chittorgarhUrl) return false;
    if (!["Closed", "Listed"].includes(i.status)) return false;
    if (i.allotmentBasis?.categories?.retail) return false; // already final
    const allot = String(i.allotment || "").slice(0, 10);
    return i.status === "Listed" || (allot && allot <= today);
  }).slice(0, MAX_FETCHES);

  let found = 0;
  for (const ipo of targets) {
    const url = ipo.chittorgarhUrl.replace("/ipo/", "/ipo_subscription/");
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) { console.log(`[boa] ${ipo.id}: HTTP ${res.status}`); continue; }
      const categories = parseBasisOfAllotment(await res.text());
      if (!categories) { console.log(`[boa] ${ipo.id}: not published yet`); continue; }
      ipo.allotmentBasis = { source: url, fetchedAt: new Date().toISOString(), categories };
      found += 1;
      const r = categories.retail;
      console.log(`[boa] ${ipo.id}: retail ${r ? `${r.allottees}/${r.applications} = 1 in ${(r.applications / r.allottees).toFixed(2)}` : "n/a"}`);
    } catch (e) {
      console.log(`[boa] ${ipo.id}: ${e.message}`);
    }
  }

  if (found) {
    const s = JSON.stringify(ipos, null, 2) + "\n";
    await writeFile(IPOS_PATH, crlf ? s.replace(/\n/g, "\r\n") : s, "utf-8");
  }
  console.log(`[boa] checked ${targets.length}, stored ${found}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => console.log(`::warning title=Allotment basis::${e.message}`));
}
