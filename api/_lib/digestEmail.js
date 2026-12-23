/**
 * Premium IPO brief (3 PM and 4 PM IST): one email per member per slot on weekdays when at least one
 * mainboard IPO is open for bidding (SME IPOs are left out). Each open IPO gets its CalmCapital Score with the
 * 3 tests, subscription so far, Market Demand (unofficial, est.) when fresh,
 * and the "similar past IPOs" listing record for mainboard issues. Also lists
 * IPOs opening in the next few days and upcoming allotments / listings, and
 * anchor lock-ins ending today or in the next 3 days (validated anchor books).
 */
import { calculateCalmCapitalScore, isFinalScoreReady, subscriptionDemand } from "../../src/ipoCore.js";
import { similarPastIpos } from "./similarIpos.js";
import { ANCHOR_BOOKS } from "./anchorBooks.js";

export const SITE = "https://calmcapital.space";
const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const n1 = (v) => (v == null || !Number.isFinite(Number(v)) ? "—" : Number(v).toLocaleString("en-IN", { maximumFractionDigits: 1 }));
const xs = (v) => (v == null ? "—" : `${n1(v)}x`);
const rupee = (v) => (v == null ? "—" : `₹${Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`);
const sPct = (v) => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%`);
const GREEN = "#059669", RED = "#dc2626", AMBER = "#b45309", INK = "#0f172a", MUTED = "#64748b", LINE = "#e2e8f0";
const toneColor = (v) => (v == null ? MUTED : v > 0 ? GREEN : v < 0 ? RED : MUTED);

export function istYmd(d = new Date()) {
  return d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}
const addDays = (ymd, k) => new Date(Date.parse(ymd + "T12:00:00Z") + k * 86400e3).toISOString().slice(0, 10);
const dayLabel = (ymd) => new Date(ymd + "T12:00:00Z").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

function scoreWord(score, final) {
  if (!final) return { label: "Provisional", color: "#1c9bda" };
  if (score >= 80) return { label: "Strong", color: GREEN };
  if (score >= 50) return { label: "Moderate", color: AMBER };
  return { label: "High risk", color: RED };
}

function testRow(ok, label, detail) {
  const mark = ok === true ? `<span style="color:${GREEN};font-weight:700">&#10003;</span>` : ok === false ? `<span style="color:${RED};font-weight:700">&#10007;</span>` : `<span style="color:${MUTED}">&#8226;</span>`;
  return `<tr><td style="padding:3px 8px 3px 0;width:16px;vertical-align:top">${mark}</td><td style="padding:3px 0;font-size:13px;color:${INK}"><b>${esc(label)}</b> <span style="color:${MUTED}">· ${esc(detail)}</span></td></tr>`;
}

