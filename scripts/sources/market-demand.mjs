// Market Demand (unofficial grey-market premium) from two trackers ONLY:
// IPOWiz and IPOGyani (owner decision 23 Dec 2026, after the 5-tracker mix
// showed wrong values: "just use ipowiz and ipogyani").
//   both quote  -> the lower of the two (conservative; they usually agree);
//                  if only one shows ₹0, the other (₹0 = not updated yet)
//   one quotes  -> that value
//   none        -> nothing (last value held up to 24 h by the pipeline)
//
// Each source: one page load per pipeline run. Parsing is generic over the
// tracker's HTML table: a company column, a GMP column and (if present) a
// price column. Owner decision (17-Dec-2026): show only a 3-of-5 consensus,
// labelled "Market Demand", never the word GMP in the UI.

export const SOURCES = [
  { key: "ipowiz", label: "IPOwiz", url: "https://www.ipowiz.in/ipo-grey-market-premium-live-ipo-gmp" },
  // IPOGyani "Live GMP" table: IPO / status | GMP (₹ and %) | Issue price | Implied price | Recorded at.
  { key: "ipogyani", label: "IPOGyani", url: "https://ipogyani.com/ipo-gmp-today" },
];
// Not used any more (owner: wrong values): IPO Guru (blocks bots), InvestorGain,
// Alphave, IPO Market, IPO Track.
export const MIN_AGREE = 3;
// Fewest trackers that must quote an IPO before Market Demand is shown (2 trusted trackers: 1).
export const MIN_QUOTES = 1;

