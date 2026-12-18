/**
 * Shared outgoing mail: SMTP (SMTP_USER/SMTP_PASS[/SMTP_HOST/SMTP_PORT]) first,
 * then Resend (RESEND_API_KEY). Same env vars as api/send-welcome-email.js.
 * Returns {sent, provider} — never throws for "not configured".
 */
import nodemailer from "nodemailer";

const REPLY_TO = "yash@calmcapital.space";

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

export async function sendMail({ to, subject, html, text }) {
  const user = process.env.SMTP_USER || process.env.MAIL_USER || process.env.EMAIL_USER;
  const pass = process.env.SMTP_PASS || process.env.MAIL_PASS || process.env.EMAIL_PASS || process.env.SMTP_PASSWORD;
  if (user && pass) {
    const t = nodemailer.createTransport({ ...smtpSettings(user), auth: { user, pass } });
    const info = await t.sendMail({ from: `"${process.env.SENDER_NAME || "Calm Capital"}" <${user}>`, to, replyTo: user, subject, html, text });
    return { sent: true, provider: "smtp", id: info.messageId };
  }
  const key = process.env.RESEND_API_KEY;
  if (key) {
    const payload = { from: process.env.EMAIL_FROM || `Calm Capital <${REPLY_TO}>`, to: [to], reply_to: REPLY_TO, subject, html, text };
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
