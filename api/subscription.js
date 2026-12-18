import { requireFirebaseUser, AuthError } from "./_lib/verifyFirebaseToken.js";
import { sendPurchaseEmail } from "./_lib/purchaseEmail.js";
import { rateLimit, clientIp } from "./_lib/rateLimit.js";
import {
  PLANS, paywallEnabled, currency, planPrices, codeMatches, publicPlans,
  rzp, checkoutSignatureOk, getAccess, grantAccess, publicStatus,
} from "./_lib/subscription.js";
import {
  activeCreator, recordSale, recordUse, creatorView, isAdmin, listCodes, creatorReport, codesForEmail,
  createCreator, updateCreator, recordPayout, normCode,
} from "./_lib/creators.js";

/** A general env code or an active creator code. Returns { ok, creator }. */
async function resolveCode(planId, code) {
  if (!String(code || "").trim()) return { ok: false, creator: null };
  if (codeMatches(planId, code)) return { ok: true, creator: null };
  const cr = await activeCreator(code);
  return cr ? { ok: true, creator: cr } : { ok: false, creator: null };
}

/**
 * Calm Capital Premium API
 *   GET  ?action=config               public: is the paywall on, key id, currency, plans
 *   POST {action:"quote", plan, code} public: does this code apply, and the price
 *   GET  ?action=status               signed in: my access
 *   POST {action:"order", plan, code} signed in: create a Razorpay order
 *   POST {action:"verify", razorpay_order_id, razorpay_payment_id, razorpay_signature}
 *                                     signed in: verify payment, grant access
 *   GET  ?action=creator              signed in: my creator dashboard (codes, sales, commission)
 *   GET  ?action=admin                admin: every creator with totals
 *   POST {action:"admin-create"|"admin-update"|"admin-payout", ...}  admin: manage creators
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
      const { ok, creator } = await resolveCode(body.plan, body.code);
      return res.status(200).json({ plan: body.plan, codeValid: ok, creator: creator ? creator.name : null, amount: ok ? prices.withCode : prices.full, currency: currency() });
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
      // Site owners (ADMIN_EMAILS) always see Premium content.
      if (isAdmin(user.email)) {
        const until = new Date(Date.now() + 86400000).toISOString();
        return res.status(200).json({ enabled: paywallEnabled(), ...publicStatus({ plan: "admin", until }) });
      }
      const rec = await getAccess(user.uid);
      return res.status(200).json({ enabled: paywallEnabled(), ...publicStatus(rec) });
    }

    // ── Creator dashboard (any signed-in Google account that owns a code) ──
    if (action === "creator") {
      const mine = await codesForEmail(user.email);
      // Creators get counts only (no money figures). The owner uses action=admin.
      const reports = (await Promise.all(mine.map((c) => creatorReport(c.code)))).filter(Boolean).map(creatorView);
      return res.status(200).json({ isCreator: reports.length > 0, isAdmin: isAdmin(user.email), reports });
    }

    // ── Admin: manage creators ──
    if (action === "admin" || String(action).startsWith("admin-")) {
      if (!isAdmin(user.email)) return res.status(403).json({ error: "Admins only." });
      if (action === "admin") {
        const codes = await listCodes();
        const reports = (await Promise.all(codes.map((c) => creatorReport(c)))).filter(Boolean);
        return res.status(200).json({ reports });
      }
      if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
      try {
        if (action === "admin-create") {
          const envCodes = [process.env.SUB_CODE_MONTHLY, process.env.SUB_CODE_YEARLY].join(",").split(",").filter(Boolean);
          const rec = await createCreator({ code: body.code, name: body.name, email: body.email, commissionPct: body.commissionPct, envCodes });
          return res.status(200).json({ creator: rec });
        }
        if (action === "admin-update") return res.status(200).json({ creator: await updateCreator(body.code, body) });
        if (action === "admin-payout") return res.status(200).json({ payout: await recordPayout(body.code, body) });
      } catch (e) {
        return res.status(400).json({ error: e.message || "Could not save." });
      }
      return res.status(400).json({ error: "Unknown action." });
    }

    if (!paywallEnabled()) return res.status(503).json({ error: "Payments are not set up yet." });
    if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });

    const gate = await rateLimit(`subo:${user.uid}`, { limit: 20, windowSec: 600 });
    if (!gate.ok) return res.status(429).json({ error: "Too many attempts. Please wait a few minutes." });

    if (action === "order") {
      const plan = PLANS[body.plan];
      const prices = planPrices(body.plan);
      if (!plan || !prices) return res.status(400).json({ error: "Unknown plan." });
      const { ok: withCode, creator } = await resolveCode(body.plan, body.code);
      const amount = withCode ? prices.withCode : prices.full;
      if (creator) await recordUse(creator.code, user.uid).catch(() => {});
      const order = await rzp("POST", "/orders", {
        amount,
        currency: currency(),
        receipt: `cc_${plan.id[0]}_${Date.now().toString(36)}_${user.uid.slice(0, 8)}`.slice(0, 40),
        notes: { uid: user.uid, email: user.email, plan: plan.id, code_applied: withCode ? "yes" : "no", creator: creator ? creator.code : "" },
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
      await sendPurchaseEmail({
        email: user.email, name: user.name, planId: order.notes.plan, amount: payment.amount, currency: payment.currency,
        paymentId, orderId, method: payment.method, until: rec.until,
      });
      if (order.notes.creator) {
        await recordSale(normCode(order.notes.creator), { paymentId, plan: order.notes.plan, amount: payment.amount, currency: payment.currency, buyerEmail: user.email })
          .catch((e) => console.error("[API Subscription] creator sale", e?.message || e));
      }
      return res.status(200).json({ enabled: true, ...publicStatus(rec) });
    }

    return res.status(400).json({ error: "Unknown action." });
  } catch (err) {
    console.error("[API Subscription]", err?.message || err);
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }
}
