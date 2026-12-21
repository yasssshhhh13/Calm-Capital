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
    out[hits[0].id] = { sub: r.sub, asOf: r.asOf };
  }
  return out;
}

export async function getLiveSub(now = Date.now()) {
  const r = await fetch(LIVE_SUB_URL, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36", Accept: "text/html" },
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw new Error("InvestorGain HTTP " + r.status);
  const rows = parseLiveSubPage(await r.text());
  const { ipos } = await getIpos();
  return { at: new Date(now).toISOString(), source: "investorgain", ipos: matchLiveSub(rows, ipos, now) };
}
