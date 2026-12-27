/**
 * Premium 3 PM IPO brief: one email on bidding days at 3 PM IST.
 *
 *   GET|POST /api/premium-digest                  run: sends the day's brief once
 *   GET      /api/premium-digest?action=preview   admins (Google sign-in): see today's email, nothing sent
 *   GET      /api/premium-digest?action=unsubscribe&e=<email>&t=<token>   stop the brief
 *   GET      /api/premium-digest?action=resubscribe&e=<email>&t=<token>   turn it back on
 *   GET      /api/premium-digest?action=mail-check[&to=owner]  sends one test email from the
 *            sending address to itself, or (to=owner) to the ADMIN_EMAILS owners. Never to any
 *            other address; at most once per 10 minutes per target.
 *   GET      /api/premium-digest?action=md-watch   checks every open / closed mainboard IPO
 *            shows Market Demand and every tracker responds; emails the ADMIN_EMAILS owners
 *            about problems (same problem at most once per 6 h). Called by the data bot.
 *            &sample=purchase|digest (owner only): a sample purchase email / the brief as it would go out now.
 *
 * Triggers: the data pipeline (GitHub Actions, every ~30 min) calls it on its
 * first run after 3:00 PM IST; a Vercel cron (3:30-4:29 PM IST) is the backup.
 * Safe to call by anyone: it only sends on weekdays between 3:00 and 4:29 PM IST,
 * at most once a day (KV set-once key),
 * and only when a mainboard IPO is open. Subscription figures (QIB, NII, retail)
 * come from the live feed (InvestorGain + IPOWiz, ~3 min old), not the 30-min data.
 * If CRON_SECRET is set, run calls must carry "Authorization: Bearer <it>".
 */
import crypto from "crypto";
import { kvGetJson, kvSetJson, kvSetOnce, kvDel } from "./_lib/kv.js";
import { sendMailBatch, sendMail, verifyMail } from "./_lib/mailer.js";
import { getIpos } from "./_lib/ipoData.js";
import { buildDigest, istYmd, SITE } from "./_lib/digestEmail.js";
import { listMembers, getAccess, accessActive, paywallEnabled } from "./_lib/subscription.js";
import { isAdmin, giftedEmails } from "./_lib/creators.js";
import { giftEmails } from "./_lib/gifts.js";
import { kvConfig } from "./_lib/rateLimit.js";
import { requireFirebaseUser } from "./_lib/verifyFirebaseToken.js";
import { buildPurchaseEmail } from "./_lib/purchaseEmail.js";
import { getLiveSub } from "./_lib/liveSub.js";

const OFF_KEY = "cc:digest:off";
const LOG_KEY = "cc:digest:log";

const secret = () => process.env.DIGEST_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET || "calmcapital-digest";
export const unsubToken = (email) => crypto.createHmac("sha256", secret()).update(String(email).toLowerCase()).digest("hex").slice(0, 32);
const unsubUrl = (email, action = "unsubscribe") => `${SITE}/api/premium-digest?action=${action}&e=${encodeURIComponent(email)}&t=${unsubToken(email)}`;

/** Weekday send slot: "3pm" (15:00-16:29 IST; the late part is for the backup cron), else null. */
export function briefSlot(now = new Date()) {
  const ist = new Date(now.getTime() + 5.5 * 3600e3);
  const day = ist.getUTCDay();
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  if (day < 1 || day > 5) return null;
  if (mins >= 15 * 60 && mins < 16 * 60 + 30) return "3pm";
  return null;
}
export const inSendWindow = (now = new Date()) => !!briefSlot(now);
export const SLOT_LABEL = { "3pm": "3 PM" };

/** IPO data with the newest live subscription figures merged in (QIB etc. ~3 min old).
 *  Returns the oldest "as of" time across open mainboard IPOs, so the email never
 *  claims data is fresher than it is. Falls back to the 30-min data on any error. */
