/**
 * Fast live subscription (owner rule: QIB/subscription must update about
 * every 3 minutes while bidding is open; the 30-min data bot is too slow on
 * closing afternoons).
 *
 * Reads InvestorGain's live subscription report (the same single source the
 * bot uses; it is NOT exchange data) straight from its server-rendered page,
 * keeps only rows whose numbers parse cleanly, and maps each row to one of our
 * IPOs by company name AND closing date. The HTTP response is cached by
 * Vercel's CDN for ~2 minutes, so InvestorGain is fetched at most about once
 * per 2 minutes no matter how many visitors are polling.
 */
import { getIpos } from "./ipoData.js";
import { isSameCompanyName } from "../../src/ipoCore.js";

export const LIVE_SUB_URL = "https://www.investorgain.com/report/ipo-subscription-live/333/all/";
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

const strip = (v) => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/&[#\w]+;/g, " ").replace(/\s+/g, " ").trim();
function num(v) {
  const t = strip(v).replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n < 100000 ? n : null;
}

/** "21st Dec 15:40" (IST) in the year of `endDate` -> ISO, or null. */
export function igTime(text, endDate) {
  const m = /(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3})[a-z]*\s+(\d{1,2}):(\d{2})/.exec(strip(text));
  const year = Number(String(endDate || "").slice(0, 4));
  if (!m || !year || MONTHS[m[2].toLowerCase()] == null) return null;
  const utc = Date.UTC(year, MONTHS[m[2].toLowerCase()], Number(m[1]), Number(m[3]), Number(m[4])) - 330 * 60000;
  return Number.isFinite(utc) ? new Date(utc).toISOString() : null;
}

/** Parse the report page into rows: { name, endDate, asOf, sub }. */
export function parseLiveSubPage(html) {
  // The table is embedded as escaped JSON inside the page; unescape it once.
  const s = String(html || "")
    .replace(/\\u003c/g, "<").replace(/\\u003e/g, ">").replace(/\\u0026/g, "&")
    .replace(/\\\\\\"/g, "'").replace(/\\"/g, '"');
  const rows = [];
  const rec = /\{"~idobid":\d+,"~end_dt":"([^"]*)","Name":"([\s\S]*?)","Total":"([\s\S]*?)","QIB":"([^"]*)","SHNI":"([^"]*)","BHNI":"([^"]*)","NII":"([^"]*)","RII":"([^"]*)"/g;
  let m;
  while ((m = rec.exec(s))) {
    const [, endDt, nameHtml, totalHtml, qib, snii, bnii, nii, rii] = m;
    const name = (/title='([^']+)'/.exec(nameHtml) || [])[1] || strip(nameHtml).replace(/\b(IPO|SME|CT|InvIT|REIT)\b/g, "").trim();
    const endDate = String(endDt).slice(0, 10);
    const totalBold = (/<b>([\d.,]+)<\/b>/.exec(totalHtml) || [])[1];
    const sub = { overall: num(totalBold), qib: num(qib), snii: num(snii), bnii: num(bnii), hni: num(nii), retail: num(rii) };
    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || sub.overall == null) continue;
    for (const k of Object.keys(sub)) if (sub[k] == null) delete sub[k];
    rows.push({ name, endDate, asOf: igTime(totalHtml, endDate), sub });
  }
  return rows;
}

/** IST calendar date (YYYY-MM-DD) for a timestamp. */
const istDate = (ms) => new Date(ms + 330 * 60000).toISOString().slice(0, 10);

/** Map rows still open (closing today or later) to our IPO ids. */
export function matchLiveSub(rows, ipos, now = Date.now()) {
  const today = istDate(now);
  const out = {};
  for (const r of rows) {
    if (r.endDate < today) continue;
    const hits = ipos.filter((i) => i && i.close === r.endDate && isSameCompanyName(r.name, i.company || i.name));
    if (hits.length !== 1) continue; // ambiguous or unknown: skip rather than guess
    // A timestamp from the future or more than 2 days old is not "live".
    const t = Date.parse(r.asOf || "");
    if (!Number.isFinite(t) || t > now + 10 * 60000 || now - t > 2 * 864e5) continue;
    if (!out[hits[0].id] || t > Date.parse(out[hits[0].id].asOf)) out[hits[0].id] = { sub: r.sub, asOf: r.asOf };
  }
  return out;
}

// ── IPOWiz (second source; often updates faster on closing afternoons) ──
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";
const pageText = (html) => String(html || "").replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ")
  .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");

