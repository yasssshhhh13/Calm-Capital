// Tests for the anchor book: parser checks, lock-in dates, digest unlock alerts.
// Run: node scripts/test-anchor-book.mjs
import { parseAnchorPage, parsePageAllotment, lockDates, investorType, parseDate, publicSummary } from "./sync-anchor-book.mjs";
import { anchorUnlocks, buildDigest } from "../api/_lib/digestEmail.js";

let fails = 0;
const ok = (c, m) => { if (c) console.log(`PASS  ${m}`); else { fails++; console.log(`FAIL  ${m}`); } };

function page({ rows, total, amount, price = 100, intro, locked = [null, null], qib = "60.00%", pctIssue = "30.00", allot = "Wed, 23 Dec 2026", bid = "Dec 17, 2026" }) {
  const shares = intro ?? total;
  const [l30, l90] = locked[0] == null ? [Math.floor(shares / 2), shares - Math.floor(shares / 2)] : locked;
  const fmt = (v) => Number(v).toLocaleString("en-IN");
  return `<div class='col-12' id='anchorinvestorlist'><h2>Anchor Investor Allocation</h2><p>A total of ${fmt(shares)} shares at a price of Rs ${price} per share will be allotted to the anchor investors.</p>
<table class="table"><tbody><tr><td>Bid Date</td><td>${bid}</td></tr><tr><td>Price</td><td>&#8377;${price}.00</td></tr><tr><td>% of QIBs</td><td>${qib}</td></tr>
<tr><td>Shares Locked (30 Days)</td><td>${fmt(l30)}</td></tr><tr><td>Shares Locked (90 Days)</td><td>${fmt(l90)}</td></tr></tbody></table>
<table class='table' id='AnchorTable'><thead><tr><th>#</th><th>Anchor</th><th>Group Entity</th><th>Shares Allotted</th><th>Amt (&#8377; cr.)</th><th>% Allocated</th><th>% Allotment of Issue</th></tr></thead><tbody>
${rows.map((r, i) => `<tr><td>${i + 1}</td><td><a href="#"> ${r[0]} </a></td><td><a> ${r[1]} </a></td><td>${fmt(r[2])}</td><td>${r[3].toFixed(2)}</td><td>${r[4]}</td><td>${r[5]}</td></tr>`).join("")}
</tbody><tfoot><tr><td colspan='3'></td><td><b>${fmt(total)}</b></td><td><b>${amount.toFixed(2)}</b></td><td><b>100</b></td><td><b>${pctIssue}</b></td></tr></tfoot></table></div>
<section id="tentative-schedule"><h2 id="tentative-schedule-title">IPO Timetable</h2> IPO Closes 22 Dec 2026 Tue Allotment ${allot} In 5 days Refunds Thu, 24 Dec 2026</section>`;
}

// 3 anchors at ₹100: 6,00,000 + 3,00,000 + 1,00,000 = 10,00,000 shares = ₹10 Cr
const rows = [
  ["SBI CONSUMPTION OPPORTUNITIES FUND", "SBI MUTUAL FUND", 600000, 6, "60.00", "18.00"],
  ["HDFC LIFE INSURANCE COMPANY LIMITED", "HDFC LIFE", 300000, 3, "30.00", "9.00"],
  ["GOLDMAN SACHS FUNDS", "GOLDMAN SACHS", 100000, 1, "10.00", "3.00"],
];
const good = parseAnchorPage(page({ rows, total: 1000000, amount: 10 }));
ok(good.ok, "valid page parses");
ok(good.book?.investors.length === 3 && good.book.amountCr === 10 && good.book.price === 100 && good.book.bidDate === "2026-12-17", "totals, price and bid date read");
ok(good.book?.pctQib === 60 && good.book.pctIssue === 30 && good.book.locked30 === 500000 && good.book.hidden.length === 0, "secondary figures kept when they check out");
ok(good.book?.investors.map((r) => r.t).join() === "mf,insurance,other", "investor type only from the name");

