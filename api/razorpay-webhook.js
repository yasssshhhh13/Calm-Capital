import { webhookSignatureOk, grantAccess, PLANS } from "./_lib/subscription.js";
import { recordSale, normCode } from "./_lib/creators.js";
import { sendPurchaseEmail } from "./_lib/purchaseEmail.js";

/**
 * Razorpay webhook (Dashboard → Webhooks → URL https://calmcapital.space/api/razorpay-webhook,
 * secret = RAZORPAY_WEBHOOK_SECRET, event "order.paid").
 * Grants access even if the buyer closed the tab before the checkout callback ran.
 * The signature covers the RAW body, so the body is read from the stream here.
 */
export const config = { api: { bodyParser: false } };

async function readRaw(req) {
  if (typeof req.body === "string") return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString("utf8");
  const chunks = [];
  for await (const c of req) chunks.push(typeof c === "string" ? Buffer.from(c) : c);
  return Buffer.concat(chunks).toString("utf8");
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  let raw;
  try {
    raw = await readRaw(req);
  } catch {
    return res.status(400).json({ error: "Bad body" });
  }
  if (!webhookSignatureOk(raw, req.headers["x-razorpay-signature"])) {
    return res.status(401).json({ error: "Bad signature" });
  }
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return res.status(400).json({ error: "Bad JSON" });
  }

  try {
    if (event?.event === "order.paid") {
      const order = event.payload?.order?.entity;
      const payment = event.payload?.payment?.entity;
      const notes = order?.notes || {};
      if (notes.uid && PLANS[notes.plan] && payment?.id) {
        const rec = await grantAccess({
          uid: notes.uid, email: notes.email, planId: notes.plan, paymentId: payment.id, orderId: order.id,
          amount: payment.amount, currency: payment.currency,
        });
        await sendPurchaseEmail({
          email: notes.email, planId: notes.plan, amount: payment.amount, currency: payment.currency,
          paymentId: payment.id, orderId: order.id, method: payment.method, until: rec.until,
        });
        if (notes.creator) {
          await recordSale(normCode(notes.creator), { paymentId: payment.id, plan: notes.plan, amount: payment.amount, currency: payment.currency, buyerEmail: notes.email, uid: notes.uid });
        }
      }
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("[Razorpay webhook]", err?.message || err);
    return res.status(500).json({ error: "Retry later" }); // Razorpay retries
  }
}
