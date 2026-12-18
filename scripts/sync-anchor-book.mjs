/**
 * Anchor book: who the anchor investors are and when their shares unlock.
 *
 * Source: Chittorgarh's IPO subscription page, "Anchor Investor Allocation"
 * table (copied from the anchor allocation letter the company files with the
 * exchange after the anchor bid, the working day before the IPO opens).
 *
 * Nothing is stored unless every check passes:
 *   1. the investor rows add up exactly to the stated total shares,
 *   2. the 30-day and 90-day locked shares add up exactly to that total,
 *   3. total shares × anchor price = total amount (to rounding),
 *   4. the rows' amounts add up to the total amount (to rounding),
 *   5. the anchor price lies inside the IPO's price band,
 *   6. the anchor bid date falls in the week before the IPO opens.
 * Lock-in end dates (SEBI ICDR: 50% for 30 days, 50% for 90 days from the
 * date of allotment) are computed by us from the allotment date, and only
 * when our allotment date and Chittorgarh's timetable agree.
 *
 * Output:
 *   public/ipos.json        ipo.anchor  — free summary, no investor names
 *   api/_lib/anchorBooks.js ANCHOR_BOOKS — full list (served to Premium
 *                            members by /api/subscription?action=anchors)
 *                            and unlock dates for the 2 PM brief.
 *
 * Mainboard only. Run by the data workflow after sanitize. Never fails the run.
 */
import { readFile, writeFile } from "fs/promises";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { isIpoVisible, istTodayYmd } from "../src/seo.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const IPOS_PATH = path.join(ROOT, "public", "ipos.json");
const BOOKS_PATH = path.join(ROOT, "api", "_lib", "anchorBooks.js");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const MAX_FETCHES = 25;
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

const decode = (s) =>
  String(s || "").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&#8377;|&#x20b9;/gi, "₹")
    .replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/\s+/g, " ").trim();
const num = (s) => {
  const t = String(s ?? "").replace(/[,₹\s]/g, "").replace(/^Rs\.?/i, "");
  return /^-?\d+(\.\d+)?%?$/.test(t) ? Number(t.replace("%", "")) : null;
};
const int = (s) => { const n = num(s); return Number.isInteger(n) ? n : null; };
const pad = (n) => String(n).padStart(2, "0");

/** "Dec 17, 2026" | "17 Dec 2026" | "Wed, 23 Dec 2026" → "2026-12-17" */
export function parseDate(s) {
  const t = decode(s).replace(/^[A-Za-z]{3},\s*/, "");
  let m = /^([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})$/.exec(t);
  if (m && MONTHS[m[1].toLowerCase()]) return `${m[3]}-${pad(MONTHS[m[1].toLowerCase()])}-${pad(m[2])}`;
  m = /^(\d{1,2}) ([A-Za-z]{3})[a-z]*\.?,? (\d{4})$/.exec(t);
  if (m && MONTHS[m[2].toLowerCase()]) return `${m[3]}-${pad(MONTHS[m[2].toLowerCase()])}-${pad(m[1])}`;
  return null;
}