ok(!parseAnchorPage(page({ rows, total: 1000001, amount: 10 })).ok, "rows not adding up to total → rejected");
ok(!parseAnchorPage(page({ rows, total: 1000000, intro: 1200000, amount: 10 })).ok, "stated total differs → rejected");
ok(!parseAnchorPage(page({ rows, total: 1000000, amount: 12 })).ok, "shares × price ≠ amount → rejected");
ok(!parseAnchorPage("<html>no anchors yet</html>").ok, "no anchor section → nothing stored");

const badLock = parseAnchorPage(page({ rows, total: 1000000, amount: 10, locked: [100, 100] }));
ok(badLock.ok && badLock.book.locked30 === null && badLock.book.hidden.includes("locked"), "locked shares not adding up → only those hidden");
const badQib = parseAnchorPage(page({ rows, total: 1000000, amount: 10, qib: "100.00%" }));
ok(badQib.ok && badQib.book.pctQib === null, "% of QIB over SEBI's 60% cap → hidden");
const badIssue = parseAnchorPage(page({ rows, total: 1000000, amount: 10, pctIssue: "45.00" }));
ok(badIssue.ok && badIssue.book.pctIssue === null, "% of issue not matching rows → hidden");

ok(parseDate("Dec 17, 2026") === "2026-12-17" && parseDate("Wed, 23 Dec 2026") === "2026-12-23" && parseDate("garbage") === null, "date parsing");
const html = page({ rows, total: 1000000, amount: 10 });
ok(parsePageAllotment(html) === "2026-12-23", "page allotment date read");
const d = lockDates("2026-12-23", "2026-12-23");
ok(d?.lockEnd30 === "2027-01-22" && d.lockEnd90 === "2027-03-23", "lock-in ends allotment + 30 / + 90 days (matches Chittorgarh)");
ok(lockDates("2026-12-24", "2026-12-23") === null, "allotment dates disagree → no dates");
ok(investorType("X FUND", "Y") === "other" && investorType("NIPPON INDIA MF", "") === "mf", "type fallback is other");

const book = { name: "Test Ltd", ...good.book, ...d, source: "s", fetchedAt: "t" };
const sum = publicSummary(book, "2026-12-18");
ok(!("investors" in sum) && !JSON.stringify(sum).includes("SBI"), "public summary has no investor names");
ok(sum.allotmentDone === false && sum.count === 3 && sum.mfCr === 6 && sum.insuranceCr === 3, "public summary figures");

// Digest unlock alerts
const books = { "test-ltd": book };
ok(anchorUnlocks(books, "2027-01-22").length === 1 && anchorUnlocks(books, "2027-01-22")[0].days === 30, "30-day unlock on the day");
ok(anchorUnlocks(books, "2027-01-19").length === 1, "unlock within the next 3 days listed");
ok(anchorUnlocks(books, "2027-01-18").length === 0 && anchorUnlocks(books, "2027-01-23").length === 0, "outside window → none");
ok(anchorUnlocks(books, "2027-03-23")[0]?.days === 90, "90-day unlock");
const u = anchorUnlocks(books, "2027-01-22")[0];
ok(Math.abs(u.valueCr - 5) < 1e-9, "value = locked shares × price");

const openIpo = { id: "o", name: "Open Co", company: "Open Co", type: "Mainboard", status: "Open", open: "2027-01-20", close: "2027-01-22", priceMax: 100, sub: {} };
const dg = buildDigest({ ipos: [openIpo], now: new Date("2027-01-22T08:30:00Z"), anchorBooks: books });
ok(dg && dg.html.includes("Anchor lock-in ends") && dg.html.includes("Test Ltd") && dg.text.includes("50% of anchor shares (30-day lock-in)"), "digest shows anchor unlock");
ok(dg.html.includes("That doesn't mean they will be"), "digest says unlock ≠ selling");
const dn = buildDigest({ ipos: [openIpo], now: new Date("2027-01-12T08:30:00Z"), anchorBooks: books });
ok(dn && !dn.html.includes("Anchor lock-in ends"), "no unlock section when none due");

console.log(fails ? `\n${fails} anchor check(s) FAILED` : "\nAll anchor checks passed");
process.exit(fails ? 1 : 0);