// InvestorGain: rows from the escaped JSON records embedded in the report page.
export function parseInvestorgainGmp(html) {
  const s = String(html || "").replace(/\\"/g, '"');
  const rows = [];
  const field = (chunk, k) => { const i = chunk.indexOf(`"${k}":"`); if (i < 0) return null; const a = i + k.length + 4; const b = chunk.indexOf('"', a); return b < 0 ? null : chunk.slice(a, b); };
  for (const chunk of s.split('{"~orderby1"').slice(1)) {
    const name = field(chunk, "~ipo_name");
    const pct = Number(field(chunk, "~gmp_percent_calc"));
    const price = parsePrice(field(chunk, "Price (₹)"));
    if (!name || !Number.isFinite(pct) || !(price > 0)) continue;
    rows.push({ name, gmp: Math.round(((pct * price) / 100) * 2) / 2, price });
  }
  return rows;
}
async function investorgainRows(src) {
  const r = await fetch(src.url, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", Accept: "text/html" }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return parseInvestorgainGmp(await r.text());
}

// "₹100 (+23.5%)" -> 100, "₹ 303" -> 303, "−₹2" / "₹-2" -> -2, "—" -> null
export function parseRupee(text) {
  const t = String(text || "").replace(/,/g, "").replace(/\u2212/g, "-");
  const m = t.match(/(-)?\s*₹\s*(-)?\s*(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const v = Number(m[3]);
  return m[1] || m[2] ? -v : v;
}
// "₹512 – ₹539" / "₹ 539" / "₹104–110" -> upper price
export function parsePrice(text) {
  const nums = String(text || "").replace(/,/g, "").match(/\d+(?:\.\d+)?/g);
  if (!nums) return null;
  const v = nums.map(Number).filter((x) => x > 0 && x < 100000);
  return v.length ? Math.max(...v.slice(0, 2)) : null;
}
// "Carlsberg India IPO Mainboard" / "Anjali Labtech MAINBOARD 18 Dec" / "APPL Containers APPL"
export function cleanName(raw) {
  // First line with a real name (logo placeholders render as one letter, e.g. "S")
  const line = String(raw || "").split("\n").map((l) => l.trim()).find((l) => l.length >= 3 && /[A-Za-z].*[A-Za-z].*[A-Za-z]/.test(l)) || "";
  return line
    .split(/\b(?:mainboard|sme|nse sme|bse sme|ipo)\b/i)[0]
    .trim();
}
export const normName = (s) =>
  String(s || "").toLowerCase().replace(/\(.*?\)/g, " ").replace(/\b(limited|ltd|the|ipo|private|pvt)\b/g, " ").replace(/[^a-z0-9]/g, "");

// Runs in the browser: returns [{ name, gmpText, priceText }] from every table with a GMP column.
function extractRowsInPage() {
  const out = [];
  for (const t of document.querySelectorAll("table")) {
    if (!t.rows.length) continue;
    const head = [...t.rows[0].cells].map((c) => c.innerText.trim().toLowerCase());
    if (head.some((h) => /listing gain|listed/.test(h))) continue; // past-listing tables
    const iG = head.findIndex((h) => /\bgmp\b/.test(h));
    if (iG < 0) continue;
    let iN = head.findIndex((h) => /company|^ipo$|ipo name|^ipo\s*\//.test(h));
    if (iN < 0) iN = 0;
    const iP = head.findIndex((h, k) => k !== iG && /price/.test(h) && !/listing/.test(h));
    for (const tr of [...t.rows].slice(1)) {
      const c = [...tr.cells];
      if (c.length <= iG) continue;
      out.push({ name: c[iN]?.innerText.trim() || "", gmpText: c[iG]?.innerText.trim() || "", priceText: iP >= 0 ? c[iP]?.innerText.trim() || "" : "" });
    }
  }
  return out;
}

export async function scrapeSource(page, src) {
  let raw;
  if (src.fetchRows) {
    raw = (await src.fetchRows(src)).map((r) => ({ name: r.name, gmpText: `₹${r.gmp}`, priceText: String(r.price ?? "") }));
  } else {
    await page.goto(src.url, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForTimeout(3500);
    raw = await page.evaluate(extractRowsInPage);
  }
  const rows = [];
  const seen = new Set();
  for (const r of raw) {
    const name = cleanName(r.name);
    const gmp = parseRupee(r.gmpText);
    if (!name || gmp == null) continue;
    const key = normName(name);
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ name, key, gmp, price: parsePrice(r.priceText) });
  }
  return rows;
}

// Find our IPO for a source row: names must match AND the source's price (if
// given) must equal our upper or lower price band, so a quote never lands on
// the wrong company.
export function matchIpo(row, candidates) {
  for (const ipo of candidates) {
    const k = normName(ipo.company || ipo.name);
    if (!k) continue;
    const n = row.key;
    const nameOk = k === n || (n.length >= 6 && k.startsWith(n)) || (k.length >= 6 && n.startsWith(k)) || (n.length >= 8 && k.length >= 8 && n.slice(0, 8) === k.slice(0, 8));
    if (!nameOk) continue;
    if (row.price != null && ipo.priceMax != null) {
      const ok = [ipo.priceMax, ipo.priceMin].some((p) => p != null && Math.abs(p - row.price) < 0.01);
      if (!ok) continue;
    }
    return ipo;
  }
  return null;
}

// values: [{ source, gmp }] -> { value, agree, of, sources, mode } or null
//   mode "consensus": 3+ trackers within 1% of the issue price (or ₹1) of each other.
//   mode "median": no 3-way agreement, but 2+ trackers quote (MIN_QUOTES). Trackers update at
//     different times, so on busy days they spread out (e.g. ₹98 / ₹98 / ₹111 /
//     ₹114). Then we publish the LOWER median: a value a tracker actually quotes,
//     with at least half the trackers at or above it. Conservative, never invented.
//     Withheld if quotes are wildly apart (spread > 40% of issue price, min ₹5).
export function consensus(values, issuePrice) {
  if (values.length < MIN_QUOTES) return null;
  if (values.length === 1) return { value: values[0].gmp, agree: 1, of: 1, sources: [values[0].source], mode: "single" };
  // Two trackers, one shows ₹0 and the other a premium: the ₹0 is a tracker that has
  // not updated that IPO yet (IPOWiz 0 vs IPOGyani 12 for Ecofuel, 23 Dec), so use the premium.
  if (values.length === 2 && values.filter((v) => v.gmp === 0).length === 1) {
    const v = values.find((x) => x.gmp !== 0);
    return { value: v.gmp, agree: 1, of: 2, sources: [v.source], mode: "single" };
  }
  const agreed = strictConsensus(values, issuePrice);
  if (agreed) return agreed;
  const sorted = [...values].sort((a, b) => a.gmp - b.gmp);
  const spread = sorted[sorted.length - 1].gmp - sorted[0].gmp;
  if (spread > Math.max(5, (issuePrice || 0) * 0.4)) return null;
  const value = sorted[Math.floor((sorted.length - 1) / 2)].gmp;
  const tol = Math.max(1, (issuePrice || 0) * 0.01);
  const near = values.filter((w) => Math.abs(w.gmp - value) <= tol);
  return { value, agree: near.length, of: values.length, sources: values.map((x) => x.source), mode: "median" };
}
function strictConsensus(values, issuePrice) {
  const tol = Math.max(1, (issuePrice || 0) * 0.01);
  let best = [];
  for (const v of values) {
    const cluster = values.filter((w) => Math.abs(w.gmp - v.gmp) <= tol);
    if (cluster.length > best.length) best = cluster;
  }
  if (best.length < MIN_AGREE) return null;
  // Publish a value the trackers actually quote: the most-quoted one, lower on a tie.
  const counts = new Map();
  for (const x of best) counts.set(x.gmp, (counts.get(x.gmp) || 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  return { value: top, agree: best.length, of: values.length, sources: best.map((x) => x.source), mode: "consensus" };
}
