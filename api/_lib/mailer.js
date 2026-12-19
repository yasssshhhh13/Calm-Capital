/**
 * Shared outgoing mail: SMTP (SMTP_USER/SMTP_PASS[/SMTP_HOST/SMTP_PORT]) first —
 * Calm Capital sends from Gmail: SMTP_USER=calmcapital.in@gmail.com + a Gmail app password —
 * then Resend (RESEND_API_KEY). Same env vars as api/send-welcome-email.js.
 * Returns {sent, provider} — never throws for "not configured".
 */
import nodemailer from "nodemailer";

// Replies and support go to Gmail; sending stays on the verified calmcapital.space domain (Resend).
const REPLY_TO = "calmcapital.in@gmail.com";
const FROM_DEFAULT = "Calm Capital <yash@calmcapital.space>";

function smtpSettings(user) {
  let host = process.env.SMTP_HOST || process.env.MAIL_HOST;
  let port = parseInt(process.env.SMTP_PORT || "465", 10);
  if (!host) {
    const d = (user.split("@")[1] || "").toLowerCase();
    port = 465;
    if (d.includes("gmail") || d.includes("google")) host = "smtp.gmail.com";
    else if (d.includes("zoho")) host = d.endsWith(".in") ? "smtppro.zoho.in" : "smtp.zoho.com";
    else if (d.includes("titan")) host = "smtp.titan.email";
    else host = "smtp.hostinger.com";
  }
  return { host, port, secure: port === 465 };
}

let _smtp = null, _smtpUser = null;

export async function sendMail({ to, subject, html, text }) {
  const user = process.env.SMTP_USER || process.env.MAIL_USER || process.env.EMAIL_USER;
  const pass = process.env.SMTP_PASS || process.env.MAIL_PASS || process.env.EMAIL_PASS || process.env.SMTP_PASSWORD;
  if (user && pass) {
    // One connection per warm function, reused for every email (the 2 PM brief sends many).
    if (!_smtp || _smtpUser !== user) { _smtp = nodemailer.createTransport({ ...smtpSettings(user), auth: { user, pass } }); _smtpUser = user; }
    const t = _smtp;
    const info = await t.sendMail({ from: `"${process.env.SENDER_NAME || "Calm Capital"}" <${user}>`, to, replyTo: user, subject, html, text });
    return { sent: true, provider: "smtp", id: info.messageId };
  }
  const key = process.env.RESEND_API_KEY;
  if (key) {
    const payload = { from: process.env.EMAIL_FROM || FROM_DEFAULT, to: [to], reply_to: REPLY_TO, subject, html, text };
    const post = () => fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    let r = await post();
    let d = await r.json().catch(() => ({}));
    if (!r.ok && (String(d?.message || "").includes("domain") || d?.name === "validation_error")) {
      payload.from = "Calm Capital <onboarding@resend.dev>";
      r = await post();
      d = await r.json().catch(() => ({}));
    }
    if (!r.ok) throw new Error("Resend: " + (d?.message || r.status));
    return { sent: true, provider: "resend", id: d.id };
  }
  return { sent: false, provider: null };
}

/** Health check: can we log in to the mail provider? Never sends anything. */
export async function verifyMail() {
  const user = process.env.SMTP_USER || process.env.MAIL_USER || process.env.EMAIL_USER;
  const pass = process.env.SMTP_PASS || process.env.MAIL_PASS || process.env.EMAIL_PASS || process.env.SMTP_PASSWORD;
  if (user && pass) {
    try {
      if (!_smtp || _smtpUser !== user) { _smtp = nodemailer.createTransport({ ...smtpSettings(user), auth: { user, pass } }); _smtpUser = user; }
      await _smtp.verify();
      return { provider: "smtp", ok: true };
    } catch (e) {
      return { provider: "smtp", ok: false, error: String(e.code || e.message || e).slice(0, 80) };
    }
  }
  if (process.env.RESEND_API_KEY) return { provider: "resend", ok: true };
  return { provider: null, ok: false };
}

/**
 * Many emails at once: Resend's batch API (100 per call) when Resend is the
 * provider, otherwise one by one. messages: [{to, subject, html, text, headers}].
 * Returns {sent, failed, provider}.
 */
export async function sendMailBatch(messages) {
  const list = (messages || []).filter((m) => m && m.to);
  const usesSmtp = !!((process.env.SMTP_USER || process.env.MAIL_USER || process.env.EMAIL_USER) && (process.env.SMTP_PASS || process.env.MAIL_PASS || process.env.EMAIL_PASS || process.env.SMTP_PASSWORD));
  const key = process.env.RESEND_API_KEY;
  if (!list.length) return { sent: 0, failed: 0, provider: null };
  if (!usesSmtp && key) {
    let sent = 0, failed = 0;
    let from = process.env.EMAIL_FROM || FROM_DEFAULT;
    for (let i = 0; i < list.length; i += 100) {
      const chunk = list.slice(i, i + 100);
      const body = () => JSON.stringify(chunk.map((m) => ({ from, to: [m.to], reply_to: REPLY_TO, subject: m.subject, html: m.html, text: m.text, headers: m.headers })));
      const post = () => fetch("https://api.resend.com/emails/batch", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: body() });
      let r = await post();
      let d = await r.json().catch(() => ({}));
      if (!r.ok && (String(d?.message || "").includes("domain") || d?.name === "validation_error")) {
        from = "Calm Capital <onboarding@resend.dev>";
        r = await post();
        d = await r.json().catch(() => ({}));
      }
      if (r.ok) sent += chunk.length; else { failed += chunk.length; console.error("[mail batch]", d?.message || r.status); }
    }
    return { sent, failed, provider: "resend" };
  }
  let sent = 0, failed = 0, provider = null;
  for (const m of list) {
    try { const r = await sendMail(m); if (r.sent) { sent++; provider = r.provider; } else return { sent: 0, failed: 0, provider: null }; }
    catch (e) { failed++; console.error("[mail]", e.message); }
  }
  return { sent, failed, provider };
}
