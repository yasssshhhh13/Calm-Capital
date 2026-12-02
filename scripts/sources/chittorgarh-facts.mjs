// Chittorgarh "facts" reader (plain HTTP, no browser).
//
// Chittorgarh's IPO pages restate the final offer document (RHP): price band,
// lot, face value, share counts and ₹ amounts, the timetable and, after
// listing, the listing-day prices. We read the page as text and VALIDATE every
// group of numbers before anyone may use them:
//   • issue ₹ Cr  ≈ total shares × upper price   (employee discounts → 2% slack)
//   • fresh + OFS ≈ total issue
//   • open ≤ close ≤ allotment ≤ refund ≤ credit ≤ listing
// A group that fails validation is dropped, never published.

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

export const LIST_PAGES = [
  "https://www.chittorgarh.com/report/mainboard-ipo-list-in-india-bse-nse/83/",
  "https://www.chittorgarh.com/report/sme-ipo-list-in-india-bse-sme-nse-emerge/84/",
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function fetchText(url, { retries = 2 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en-IN,en;q=0.9" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (err) {
      lastErr = err;
      await sleep(1500 * (attempt + 1));
    }
  }
  throw lastErr;
}

export function htmlToText(raw) {
  return String(raw)
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#8377;|&#x20B9;/gi, "₹")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");
}

const num = (s) => (s == null ? null : parseFloat(String(s).replace(/,/g, "")));
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function ymd(s) {
  const m = String(s || "").match(/([A-Za-z]{3})\w* (\d{1,2}), (\d{4})/);
  if (!m) return null;
  const mo = MONTHS[m[1].toLowerCase()];
  if (!mo) return null;
  return `${m[3]}-${String(mo).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`;
}

const near = (a, b, rel) => Math.abs(a - b) <= Math.max(Math.abs(b) * rel, 0.06);

