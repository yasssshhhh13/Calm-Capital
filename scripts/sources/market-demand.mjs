// Market Demand (unofficial grey-market premium) — consensus of several public
// trackers. Nothing is published unless at least MIN_AGREE sources agree.
//
// Each source: one page load per pipeline run. Parsing is generic over the
// tracker's HTML table: a company column, a GMP column and (if present) a
// price column. Owner decision (17-Dec-2026): show only a 3-of-5 consensus,
// labelled "Market Demand", never the word GMP in the UI.

export const SOURCES = [
  { key: "ipowiz", label: "IPOwiz", url: "https://www.ipowiz.in/ipo-grey-market-premium-live-ipo-gmp" },
  { key: "ipoguru", label: "IPO Guru", url: "https://www.ipoguru.in/live-ipo-gmp" },
  { key: "alphave", label: "Alphave", url: "https://www.alphave.in/ipo" },
  { key: "ipomarket", label: "IPO Market", url: "https://www.ipomarket.in/gmp" },
  { key: "ipotrack", label: "IPO Track", url: "https://ipotrack.in/" },
];
export const MIN_AGREE = 3;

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
    let iN = head.findIndex((h) => /company|^ipo$|ipo name/.test(h));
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
  await page.goto(src.url, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForTimeout(3500);
  const raw = await page.evaluate(extractRowsInPage);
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

// values: [{ source, gmp }] -> { value, agree, of, sources } or null
export function consensus(values, issuePrice) {
  if (values.length < MIN_AGREE) return null;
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
  return { value: top, agree: best.length, of: values.length, sources: best.map((x) => x.source) };
}
