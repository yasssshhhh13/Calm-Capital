import { requireFirebaseUser, AuthError } from "./_lib/verifyFirebaseToken.js";
import { rateLimit, clientIp } from "./_lib/rateLimit.js";
import {
  PLANS, paywallEnabled, currency, planPrices, codeMatches, publicPlans,
  rzp, checkoutSignatureOk, getAccess, grantAccess, publicStatus,
} from "./_lib/subscription.js";

/**
 * Calm Capital Premium API
 *   GET  ?action=config               public: is the paywall on, key id, currency, plans
 *   POST {action:"quote", plan, code} public: does this code apply, and the price
 *   GET  ?action=status               signed in: my access
 *   POST {action:"order", plan, code} signed in: create a Razorpay order
 *   POST {action:"verify", razorpay_order_id, razorpay_payment_id, razorpay_signature}
 *                                     signed in: verify payment, grant access
 * Prices and codes are decided here only; the client never sends an amount.
 */
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const body = req.method === "POST" ? req.body || {} : {};
  const action = req.query?.action || body.action || "config";

  try {
    if (action === "config") {
      return res.status(200).json({
        enabled: paywallEnabled(),
        keyId: paywallEnabled() ? process.env.RAZORPAY_KEY_ID : null,
        currency: currency(),
        plans: publicPlans(),
      });
    }

    if (action === "quote") {
      const gate = await rateLimit(`subq:${clientIp(req)}`, { limit: 30, windowSec: 600 });
      if (!gate.ok) return res.status(429).json({ error: "Too many attempts. Please wait a few minutes." });
      const prices = planPrices(body.plan);
      if (!prices) return res.status(400).json({ error: "Unknown plan." });
      const ok = codeMatches(body.plan, body.code);
      return res.status(200).json({ plan: body.plan, codeValid: ok, amount: ok ? prices.withCode : prices.full, currency: currency() });
    }

    // Everything below needs a signed-in Google account.
    let user;
    try {
      user = await requireFirebaseUser(req);
    } catch (err) {
      const status = err instanceof AuthError ? err.status : 401;
      return res.status(status).json({ error: err.message || "Sign in with Google to continue." });
    }

    if (action === "status") {
      const rec = await getAccess(user.uid);
      return res.status(200).json({ enabled: paywallEnabled(), ...publicStatus(rec) });
    }

    if (!paywallEnabled()) return res.status(503).json({ error: "Payments are not set up yet." });
    if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });

    const gate = await rateLimit(`subo:${user.uid}`, { limit: 20, windowSec: 600 });
    if (!gate.ok) return res.status(429).json({ error: "Too many attempts. Please wait a few minutes." });

    if (action === "order") {
      const plan = PLANS[body.plan];
      const prices = planPrices(body.plan);
      if (!plan || !prices) return res.status(400).json({ error: "Unknown plan." });
      const withCode = codeMatches(body.plan, body.code);
      const amount = withCode ? prices.withCode : prices.full;
      const order = await rzp("POST", "/orders", {
        amount,
        currency: currency(),
        receipt: `cc_${plan.id[0]}_${Date.now().toString(36)}_${user.uid.slice(0, 8)}`.slice(0, 40),
        notes: { uid: user.uid, email: user.email, plan: plan.id, code_applied: withCode ? "yes" : "no" },
      });
      return res.status(200).json({
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        keyId: process.env.RAZORPAY_KEY_ID,
        plan: plan.id,
        email: user.email,
        name: user.name || "",
      });
    }

    if (action === "verify") {
      const orderId = String(body.razorpay_order_id || "");
      const paymentId = String(body.razorpay_payment_id || "");
      if (!checkoutSignatureOk(orderId, paymentId, String(body.razorpay_signature || ""))) {
        return res.status(400).json({ error: "Payment could not be verified." });
      }
      // The order (created by us) says who paid and for which plan.
      const order = await rzp("GET", `/orders/${encodeURIComponent(orderId)}`);
      if (order?.notes?.uid !== user.uid) return res.status(403).json({ error: "This payment belongs to another account." });
      const payment = await rzp("GET", `/payments/${encodeURIComponent(paymentId)}`);
      if (payment?.order_id !== orderId || payment?.status !== "captured") {
        return res.status(402).json({ error: "Payment is not complete yet. If money was deducted, access is added automatically within a few minutes." });
      }
      const rec = await grantAccess({
        uid: user.uid, email: user.email, planId: order.notes.plan, paymentId, orderId,
        amount: payment.amount, currency: payment.currency,
      });
      return res.status(200).json({ enabled: true, ...publicStatus(rec) });
    }

    return res.status(400).json({ error: "Unknown action." });
  } catch (err) {
    console.error("[API Subscription]", err?.message || err);
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }
}