/** Parse + validate one Chittorgarh IPO page. Returns { fields, rejected, notes }. */
export function parseFacts(text) {
  const t = text;
  const f = {};
  const rejected = [];

  // ── Price band / lot / face value ──
  let m = t.match(/Price Band ₹ ?([\d,.]+) to ₹ ?([\d,.]+)/);
  if (m) { f.priceMin = num(m[1]); f.priceMax = num(m[2]); }
  else if ((m = t.match(/Issue Price ₹ ?([\d,.]+) per share/))) { f.priceMin = f.priceMax = num(m[1]); }
  if (f.priceMax != null && !(f.priceMin > 0 && f.priceMin <= f.priceMax)) { rejected.push("price band"); delete f.priceMin; delete f.priceMax; }

  m = t.match(/Lot Size ([\d,]+) Shares/);
  if (m) f.lot = Math.round(num(m[1]));
  if (f.lot != null && !(f.lot > 0)) { rejected.push("lot"); delete f.lot; }

  m = t.match(/Face Value ₹ ?([\d.]+) per share/);
  if (m) f.faceValue = num(m[1]);
  if (f.faceValue != null && !(f.faceValue >= 0.1 && f.faceValue <= 1000)) { rejected.push("face value"); delete f.faceValue; }

  // ── Issue size (₹ Cr) with share-count cross-check ──
  const total = t.match(/Total Issue Size ([\d,]+) shares \(agg\. up to ₹ ?([\d,.]+) Cr\)/);
  const fresh = t.match(/Fresh Issue ([\d,]+) shares \(agg\. up to ₹ ?([\d,.]+) Cr\)/);
  const ofs = t.match(/Offer for Sale ([\d,]+) shares of ₹ ?[\d.]+ \(agg\. up to ₹ ?([\d,.]+) Cr\)/);
  if (total) {
    const shares = num(total[1]);
    const cr = num(total[2]);
    const saleType = (t.match(/Sale Type (OFS only|Fresh capital only|Fresh Capital-cum-OFS|Fresh capital cum OFS)/i) || [])[1] || "";
    const ofsOnly = /^OFS only$/i.test(saleType);
    const freshOnly = /^Fresh capital only$/i.test(saleType);
    let freshCr = fresh ? num(fresh[2]) : null;
    let ofsCr = ofs ? num(ofs[2]) : null;
    if (ofsOnly) { freshCr = 0; if (ofsCr == null) ofsCr = cr; }
    if (freshOnly) { ofsCr = 0; if (freshCr == null) freshCr = cr; }
    const sharesOk = f.priceMax ? near(shares * f.priceMax / 1e7, cr, 0.02) : true;
    const partsOk = freshCr == null || ofsCr == null || near(freshCr + ofsCr, cr, 0.01);
    if (sharesOk && partsOk) {
      f.issueSize = cr;
      if (freshCr != null) f.freshIssue = freshCr;
      if (ofsCr != null) f.ofs = ofsCr;
      f.issueShares = shares;
    } else {
      rejected.push(`issue size (shares×price ${sharesOk ? "ok" : "mismatch"}, fresh+ofs ${partsOk ? "ok" : "mismatch"})`);
    }
  }

  // ── Timetable ──
  const D = "(\\w{3}, \\w{3} \\d{1,2}, \\d{4})";
  m = t.match(new RegExp(`IPO Timetable.*?IPO Open ${D} IPO Close ${D} Allotment ${D} Refund ${D} Credit of Shares ${D} Listing ${D}`));
  if (m) {
    const keys = ["open", "close", "allotment", "refund", "demat", "listing"];
    const vals = m.slice(1).map(ymd);
    const ordered = vals.every((v, i) => v && (i === 0 || v >= vals[i - 1]));
    if (ordered) keys.forEach((k, i) => { f[k] = vals[i]; });
    else rejected.push("timetable order");
  }

  // ── Exchange ──
  m = t.match(/Listing At (BSE SME|NSE SME|BSE, NSE|NSE, BSE|BSE|NSE)\b/);
  if (m) f.exchange = m[1];

  // ── Registrar & lead managers ──
  m = t.match(/IPO Registrar (.+?) (?:\+?[\d(][\d\s()+-]{6,}|Visit Website|[\w.-]+@)/);
  if (m && m[1].length < 90) f.registrar = m[1].trim();
  m = t.match(/IPO Lead Manager\(s\) (.+?) Lead Manager Reports/);
  if (m && m[1].length < 400) {
    f.leadManagers = m[1].trim().split(/(?<=Ltd\.)\s+|(?<=Limited)\s+|(?<=LLP)\s+/).map((s) => s.trim()).filter(Boolean);
  }

  // ── Listing day (NSE open preferred) ──
  m = t.match(/Listing Day Trading Information Price Details (BSE NSE|NSE BSE|BSE|NSE)(?: SME)? .*?Open ₹ ?([\d,.]+)(?: ₹ ?([\d,.]+))?/);
  if (m) {
    const cols = m[1].split(" ");
    const vals = [num(m[2]), m[3] ? num(m[3]) : null].filter((v) => v != null);
    const v = cols.length === vals.length && cols.includes("NSE") ? vals[cols.indexOf("NSE")] : vals[0];
    if (v > 0 && (!f.priceMax || (v > f.priceMax * 0.2 && v < f.priceMax * 5))) {
      f.listedAt = v;
      f.listedAtExchange = cols.length === vals.length && cols.includes("NSE") ? "NSE" : cols[0];
    } else rejected.push("listing price");
  }

  return { fields: f, rejected };
}

/** Collect {name, url} for every IPO on Chittorgarh's mainboard + SME list pages. */
export async function listChittorgarhIpos() {
  const out = [];
  for (const page of LIST_PAGES) {
    try {
      const raw = await fetchText(page);
      for (const m of raw.matchAll(/<a[^>]+href="((?:https:\/\/www\.chittorgarh\.com)?\/ipo\/[a-z0-9-]+-ipo\/\d+\/)"[^>]*>([^<]{3,120})<\/a>/gi)) {
        const url = m[1].startsWith("http") ? m[1] : `https://www.chittorgarh.com${m[1]}`;
        out.push({ name: htmlToText(m[2]).trim(), url });
      }
    } catch (err) {
      console.warn(`[facts] list page failed ${page}: ${err.message}`);
    }
    await sleep(800);
  }
  return out;
}