function ipoCard(ipo, today) {
  const { score, breakdown: b } = calculateCalmCapitalScore(ipo);
  const final = isFinalScoreReady(ipo);
  const so = final ? "" : " so far";
  const d = subscriptionDemand(ipo);
  const w = scoreWord(score, final);
  const passed = (b.demandPassed ? 1 : 0) + (b.finPassed ? 1 : 0) + (b.qibPassed ? 1 : 0);
  const closesToday = ipo.close === today;
  const pMin = ipo.priceMin, pMax = ipo.priceMax || ipo.priceMin;
  const band = pMax ? (pMin && pMin !== pMax ? `${rupee(pMin)}–${rupee(pMax)}` : rupee(pMax)) : "Price TBA";
  const minInv = pMax && ipo.lot ? rupee(pMax * ipo.lot) : null;
  const md = ipo.marketDemand;
  const sim = ipo.type === "Mainboard" ? similarPastIpos(ipo) : null;
  const url = `${SITE}/ipo/${encodeURIComponent(ipo.id)}`;
  const pill = (t, bg, fg) => `<span style="display:inline-block;font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:${bg};color:${fg};margin-right:4px">${esc(t)}</span>`;

  let html = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid ${LINE};border-radius:14px;margin:0 0 14px;border-collapse:separate"><tr><td style="padding:16px 18px">`;
  html += `<div style="margin-bottom:6px">${pill(ipo.type === "SME" ? "SME" : "Mainboard", "#f1f5f9", "#334155")}${closesToday ? pill("Closes today, 5 PM", "#fef2f2", RED) : pill(`Closes ${dayLabel(ipo.close)}`, "#f1f5f9", "#334155")}</div>`;
  html += `<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="vertical-align:top"><div style="font-size:17px;font-weight:700;color:${INK};line-height:1.3">${esc(ipo.company || ipo.name)}</div>`;
  html += `<div style="font-size:12px;color:${MUTED};margin-top:3px">${esc(band)}${ipo.lot ? ` · Lot ${esc(ipo.lot)}` : ""}${minInv ? ` · Min. ${esc(minInv)}` : ""}</div></td>`;
  html += `<td style="vertical-align:top;text-align:right;white-space:nowrap;padding-left:12px"><div style="font-size:26px;font-weight:800;color:${w.color};line-height:1">${score}<span style="font-size:13px;color:${MUTED};font-weight:600">/100</span></div><div style="font-size:11px;color:${w.color};font-weight:700;margin-top:3px">${esc(w.label)} · ${passed} of 3</div></td></tr></table>`;

  html += `<table role="presentation" cellspacing="0" cellpadding="0" style="margin-top:10px">`;
  html += testRow(b.demandPassed, "Investor demand", `NII ${xs(b.demandNii)} · Retail ${xs(b.demandRetail)}${so} (needs NII 25x, retail 10x)`);
  html += testRow(b.finPending ? null : b.finPassed, "Financials & valuation", b.finPending ? "Financials pending" : b.finPassed ? (b.peVal ? `Passes · P/E ${b.peVal}x` : "Passes") : b.finReason);
  html += testRow(b.qibPassed, "QIB demand", `QIB ${xs(b.qibVal)}${so} (needs 50x)`);
  html += `</table>`;

  html += `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:12px;background:#f8fafc;border-radius:10px"><tr>`;
  for (const [k, v] of [["QIB", d.qib], ["NII", d.nii], ["Retail", d.retail], ["Total", d.total]]) {
    html += `<td style="padding:8px 6px;text-align:center"><div style="font-size:10px;color:${MUTED};text-transform:uppercase;letter-spacing:.04em">${k}</div><div style="font-size:14px;font-weight:700;color:${INK}">${xs(v)}</div></td>`;
  }
  html += `</tr></table><div style="font-size:10px;color:${MUTED};margin-top:4px">Subscription${so}</div>`;

  if (md) {
    html += `<div style="font-size:12px;color:${INK};margin-top:10px">Market Demand <span style="color:${MUTED}">· unofficial</span>: <b style="color:${toneColor(md.value)}">${md.value >= 0 ? "+" : "−"}₹${n1(Math.abs(md.value))}${md.pct != null ? ` (${sPct(md.pct)})` : ""}</b>${md.estListing ? ` · est. listing ${esc(rupee(md.estListing))}` : ""}${md.lotProfit != null ? ` · est. ${md.lotProfit >= 0 ? "profit" : "loss"} per lot ₹${Math.abs(md.lotProfit).toLocaleString("en-IN")}` : ""}</div>`;
  }

  if (sim && sim.status === "ok") {
    const s = sim.summary;
    html += `<div style="margin-top:12px;padding:10px 12px;border-radius:10px;background:#ecfdf5;border:1px solid #a7f3d0">`;
    html += `<div style="font-size:12px;color:${INK}"><b>${sim.mode === "full" ? "Similar past IPOs" : "Past IPOs with similar financials"}:</b> ${s.listedUp} of ${s.count} listed above issue price · median listing-day gain <b style="color:${toneColor(s.medianClosePct)}">${sPct(s.medianClosePct)}</b></div>`;
    html += `<div style="font-size:11px;color:${MUTED};margin-top:4px">${sim.matches.map((m) => `${esc(m.name)} <span style="color:${toneColor(m.closePct)}">${sPct(m.closePct)}</span>`).join(" · ")}</div></div>`;
  }

  html += `<div style="margin-top:14px"><a href="${url}" style="display:inline-block;background:${GREEN};color:#fff;text-decoration:none;font-size:13px;font-weight:700;padding:9px 16px;border-radius:10px">Full analysis &rarr;</a></div>`;
  html += `</td></tr></table>`;

  const text = [
    `${ipo.company || ipo.name} (${ipo.type}) · ${closesToday ? "CLOSES TODAY 5 PM" : `closes ${dayLabel(ipo.close)}`}`,
    `Score ${score}/100 · ${w.label} · ${passed} of 3 tests`,
    `  Investor demand: ${b.demandPassed ? "pass" : "fail"} (NII ${xs(b.demandNii)}, Retail ${xs(b.demandRetail)}${so})`,
    `  Financials & valuation: ${b.finPending ? "pending" : b.finPassed ? "pass" : "fail"}${b.finPending ? "" : ` (${b.finPassed && b.peVal ? `P/E ${b.peVal}x` : b.finReason})`}`,
    `  QIB demand: ${b.qibPassed ? "pass" : "fail"} (QIB ${xs(b.qibVal)}${so})`,
    md ? `  Market Demand (unofficial): ${md.value >= 0 ? "+" : "-"}₹${n1(Math.abs(md.value))}${md.estListing ? `, est. listing ${rupee(md.estListing)}` : ""}` : null,
    sim && sim.status === "ok" ? `  ${sim.mode === "full" ? "Similar past IPOs" : "Past IPOs with similar financials"}: ${sim.summary.listedUp} of ${sim.summary.count} listed up, median ${sPct(sim.summary.medianClosePct)}` : null,
    `  ${url}`,
  ].filter(Boolean).join("\n");
  return { html, text, closesToday, score };
}