export function addDays(ymd, days) {
  return new Date(Date.parse(`${ymd}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

/** Investor type, only when the name says so. Everything else is "other". */
export function investorType(name, group) {
  const s = `${name} ${group}`.toUpperCase();
  if (/MUTUAL FUND|\bMF\b/.test(s)) return "mf";
  if (/INSURANCE|ASSURANCE/.test(s)) return "insurance";
  return "other";
}

/**
 * Parse the anchor section of a Chittorgarh ipo_subscription page.
 * Returns { ok:true, book } or { ok:false, reason }.
 */
export function parseAnchorPage(html) {
  const start = html.indexOf("id='anchorinvestorlist'") >= 0 ? html.indexOf("id='anchorinvestorlist'") : html.indexOf('id="anchorinvestorlist"');
  if (start < 0) return { ok: false, reason: "no anchor section yet" };
  const tableEnd = html.indexOf("</table>", html.indexOf("AnchorTable", start));
  if (tableEnd < 0) return { ok: false, reason: "no anchor table" };
  const sec = html.slice(start, tableEnd + 8);

  const intro = /A total of ([\d,]+) shares at a price of Rs\.? ?([\d,.]+) per share/i.exec(decode(sec));
  const facts = {};
  const factTable = /<table[^>]*>([\s\S]*?)<\/table>/i.exec(sec);
  if (factTable && !/AnchorTable/.test(factTable[0])) {
    for (const tr of factTable[1].match(/<tr[\s\S]*?<\/tr>/gi) || []) {
      const c = (tr.match(/<td[^>]*>[\s\S]*?<\/td>/gi) || []).map(decode);
      if (c.length === 2) facts[c[0].toLowerCase()] = c[1];
    }
  }
  const t = /<table[^>]*AnchorTable[^>]*>([\s\S]*?)<\/table>/i.exec(sec);
  if (!t) return { ok: false, reason: "no anchor table" };
  const head = ((/<thead[^>]*>([\s\S]*?)<\/thead>/i.exec(t[1]) || [])[1] || "").match(/<th[^>]*>[\s\S]*?<\/th>/gi)?.map(decode) || [];
  const expect = ["#", "Anchor", "Group Entity", "Shares Allotted", "Amt (₹ cr.)", "% Allocated", "% Allotment of Issue"];
  if (head.join("|") !== expect.join("|")) return { ok: false, reason: `unexpected columns: ${head.join("|")}` };

  const body = (/<tbody[^>]*>([\s\S]*?)<\/tbody>/i.exec(t[1]) || [])[1] || "";
  const investors = [];
  for (const tr of body.match(/<tr[\s\S]*?<\/tr>/gi) || []) {
    const c = (tr.match(/<td[^>]*>[\s\S]*?<\/td>/gi) || []).map(decode);
    if (c.length !== 7) return { ok: false, reason: "bad row" };
    const row = { n: c[1], g: c[2], s: int(c[3]), a: num(c[4]), pa: num(c[5]), pi: num(c[6]) };
    if (!row.n || !(row.s > 0) || !(row.a > 0) || row.pa == null || row.pi == null) return { ok: false, reason: `bad row: ${c.join("|")}` };
    investors.push(row);
  }
  const foot = (((/<tfoot[^>]*>([\s\S]*?)<\/tfoot>/i.exec(t[1]) || [])[1] || "").match(/<td[^>]*>[\s\S]*?<\/td>/gi) || []).map(decode);
  // tfoot: [colspan 3 blank, shares, amount, 100, % of issue]
  const totShares = int(foot[1]);
  const totAmount = num(foot[2]);
  const pctIssue = num(foot[4]);

  const shares = intro ? int(intro[1]) : null;
  const price = intro ? num(intro[2]) : null;
  const factPrice = num((facts.price || "").replace(/^₹/, ""));
  const bidDate = parseDate(facts["bid date"] || "");
  const pctQib = num(facts["% of qibs"] || "");
  const locked30 = int(facts["shares locked (30 days)"]);
  const locked90 = int(facts["shares locked (90 days)"]);

  const sumShares = investors.reduce((s, r) => s + r.s, 0);
  const sumAmount = investors.reduce((s, r) => s + r.a, 0);
  const fail = (reason) => ({ ok: false, reason });
  if (!investors.length) return fail("no investors");
  if (!(shares > 0) || !(price > 0)) return fail("no total shares/price line");
  if (factPrice !== price) return fail(`price mismatch ${price} vs ${factPrice}`);
  if (totShares !== shares || sumShares !== shares) return fail(`shares don't add up: rows ${sumShares}, total ${totShares}, stated ${shares}`);
  if (!(totAmount > 0)) return fail("no total amount");
  const computedCr = (shares * price) / 1e7;
  if (Math.abs(computedCr - totAmount) > Math.max(0.02, totAmount * 0.001)) return fail(`amount mismatch: ${computedCr.toFixed(2)} vs ${totAmount}`);
  if (Math.abs(sumAmount - totAmount) > 0.006 * investors.length + 0.01) return fail(`row amounts ${sumAmount.toFixed(2)} vs ${totAmount}`);
  if (!bidDate) return fail("no bid date");
  // Secondary figures: hidden (not guessed) when they don't check out.
  const hidden = [];
  const lockedOk = locked30 != null && locked90 != null && locked30 + locked90 === shares;
  if (!lockedOk) hidden.push("locked");
  // SEBI caps anchors at 60% of the QIB portion.
  const qibOk = pctQib > 0 && pctQib <= 60.005;
  if (!qibOk) hidden.push("pctQib");
  const rowPctIssue = investors.reduce((s, r) => s + r.pi, 0);
  const issueOk = pctIssue > 0 && pctIssue <= 60 && Math.abs(rowPctIssue - pctIssue) <= 0.006 * investors.length + 0.02;
  if (!issueOk) hidden.push("pctIssue");

  return {
    ok: true,
    book: {
      bidDate, price, shares, amountCr: totAmount,
      pctQib: qibOk ? pctQib : null, pctIssue: issueOk ? pctIssue : null,
      locked30: lockedOk ? locked30 : null, locked90: lockedOk ? locked90 : null, hidden,
      investors: investors.map((r) => ({ ...r, t: investorType(r.n, r.g) })),
    },
  };
}

/** Chittorgarh's own allotment date from the page timetable. */
export function parsePageAllotment(html) {
  const i = html.indexOf("tentative-schedule-title");
  if (i < 0) return null;
  const text = decode(html.slice(i, i + 8000));
  const m = /Allotment ((?:[A-Za-z]{3}, )?\d{1,2} [A-Za-z]{3} \d{4})/.exec(text);
  return m ? parseDate(m[1]) : null;
}

/** Lock-in end dates, only when both allotment dates agree. */
export function lockDates(ourAllotment, pageAllotment) {
  const a = String(ourAllotment || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || a !== pageAllotment) return null;
  return { allotment: a, lockEnd30: addDays(a, 30), lockEnd90: addDays(a, 90) };
}

/** Public summary (no names) for ipos.json. */
export function publicSummary(book, today) {
  const by = { mf: 0, insurance: 0, other: 0 };
  for (const r of book.investors) by[r.t] += r.a;
  const r2 = (v) => Math.round(v * 100) / 100;
  return {
    bidDate: book.bidDate, price: book.price, shares: book.shares, amountCr: book.amountCr,
    pctQib: book.pctQib, pctIssue: book.pctIssue, count: book.investors.length,
    locked30: book.locked30, locked90: book.locked90,
    ...(book.lockEnd30 ? { allotment: book.allotment, lockEnd30: book.lockEnd30, lockEnd90: book.lockEnd90, allotmentDone: book.allotment <= today } : {}),
    mfCr: r2(by.mf), insuranceCr: r2(by.insurance),
    source: book.source, fetchedAt: book.fetchedAt,
  };
}

async function loadBooks() {
  try {
    const mod = await import(pathToFileURL(BOOKS_PATH).href + `?t=${Date.now()}`);
    return { ...(mod.ANCHOR_BOOKS || {}) };
  } catch {
    return {};
  }
}

function serialiseBooks(books) {
  const lines = Object.keys(books).sort().map((id) => `  ${JSON.stringify(id)}: ${JSON.stringify(books[id])},`);
  return [
    "// GENERATED by scripts/sync-anchor-book.mjs — do not edit by hand.",
    "// Validated anchor books (Chittorgarh anchor allocation table) for mainboard IPOs.",
    "// Keys per investor: n name, g group entity, s shares, a amount (₹ Cr), pa % of anchor,",
    "// pi % of issue, t type by name (mf | insurance | other).",
    "export const ANCHOR_BOOKS = {",
    ...lines,
    "};",
    "",
  ].join("\n");
}

async function main() {
  const raw = await readFile(IPOS_PATH, "utf-8");
  const crlf = raw.includes("\r\n");
  const ipos = JSON.parse(raw);
  const today = istTodayYmd();
  const books = await loadBooks();
  const before = JSON.stringify(books);

  // Equity IPOs only: InvITs/REITs have different lock-in rules.
  const targets = ipos.filter((i) => i.type === "Mainboard" && i.chittorgarhUrl && isIpoVisible(i)
    && !/\b(invit|reit)\b/i.test(`${i.id} ${i.name}`.replace(/-/g, " "))
    && ["Upcoming", "Open", "Closed", "Listed"].includes(i.status));

  let fetched = 0;
  let ipoChanged = false;
  for (const ipo of targets) {
    const have = books[ipo.id];
    // A validated book is final; we only re-read the page to confirm the allotment date
    // until allotment has happened.
    const needFetch = !have || !have.lockEnd30 || have.allotment > today || have.allotment !== String(ipo.allotment || "").slice(0, 10);
    if (needFetch && fetched < MAX_FETCHES) {
      const url = ipo.chittorgarhUrl.replace("/ipo/", "/ipo_subscription/");
      fetched += 1;
      try {
        const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const html = await res.text();
        const parsed = parseAnchorPage(html);
        const open = String(ipo.open || "").slice(0, 10);
        if (parsed.ok && /^\d{4}-\d{2}-\d{2}$/.test(open) && !(parsed.book.bidDate < open && parsed.book.bidDate >= addDays(open, -7))) {
          parsed.ok = false; parsed.reason = `bid date ${parsed.book.bidDate} doesn't fit open date ${open}`;
        }
        if (parsed.ok && ipo.priceMin && ipo.priceMax && (parsed.book.price < Number(ipo.priceMin) || parsed.book.price > Number(ipo.priceMax))) {
          parsed.ok = false; parsed.reason = `anchor price ₹${parsed.book.price} outside band ₹${ipo.priceMin}-${ipo.priceMax}`;
        }
        if (!parsed.ok) {
          console.log(`[anchor] ${ipo.id}: ${parsed.reason}`);
        } else {
          const dates = lockDates(ipo.allotment, parsePageAllotment(html));
          books[ipo.id] = { name: ipo.name, source: url, fetchedAt: new Date().toISOString(), ...parsed.book, ...(dates || {}) };
          console.log(`[anchor] ${ipo.id}: ₹${parsed.book.amountCr} Cr from ${parsed.book.investors.length} anchors${parsed.book.hidden.length ? ` (hidden: ${parsed.book.hidden})` : ""}${dates ? `, lock-in ends ${dates.lockEnd30} / ${dates.lockEnd90}` : ", dates withheld (allotment dates differ)"}`);
        }
      } catch (e) {
        console.log(`[anchor] ${ipo.id}: ${e.message}`);
      }
    }
    const book = books[ipo.id];
    const next = book ? publicSummary(book, today) : undefined;
    if (JSON.stringify(next) !== JSON.stringify(ipo.anchor)) {
      if (next) ipo.anchor = next; else delete ipo.anchor;
      ipoChanged = true;
    }
  }
  // Non-mainboard IPOs never carry an anchor summary.
  for (const ipo of ipos) if (ipo.anchor && ipo.type !== "Mainboard") { delete ipo.anchor; ipoChanged = true; }

  // Keep books until a week after the 90-day lock-in ends (for unlock alerts).
  for (const [id, b] of Object.entries(books)) {
    const until = b.lockEnd90 ? addDays(b.lockEnd90, 7) : addDays(String(b.fetchedAt).slice(0, 10), 120);
    if (until < today) delete books[id];
  }

  if (JSON.stringify(books) !== before) await writeFile(BOOKS_PATH, serialiseBooks(books), "utf-8");
  if (ipoChanged) {
    const s = JSON.stringify(ipos, null, 2) + "\n";
    await writeFile(IPOS_PATH, crlf ? s.replace(/\n/g, "\r\n") : s, "utf-8");
  }
  console.log(`[anchor] fetched ${fetched}, books ${Object.keys(books).length}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => console.log(`::warning title=Anchor book::${e.message}`));
}