export async function freshBriefData(now = new Date(), liveSub = getLiveSub) {
  const { ipos, updatedAt } = await getIpos({ fresh: true });
  let live = {};
  try {
    live = (await Promise.race([liveSub(now.getTime()), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 20000))]))?.ipos || {};
  } catch (e) { console.warn("[digest] live subscription unavailable:", e.message); }
  const base = Date.parse(updatedAt) || 0;
  const today = istYmd(now);
  let oldest = null;
  const merged = ipos.map((i) => {
    const f = live[i.id];
    const fresh = f && f.sub && Date.parse(f.asOf) > base ? f : null;
    const out = fresh ? { ...i, sub: { ...(i.sub || {}), ...fresh.sub }, subAsOf: fresh.asOf } : i;
    if (i.type === "Mainboard" && i.status === "Open" && i.close >= today) {
      const t = fresh ? Date.parse(fresh.asOf) : base;
      if (t && (oldest === null || t < oldest)) oldest = t;
    }
    return out;
  });
  return { ipos: merged, updatedAt: oldest ? new Date(oldest).toISOString() : updatedAt };
}

const REPO = process.env.GITHUB_REPOSITORY || "yasssshhhh13/Calm-Capital";
/** Problems that would make users see IPOs without Market Demand / Est. Profit. */
export async function marketDemandProblems(now = new Date(), fetchDebug = null) {
  const today = istYmd(now);
  const { ipos } = await getIpos({ fresh: true });
  let dbg = null;
  try {
    dbg = fetchDebug ? await fetchDebug() : await fetch(`https://raw.githubusercontent.com/${REPO}/main/data/market-demand-debug.json?t=${now.getTime()}`, { signal: AbortSignal.timeout(10000) }).then((r) => (r.ok ? r.json() : null));
  } catch { dbg = null; }
  const problems = [];
  for (const i of ipos) {
    if (i.type !== "Mainboard" || !["Open", "Closed"].includes(i.status) || (i.listing && i.listing <= today) || i.marketDemand) continue;
    const q = (dbg?.ipos?.[i.id]?.quotes || []).map((x) => `${x.source} ₹${x.gmp}`).join(", ");
    problems.push(`${i.company || i.name} (${i.status}) has no Market Demand / Est. Profit. Tracker quotes: ${q || "none"}`);
  }
  if (!dbg?.at) problems.push("Market Demand report (data/market-demand-debug.json) could not be read");
  else {
    const mins = (now.getTime() - Date.parse(dbg.at)) / 60000;
    if (mins > 120) problems.push(`Market Demand step last ran ${Math.round(mins)} min ago (data bot stuck?)`);
    // emptyRuns: consecutive empty runs (pipeline). Alert only from the 2nd in a row; older reports without it alert at once.
    for (const [k, v] of Object.entries(dbg.sources || {})) if (!(v.rows > 0) && !(Number(v.emptyRuns) === 1)) problems.push(`Tracker "${k}" returned no rows${v.error ? `: ${String(v.error).slice(0, 100)}` : " (blocked or page changed?)"}`);
  }
  return problems;
}
async function marketDemandWatch() {
  const problems = await marketDemandProblems();
  if (!problems.length) return { ok: true, problems: [] };
  const owners = String(process.env.ADMIN_EMAILS || "").split(",").map((e) => e.trim()).filter(Boolean);
  const sig = crypto.createHash("sha1").update(problems.slice().sort().join("|")).digest("hex").slice(0, 16);
  let emailed = false;
  if (owners.length && (await kvSetOnce(`cc:mdwatch:${sig}`, { at: new Date().toISOString() }, 6 * 3600))) {
    const list = problems.map((p) => `• ${p}`).join("\n");
    const r = await sendMail({
      to: owners.join(","),
      subject: `Calm Capital alert: Market Demand problem (${problems.length})`,
      text: `The data bot found problems that can make IPOs show without Market Demand / Est. Profit:\n\n${list}\n\nDetails: https://github.com/${REPO}/blob/main/data/market-demand-debug.json\nAsk Claude to fix the tracker that stopped working.`,
      html: `<p>The data bot found problems that can make IPOs show without <b>Market Demand / Est. Profit</b>:</p><ul>${problems.map((p) => `<li>${p.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c])}</li>`).join("")}</ul><p><a href="https://github.com/${REPO}/blob/main/data/market-demand-debug.json">Tracker details</a>. Ask Claude to fix the tracker that stopped working.</p>`,
    }).catch(() => ({}));
    emailed = !!r?.sent;
    if (!emailed) await kvDel(`cc:mdwatch:${sig}`).catch(() => {});
  }
  return { ok: false, problems, emailed };
}