/** Returns null when there is nothing worth sending (no IPO open for bidding). */
/**
 * Anchor lock-ins ending today .. today+3. SEBI: 50% of anchor shares are
 * locked for 30 days and 50% for 90 days from allotment; dates in the book
 * are computed from the allotment date and only exist when it was confirmed.
 */
export function anchorUnlocks(books, today) {
  const out = [];
  for (const [id, b] of Object.entries(books || {})) {
    if (!b?.allotment || b.allotment > today) continue;
    for (const [date, days, shares] of [[b.lockEnd30, 30, b.locked30], [b.lockEnd90, 90, b.locked90]]) {
      if (!date || date < today || date > addDays(today, 3)) continue;
      out.push({ id, name: b.name, date, days, shares, valueCr: shares ? (shares * b.price) / 1e7 : b.amountCr / 2, price: b.price });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

export function buildDigest({ ipos: all, now = new Date(), updatedAt = null, unsubscribeUrl = `${SITE}/premium`, anchorBooks = ANCHOR_BOOKS, slot = "3pm" }) {
  const label = slot === "4pm" ? "4 PM" : "3 PM";
  const today = istYmd(now);
  // Calm Capital is mainboard-focused: the brief leaves SME IPOs out entirely.
  const ipos = (all || []).filter((i) => i.type === "Mainboard");
  const open = ipos.filter((i) => i.status === "Open" && i.close && i.close >= today);
  if (!open.length) return null;
  open.sort((a, b) => (a.close === today ? 0 : 1) - (b.close === today ? 0 : 1) || (a.type === "SME") - (b.type === "SME") || calculateCalmCapitalScore(b).score - calculateCalmCapitalScore(a).score);
  const shown = open.slice(0, 12);
  const cards = shown.map((i) => ipoCard(i, today));
  const closing = open.filter((i) => i.close === today);
  const soon = ipos.filter((i) => i.status === "Upcoming" && i.open && i.open > today && i.open <= addDays(today, 4)).sort((a, b) => a.open.localeCompare(b.open));
  const allotments = ipos.filter((i) => i.allotment === today);
  const listings = ipos.filter((i) => i.listing && i.listing > today && i.listing <= addDays(today, 3)).sort((a, b) => a.listing.localeCompare(b.listing));
  const unlocks = anchorUnlocks(anchorBooks, today);
  const crText = (v) => `₹${Number(v).toLocaleString("en-IN", { maximumFractionDigits: v >= 100 ? 0 : 1 })} Cr`;
  const unlockWhen = (u) => (u.date === today ? "today" : dayLabel(u.date));
  const unlockWhat = (u) => `50% of anchor shares (${u.days}-day lock-in) · ${crText(u.valueCr)} at issue price ₹${u.price}`;

  const asOf = updatedAt ? new Date(updatedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : null;
  const dateText = now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });

  const top = closing[0] || shown[0];
  const topScore = calculateCalmCapitalScore(top).score;
  const subject = closing.length
    ? `${label} IPO brief: ${top.company || top.name} closes today (score ${topScore}/100)${closing.length > 1 ? ` + ${closing.length - 1} more` : ""}`
    : `${label} IPO brief: ${open.length} IPO${open.length > 1 ? "s" : ""} open for bidding`;

  const list = (title, rows) => rows.length
    ? `<div style="margin:18px 0 6px;font-size:13px;font-weight:700;color:${INK}">${esc(title)}</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rows.join("")}</table>`
    : "";
  const line = (a, b) => `<tr><td style="padding:6px 0;border-top:1px solid ${LINE};font-size:13px;color:${INK}">${a}</td><td style="padding:6px 0;border-top:1px solid ${LINE};font-size:12px;color:${MUTED};text-align:right;white-space:nowrap">${b}</td></tr>`;
  const link = (i) => `<a href="${SITE}/ipo/${encodeURIComponent(i.id)}" style="color:${INK};text-decoration:none;font-weight:600">${esc(i.company || i.name)}</a> <span style="color:${MUTED};font-size:11px">${i.type === "SME" ? "SME" : ""}</span>`;

  const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#ffffff;border-radius:18px;overflow:hidden">
<tr><td style="background:linear-gradient(135deg,#10b981,#14b8a6);background-color:#10b981;padding:22px 24px;color:#fff">
<div style="font-size:12px;font-weight:700;letter-spacing:.08em;opacity:.9">CALM CAPITAL PREMIUM · ${label} IPO BRIEF</div>
<div style="font-size:22px;font-weight:800;margin-top:6px">${esc(dateText)}</div>
<div style="font-size:13px;margin-top:6px;opacity:.95">${open.length} IPO${open.length > 1 ? "s" : ""} open for bidding${closing.length ? ` · <b>${closing.length} closing today at 5 PM</b>` : ""}${asOf ? ` · subscription as of ${esc(asOf)} IST` : ""}</div>
</td></tr>
<tr><td style="padding:20px 20px 8px">
${cards.map((c) => c.html).join("\n")}
${open.length > shown.length ? `<div style="font-size:12px;color:${MUTED};margin-bottom:10px">+ ${open.length - shown.length} more open IPOs on <a href="${SITE}" style="color:${GREEN}">calmcapital.space</a></div>` : ""}
${list("Opening soon", soon.map((i) => line(link(i), `Opens ${esc(dayLabel(i.open))}${i.priceMax ? ` · ${esc(rupee(i.priceMax))}` : ""}`)))}
${list("Allotment today", allotments.map((i) => line(link(i), `<a href="${SITE}/allotment-status" style="color:${GREEN}">Check status</a>`)))}
${list("Listing soon", listings.map((i) => line(link(i), `Lists ${esc(dayLabel(i.listing))}`)))}
${unlocks.length ? `${list("Anchor lock-in ends", unlocks.map((u) => line(`<a href="${SITE}/ipo/${encodeURIComponent(u.id)}" style="color:${INK};text-decoration:none;font-weight:600">${esc(u.name)}</a><div style="font-size:11px;color:${MUTED};margin-top:2px">${esc(unlockWhat(u))}</div>`, esc(unlockWhen(u)))))}<div style="font-size:11px;color:${MUTED};margin-top:4px">These shares can be sold after the lock-in ends. That doesn't mean they will be.</div>` : ""}
</td></tr>
<tr><td style="padding:8px 24px 24px;font-size:11px;color:${MUTED};line-height:1.6">
Scores use subscription so far and can change until bidding closes at 5 PM. Market Demand is unofficial and every figure marked est. is an estimate. Similar past IPOs show real listing-day results, not a prediction. Educational only, not investment advice; Calm Capital is not registered with SEBI as an investment adviser or research analyst.<br><br>
You get this because you're a Calm Capital Premium member. <a href="${esc(unsubscribeUrl)}" style="color:${MUTED}">Stop the IPO briefs</a>
</td></tr></table></td></tr></table></body></html>`;

  const text = [
    `Calm Capital Premium · ${label} IPO brief · ${dateText}`,
    `${open.length} IPO(s) open for bidding${closing.length ? `, ${closing.length} closing today at 5 PM` : ""}.`,
    "",
    ...cards.map((c) => c.text + "\n"),
    soon.length ? `Opening soon:\n${soon.map((i) => `  ${i.company || i.name}: opens ${dayLabel(i.open)}`).join("\n")}\n` : "",
    allotments.length ? `Allotment today:\n${allotments.map((i) => `  ${i.company || i.name}`).join("\n")}\n` : "",
    listings.length ? `Listing soon:\n${listings.map((i) => `  ${i.company || i.name}: lists ${dayLabel(i.listing)}`).join("\n")}\n` : "",
    unlocks.length ? `Anchor lock-in ends:\n${unlocks.map((u) => `  ${u.name}, ${unlockWhen(u)}: ${unlockWhat(u)}`).join("\n")}\n(These shares can be sold after the lock-in ends. That doesn't mean they will be.)\n` : "",
    "Scores use subscription so far and can change until 5 PM. Educational, not investment advice.",
    `Stop the IPO briefs: ${unsubscribeUrl}`,
  ].join("\n");
  return { subject, html, text, counts: { open: open.length, closing: closing.length } };
}
