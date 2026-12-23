/**
 * Premium purchase email: welcome + members-only invite + invoice, sent once
 * per Razorpay payment (both the checkout "verify" call and the webhook call
 * sendPurchaseEmail; a KV set-once key makes the second call a no-op).
 */
import { kvSetOnce, kvDel } from "./kv.js";
import { sendMail } from "./mailer.js";
import { PLANS } from "./subscription.js";

const SITE = "https://calmcapital.space";
const SUPPORT = "calmcapital.in@gmail.com";

const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function formatMoney(minor, cur) {
  const v = Number(minor || 0) / 100;
  if (String(cur).toUpperCase() === "INR") return `₹${v.toLocaleString("en-IN", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
  return `$${v.toFixed(2)}`;
}

const fmtDate = (iso) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export function invoiceNumber(paymentId, atIso) {
  const d = new Date(atIso);
  const ym = d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7).replace("-", "");
  return `CC-${ym}-${String(paymentId).replace(/^pay_/, "").slice(-8).toUpperCase()}`;
}

const METHOD = { upi: "UPI", card: "Card", netbanking: "Net banking", wallet: "Wallet", emi: "EMI", paylater: "Pay later", credit_card: "Credit card", debit_card: "Debit card", net_banking: "Net banking", cardless_emi: "EMI", pay_later: "Pay later" };

export function buildPurchaseEmail({ name, email, planId, amount, currency, paymentId, orderId, method, paidAt, until, telegramUrl, whatsappUrl }) {
  // WhatsApp Community (preferred) or Telegram: members-only, request to join, approved by us.
  const inviteUrl = whatsappUrl || telegramUrl || "";
  const isWa = !!whatsappUrl;
  const plan = PLANS[planId] || { label: planId, days: 30 };
  const inv = invoiceNumber(paymentId, paidAt);
  const start = new Date(Date.parse(until) - plan.days * 86400e3).toISOString();
  const amt = formatMoney(amount, currency);
  const who = (name || "").trim().split(/\s+/)[0] || "there";
  const item = `Calm Capital Premium: ${plan.label} plan (${plan.days} days)`;
  const gateway = String(paymentId || "").startsWith("cf_") ? "Cashfree" : "Razorpay";
  const methodLabel = METHOD[method] || (method ? String(method).replace(/_/g, " ") : gateway);

  const subject = `You're in. Calm Capital Premium is active (invoice ${inv})`;

  const row = (k, v, strong = false) => `<tr><td style="padding:7px 0;color:#64748b;font-size:13px">${esc(k)}</td><td style="padding:7px 0;text-align:right;font-size:13px;color:#0f172a;${strong ? "font-weight:700" : ""}">${esc(v)}</td></tr>`;

  const telegramBlock = inviteUrl ? `
      <tr><td style="padding:24px 32px 0">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f0fdf9;border:1px solid #a7f3d0;border-radius:14px">
          <tr><td style="padding:20px">
            <p style="margin:0;font-size:15px;font-weight:700;color:#065f46">Step 1: Join the members-only ${isWa ? "WhatsApp group" : "channel"}</p>
            <p style="margin:6px 0 16px;font-size:13px;line-height:1.55;color:#047857">Member-only updates and announcements from Calm Capital. Tap the button and request to join. We approve every paid member, usually within a few hours.${isWa ? " Other members can't see your phone number." : ""}</p>
            <a href="${esc(inviteUrl)}" style="display:inline-block;background:${isWa ? "#25D366" : "#10b981"};${isWa ? "" : "background-image:linear-gradient(90deg,#10b981,#14b8a6);"}color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px">${isWa ? "Join the WhatsApp group" : "Join the Premium channel"}</a>
            <p style="margin:12px 0 0;font-size:11px;color:#059669">This link is for paid members only. Please don't share it.</p>
          </td></tr>
        </table>
      </td></tr>` : "";

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f1f5f9;padding:24px 12px"><tr><td align="center">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e2e8f0">
    <tr><td style="background:#064e3b;background-image:linear-gradient(135deg,#064e3b,#0f766e);padding:32px">
      <p style="margin:0;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#6ee7b7;font-weight:700">Calm Capital Premium</p>
      <h1 style="margin:10px 0 0;font-size:26px;line-height:1.25;color:#ffffff">Welcome aboard, ${esc(who)}.</h1>
      <p style="margin:10px 0 0;font-size:14px;line-height:1.6;color:#d1fae5">Your payment of <b style="color:#ffffff">${esc(amt)}</b> went through and Premium is now active on <b style="color:#ffffff">${esc(email)}</b> until <b style="color:#ffffff">${esc(fmtDate(until))}</b>.</p>
    </td></tr>
    ${telegramBlock}
    <tr><td style="padding:24px 32px 0">
      <p style="margin:0;font-size:15px;font-weight:700;color:#0f172a">${inviteUrl ? "Step 2: " : ""}Open your scores</p>
      <p style="margin:6px 0 14px;font-size:13px;line-height:1.55;color:#475569">Sign in with this Google account and everything is unlocked:</p>
      <table role="presentation" cellspacing="0" cellpadding="0" style="font-size:13px;color:#334155;line-height:1.5">
        <tr><td style="padding:3px 10px 3px 0;color:#10b981;font-weight:700">✓</td><td>CalmCapital Score on every IPO, with why it passes or fails each test</td></tr>
        <tr><td style="padding:3px 10px 3px 0;color:#10b981;font-weight:700">✓</td><td>Listing Strength % from years of listing data</td></tr>
        <tr><td style="padding:3px 10px 3px 0;color:#10b981;font-weight:700">✓</td><td>Score comparison of any two IPOs</td></tr>
        <tr><td style="padding:3px 10px 3px 0;color:#10b981;font-weight:700">✓</td><td>Live updates while bidding is open</td></tr>
      </table>
      <a href="${SITE}/calmcapital-score" style="display:inline-block;margin-top:16px;background:#0f172a;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px">Open CalmCapital Score</a>
    </td></tr>
    <tr><td style="padding:28px 32px 0">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:14px">
        <tr><td style="padding:18px 20px 6px">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
            <td style="font-size:16px;font-weight:700;color:#0f172a">Invoice</td>
            <td style="text-align:right;font-size:12px;color:#64748b">${esc(inv)}</td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:0 20px">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
            ${row("Date", fmtDate(paidAt))}
            ${row("Billed to", email)}
            ${row("Sold by", "Calm Capital · calmcapital.space")}
          </table>
        </td></tr>
        <tr><td style="padding:8px 20px"><div style="border-top:1px solid #e2e8f0"></div></td></tr>
        <tr><td style="padding:0 20px">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
            ${row(item, amt)}
            ${row("Access period", `${fmtDate(start)} to ${fmtDate(until)}`)}
            ${row("GST", "Not charged (seller not GST-registered)")}
          </table>
        </td></tr>
        <tr><td style="padding:8px 20px"><div style="border-top:1px solid #e2e8f0"></div></td></tr>
        <tr><td style="padding:0 20px 8px">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
            ${row("Total paid", amt, true)}
            ${row("Paid via", `${methodLabel} (${gateway})`)}
            ${row("Payment ID", paymentId)}
            ${orderId ? row("Order ID", orderId) : ""}
          </table>
        </td></tr>
        <tr><td style="padding:4px 20px 16px;font-size:11px;color:#94a3b8;line-height:1.5">One-time payment. It does not renew automatically.</td></tr>
      </table>
    </td></tr>
    <tr><td style="padding:24px 32px 30px;font-size:12px;line-height:1.6;color:#64748b">
      Questions or a payment problem? Just reply to this email or write to <a href="mailto:${SUPPORT}" style="color:#0f766e">${SUPPORT}</a>.
      See our <a href="${SITE}/refund-policy" style="color:#0f766e">refund policy</a>.<br><br>
      <span style="color:#94a3b8">CalmCapital Score, Listing Strength % and score comparison are educational tools, not investment advice and not a guarantee of listing performance.</span>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;

  const text = [
    `Welcome aboard, ${who}.`,
    ``,
    `Your payment of ${amt} went through. Calm Capital Premium is active on ${email} until ${fmtDate(until)}.`,
    ...(inviteUrl ? [``, `Join the members-only ${isWa ? "WhatsApp group" : "channel"} (request to join, we approve paid members within a few hours):`, inviteUrl, `This link is for paid members only. Please don't share it.`] : []),
    ``,
    `Open your scores: ${SITE}/calmcapital-score`,
    ``,
    `INVOICE ${inv}`,
    `Date: ${fmtDate(paidAt)}`,
    `Billed to: ${email}`,
    `Sold by: Calm Capital · calmcapital.space`,
    `${item}: ${amt}`,
    `Access period: ${fmtDate(start)} to ${fmtDate(until)}`,
    `GST: Not charged (seller not GST-registered)`,
    `Total paid: ${amt} via ${methodLabel} (${gateway})`,
    `Payment ID: ${paymentId}${orderId ? `\nOrder ID: ${orderId}` : ""}`,
    `One-time payment. It does not renew automatically.`,
    ``,
    `Questions? Reply to this email or write to ${SUPPORT}. Refund policy: ${SITE}/refund-policy`,
    `Educational tools, not investment advice.`,
  ].join("\n");

  return { subject, html, text, invoice: inv };
}