export async function recipients() {
  const off = new Set(((await kvGetJson(OFF_KEY)) || []).map((e) => String(e).toLowerCase()));
  const out = new Set();
  for (const uid of await listMembers()) {
    const rec = await getAccess(uid);
    if (accessActive(rec) && rec.email) out.add(String(rec.email).toLowerCase());
  }
  for (const e of String(process.env.ADMIN_EMAILS || "").split(",")) if (e.trim()) out.add(e.trim().toLowerCase());
  for (const e of giftedEmails()) out.add(e); // free Premium from the owner (Vercel env)
  for (const e of await giftEmails()) out.add(e); // free Premium: trial links / owner dashboard
  return [...out].filter((e) => /@/.test(e) && !off.has(e));
}

function page(res, title, body) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.status(200).send(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#f1f5f9;margin:0;padding:40px 16px"><div style="max-width:460px;margin:auto;background:#fff;border-radius:16px;padding:28px;text-align:center"><h2 style="margin:0 0 10px;color:#0f172a">${title}</h2><p style="color:#475569;font-size:14px;line-height:1.6">${body}</p><p><a href="${SITE}" style="color:#059669;font-weight:600">Back to Calm Capital</a></p></div></body>`);
}

export default async function handler(req, res) {
  const action = req.query?.action || "run";

  if (action === "unsubscribe" || action === "resubscribe") {
    const email = String(req.query?.e || "").trim().toLowerCase();
    const t = String(req.query?.t || "");
    if (!email || t.length !== 32 || !crypto.timingSafeEqual(Buffer.from(t), Buffer.from(unsubToken(email)))) {
      return page(res, "Link not valid", "This link is incomplete or has expired.");
    }
    const off = ((await kvGetJson(OFF_KEY)) || []).filter((e) => e !== email);
    if (action === "unsubscribe") off.push(email);
    await kvSetJson(OFF_KEY, off);
    return action === "unsubscribe"
      ? page(res, "2 PM brief stopped", `You won't get the 2 PM IPO brief anymore. Your Premium access is not affected. <br><a href="${unsubUrl(email, "resubscribe")}" style="color:#059669">Turn it back on</a>`)
      : page(res, "2 PM brief is on", "You'll get the IPO brief at 2 PM on days when an IPO is open for bidding.");
  }

  if (action === "mail-check") {
    const self = process.env.SMTP_USER || process.env.MAIL_USER || process.env.EMAIL_USER;
    if (!self) return res.status(200).json({ ok: false, reason: "SMTP_USER not set; sending uses Resend" });
    const owner = req.query?.to === "owner";
    const to = owner ? String(process.env.ADMIN_EMAILS || "").split(",").map((e) => e.trim()).filter(Boolean).join(",") : self;
    if (!to) return res.status(200).json({ ok: false, reason: "No owner email set" });
    const sample = owner && ["purchase", "digest"].includes(req.query?.sample) ? req.query.sample : "";
    if (!(await kvSetOnce(`cc:mail-check:${owner ? "owner" : "self"}${sample ? ":" + sample : ""}`, { at: new Date().toISOString() }, 600))) return res.status(429).json({ ok: false, reason: "Tried in the last 10 minutes" });
    try {
      if (sample === "purchase") {
        const now = new Date();
        const m = buildPurchaseEmail({ name: "Yash", email: to.split(",")[0], planId: "yearly", amount: 399900, currency: "INR", paymentId: "pay_SAMPLE0001", orderId: "order_SAMPLE0001", method: "upi", paidAt: now.toISOString(), until: new Date(now.getTime() + 365 * 86400e3).toISOString(), telegramUrl: process.env.TELEGRAM_INVITE_URL || null, whatsappUrl: process.env.WHATSAPP_INVITE_URL || null });
        const r = await sendMail({ to, subject: "[SAMPLE] " + m.subject, html: m.html, text: m.text });
        return res.status(200).json({ ok: !!r.sent, provider: r.provider, sample });
      }
      if (sample === "digest") {
        const { ipos, updatedAt } = await freshBriefData();
        const d = buildDigest({ ipos, updatedAt, slot: briefSlot() || "3pm", unsubscribeUrl: `${SITE}/premium` });
        if (!d) return res.status(200).json({ ok: false, reason: "No mainboard IPO open right now, so there is no brief to show" });
        const r = await sendMail({ to, subject: "[SAMPLE] " + d.subject, html: d.html, text: d.text });
        return res.status(200).json({ ok: !!r.sent, provider: r.provider, sample, open: d.counts.open });
      }
      const r = await sendMail({ to, subject: "Calm Capital: Gmail sending works", text: "This test confirms calmcapital.space can send email from this Gmail account (purchase emails and the IPO briefs).", html: "<p>This test confirms <b>calmcapital.space</b> can send email from this Gmail account (purchase emails and the IPO briefs).</p>" });
      return res.status(200).json({ ok: !!r.sent, provider: r.provider, to: owner ? "owner" : "self" });
    } catch (e) {
      return res.status(200).json({ ok: false, reason: String(e.message || e).slice(0, 200) });
    }
  }

  // Daily audit: service health, no personal data (no emails, no member counts).
  if (action === "md-watch") {
    const out = await marketDemandWatch();
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json(out);
  }

  if (action === "health") {
    const out = { at: new Date().toISOString(), kv: { configured: !!kvConfig(), ok: false }, mail: null, paywall: paywallEnabled(), digest: [] };
    try {
      await kvGetJson("cc:health:probe");
      out.kv.ok = out.kv.configured;
      const log = (await kvGetJson(LOG_KEY)) || [];
      out.digest = log.slice(-10).map((r) => ({ day: r.day, slot: r.slot || null, ok: r.sent > 0 && !r.failed, open: r.open }));
    } catch (e) {
      out.kv.error = String(e.message || e).slice(0, 80);
    }
    out.mail = await verifyMail();
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json(out);
  }

  if (action === "preview") {
    let user;
    try { user = await requireFirebaseUser(req); } catch { return res.status(401).json({ error: "Sign in." }); }
    if (!isAdmin(user.email)) return res.status(403).json({ error: "Admins only." });
    const { ipos, updatedAt } = await freshBriefData();
    const d = buildDigest({ ipos, updatedAt, slot: briefSlot() || "3pm", unsubscribeUrl: unsubUrl(user.email) });
    if (!d) return page(res, "Nothing to send today", "No IPO is open for bidding, so no IPO brief goes out today.");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.status(200).send(d.html);
  }

  // ── run ──
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (process.env.CRON_SECRET && req.headers?.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const now = new Date();
  const slot = briefSlot(now);
  if (!slot) return res.status(200).json({ sent: 0, skipped: "outside 3:00-4:29 PM IST on weekdays" });
  const today = istYmd(now);
  const onceKey = `cc:digest:sent:${today}:${slot}`;
  if (!(await kvSetOnce(onceKey, { at: now.toISOString() }, 3 * 86400))) return res.status(200).json({ sent: 0, slot, skipped: `${SLOT_LABEL[slot]} brief already sent today` });

  try {
    const { ipos, updatedAt } = await freshBriefData(now);
    const to = await recipients();
    const sample = buildDigest({ ipos, now, updatedAt, slot });
    if (!sample) return res.status(200).json({ sent: 0, skipped: "no IPO open for bidding today" });
    if (!to.length) { await kvDel(onceKey); return res.status(200).json({ sent: 0, skipped: "no members yet" }); }
    const messages = to.map((email) => {
      const url = unsubUrl(email);
      const d = buildDigest({ ipos, now, updatedAt, slot, unsubscribeUrl: url });
      return { to: email, subject: d.subject, html: d.html, text: d.text, headers: { "List-Unsubscribe": `<${url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } };
    });
    const out = await sendMailBatch(messages);
    if (!out.provider) { await kvDel(onceKey); return res.status(200).json({ sent: 0, skipped: "mail not configured" }); }
    const log = ((await kvGetJson(LOG_KEY)) || []).slice(-59);
    await kvSetJson(LOG_KEY, [...log, { day: today, slot, at: now.toISOString(), to: to.length, sent: out.sent, failed: out.failed, open: sample.counts.open }]);
    return res.status(200).json({ sent: out.sent, failed: out.failed, slot, recipients: to.length, open: sample.counts.open, dataAsOf: updatedAt });
  } catch (e) {
    await kvDel(onceKey).catch(() => {});
    console.error("[digest]", e);
    return res.status(500).json({ error: "Digest failed" });
  }
}
