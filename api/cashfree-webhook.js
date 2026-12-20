import { cashfreeWebhookOk, cashfreePaid, payProvider, PLANS } from "./_lib/subscription.js";
import { fulfilPayment } from "./_lib/fulfil.js";

/**
 * Cashfree webhook (set automatically per order via notify_url, and in
 * Dashboard → Developers → Webhooks: https://calmcapital.space/api/cashfree-webhook).
 * Grants access even if the buyer closed the tab before checkout returned.
 * The signature covers the RAW body: base64(HMAC_SHA256(timestamp + body, secret key)).
 * The order is then re-read from Cashfree, so only a PAID order grants access.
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
  try { raw = await readRaw(req); } catch { return res.status(400).json({ error: "Bad body" }); }
  if (!cashfreeWebhookOk(raw, req.headers["x-webhook-timestamp"], req.headers["x-webhook-signature"])) {
    return res.status(401).json({ error: "Bad signature" });
  }
  let event;
  try { event = JSON.parse(raw); } catch { return res.status(400).json({ error: "Bad JSON" }); }

  try {
    const orderId = event?.data?.order?.order_id;
    if (event?.type === "PAYMENT_SUCCESS_WEBHOOK" && orderId && payProvider() === "cashfree") {
      const { order, payment } = await cashfreePaid(String(orderId));
      const tags = order?.order_tags || {};
      if (payment && tags.uid && PLANS[tags.plan]) {
        await fulfilPayment({
          uid: tags.uid, email: tags.email, planId: tags.plan, paymentId: payment.id, orderId: String(orderId),
          amount: payment.amount, currency: payment.currency, method: payment.method,
          creator: tags.creator && tags.creator !== "-" ? tags.creator : null,
        });
      }
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("[Cashfree webhook]", err?.message || err);
    return res.status(500).json({ error: "Retry later" }); // Cashfree retries
  }
}