/** Our name -> IPOWiz slug candidates, e.g. "Carlsberg India Limited" -> carlsberg-india-ipo. */
export function ipowizSlugs(ipo) {
  const base = String(ipo?.company || ipo?.name || "")
    .replace(/[-–]\s*(U?DRHP|RHP)[-\s\w]*$/i, "")
    .replace(/\b(limited|ltd\.?|ipo)\b/gi, " ")
    .toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (!base) return [];
  return ipo?.type === "SME" ? [`${base}-sme-ipo`, `${base}-ipo`] : [`${base}-ipo`];
}

/** Parse one IPOWiz subscription page: { name, closeDate, asOf, sub } or null. */
export function parseIpowizPage(html) {
  const title = (/<title>([^<]*)<\/title>/i.exec(html) || [])[1] || "";
  const name = (/^(.*?)\s+IPO\s+Subscription/i.exec(title) || [])[1];
  const t = pageText(html);
  const close = /subscription is (?:open till|closed on) (\d{1,2}) ([A-Za-z]+) (\d{4})/i.exec(t);
  const upd = /Updated (\d{1,2}) ([A-Za-z]+) (\d{4}), (\d{1,2}):(\d{2}) (AM|PM) IST/i.exec(t);
  if (!name || !close || !upd) return null;
  const mon = (m) => MONTHS[String(m).slice(0, 3).toLowerCase()];
  if (mon(close[2]) == null || mon(upd[2]) == null) return null;
  const closeDate = new Date(Date.UTC(+close[3], mon(close[2]), +close[1])).toISOString().slice(0, 10);
  let hh = +upd[4] % 12; if (/pm/i.test(upd[6])) hh += 12;
  const asOf = new Date(Date.UTC(+upd[3], mon(upd[2]), +upd[1], hh, +upd[5]) - 330 * 60000).toISOString();
  // "Subscription by Amount" table: Amount Offered, Amount Applied, Nx.
  const sec = (t.split(/Subscription by Amount/i)[1] || "").split(/Subscription by Applications/i)[0];
  const cat = (label) => {
    const m = new RegExp(`(?:^| )${label}(?: \\([^)]*\\))? Rs [\\d,.]+ Cr Rs [\\d,.]+ Cr ([\\d,.]+)x`).exec(sec);
    return m ? num(m[1]) : null;
  };
  const sub = { overall: cat("Total"), qib: cat("QIB"), snii: cat("sNII"), bnii: cat("bNII"), hni: cat("NII"), retail: cat("Retail") };
  if (sub.overall == null) return null;
  for (const k of Object.keys(sub)) if (sub[k] == null) delete sub[k];
  return { name, closeDate, asOf, sub };
}

async function ipowizFor(ipo, now) {
  for (const slug of ipowizSlugs(ipo)) {
    try {
      const r = await fetch(`https://www.ipowiz.in/ipo/subscription/${slug}`, { headers: { "User-Agent": UA, Accept: "text/html" }, signal: AbortSignal.timeout(7000) });
      if (!r.ok) continue;
      const p = parseIpowizPage(await r.text());
      // Same company AND same closing date, and a sane timestamp; otherwise ignore.
      if (!p || p.closeDate !== ipo.close || !isSameCompanyName(p.name, ipo.company || ipo.name)) continue;
      const t = Date.parse(p.asOf);
      if (!Number.isFinite(t) || t > now + 10 * 60000 || now - t > 2 * 864e5) continue;
      return { sub: p.sub, asOf: p.asOf, source: "ipowiz" };
    } catch { /* try the next slug / give up quietly */ }
  }
  return null;
}

async function investorgainRows() {
  const r = await fetch(LIVE_SUB_URL, { headers: { "User-Agent": UA, Accept: "text/html" }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("InvestorGain HTTP " + r.status);
  return parseLiveSubPage(await r.text());
}

/** Newest reading per IPO across InvestorGain + IPOWiz (mainboard IPOs open today). */
export async function getLiveSub(now = Date.now()) {
  const { ipos } = await getIpos();
  const today = istDate(now);
  const open = ipos.filter((i) => i && i.close && i.close >= today && i.open && i.open <= today);
  const [ig, wiz] = await Promise.all([
    investorgainRows().then((rows) => matchLiveSub(rows, ipos, now)).catch(() => ({})),
    Promise.all(open.filter((i) => i.type !== "SME").map((i) => ipowizFor(i, now).then((v) => [i.id, v]))),
  ]);
  const out = {};
  for (const [id, v] of Object.entries(ig)) out[id] = { ...v, source: "investorgain" };
  for (const [id, v] of wiz) {
    if (!v) continue;
    if (!out[id] || Date.parse(v.asOf) > Date.parse(out[id].asOf)) out[id] = v;
  }
  return { at: new Date(now).toISOString(), ipos: out };
}