/** Send the purchase email once per payment. Never throws (payment flow must not fail on mail). */
export async function sendPurchaseEmail({ email, name, planId, amount, currency, paymentId, orderId, method, until }) {
  if (!email || !paymentId) return { sent: false, reason: "missing" };
  const key = `cc:mail:purchase:${paymentId}`;
  try {
    if (!(await kvSetOnce(key, { at: new Date().toISOString() }))) return { sent: false, reason: "already" };
    const paidAt = new Date().toISOString();
    const msg = buildPurchaseEmail({ name, email, planId, amount, currency, paymentId, orderId, method, paidAt, until, telegramUrl: process.env.TELEGRAM_INVITE_URL || "", whatsappUrl: process.env.WHATSAPP_INVITE_URL || "" });
    const r = await sendMail({ to: email, subject: msg.subject, html: msg.html, text: msg.text });
    if (!r.sent) {
      await kvDel(key).catch(() => {});
      console.warn("[Purchase email] mail not configured; not sent for", paymentId);
      return { sent: false, reason: "not-configured" };
    }
    return { sent: true, invoice: msg.invoice };
  } catch (err) {
    await kvDel(key).catch(() => {});
    console.error("[Purchase email]", err?.message || err);
    return { sent: false, reason: "error" };
  }
}
