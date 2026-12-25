import { requireFirebaseUser, AuthError } from "./_lib/verifyFirebaseToken.js";
import { sendPurchaseEmail } from "./_lib/purchaseEmail.js";
import { rateLimit, clientIp } from "./_lib/rateLimit.js";
import {
  PLANS, paywallEnabled, currency, planPrices, codeMatches, publicPlans, publicCode,
  rzp, checkoutSignatureOk, getAccess, grantAccess, publicStatus, accessActive,
  payProvider, cf, cfMode, cashfreePaid,
} from "./_lib/subscription.js";
import { fulfilPayment } from "./_lib/fulfil.js";
import { getIpos } from "./_lib/ipoData.js";
import { similarPastIpos } from "./_lib/similarIpos.js";
import { ANCHOR_BOOKS } from "./_lib/anchorBooks.js";
import {
  activeCreator, recordSale, recordUse, creatorView, isAdmin, listCodes, creatorReport, codesForEmail,
  createCreator, updateCreator, renameCreator, recordPayout, normCode,
} from "./_lib/creators.js";
import { giftUntil, listGifts, setGift, removeGift, listTrials, createTrial, setTrialOff, redeemTrial } from "./_lib/gifts.js";

/** A general env code or an active creator code. Returns { ok, creator }. */
async function resolveCode(planId, code) {
  if (!String(code || "").trim()) return { ok: false, creator: null };
  if (codeMatches(planId, code)) return { ok: true, creator: null, kind: "private" };
  const cr = await activeCreator(code);
  if (cr) return { ok: true, creator: cr, kind: "creator" };
  const pc = publicCode();
  if (pc && String(code).trim().toUpperCase() === pc.code) return { ok: true, creator: null, kind: "public" };
  return { ok: false, creator: null };
}

/** Amount for a resolved code: the public code gets its own (smaller) discount. */
function amountFor(prices, resolved) {
  if (!resolved.ok) return prices.full;
  if (resolved.kind === "public") return prices.pub || prices.full;
  return prices.withCode;
}

/**
 * Calm Capital Premium API
 *   GET  ?action=config               public: is the paywall on, key id, currency, plans
 *   POST {action:"quote", plan, code} public: does this code apply, and the price
 *   GET  ?action=status               signed in: my access
 *   GET  ?action=similar&id=<ipo id>  members: the 5 most similar past IPOs and how they listed
 *   GET  ?action=anchors&id=<ipo id>  members: the validated anchor investor list
 *   POST {action:"order", plan, code[, phone, creatorNotice]} signed in: create a Cashfree (phone required)
 *                                     or Razorpay order, whichever gateway is configured
 *   POST {action:"verify", razorpay_order_id, razorpay_payment_id, razorpay_signature}
 *        {action:"verify", cf_order_id} signed in: verify payment, grant access
 *   GET  ?action=creator              signed in: my creator dashboard (codes, sales, commission)
 *   GET  ?action=admin                admin: every creator with totals
 *   POST {action:"admin-create"|"admin-update"|"admin-rename"|"admin-payout", ...}  admin: manage creators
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
        provider: payProvider(),
        cfMode: payProvider() === "cashfree" ? cfMode() : null,
        keyId: payProvider() === "razorpay" ? process.env.RAZORPAY_KEY_ID : null,
        currency: currency(),
        plans: publicPlans(),
        publicCode: publicCode(),
      });
    }

    if (action === "quote") {
      const gate = await rateLimit(`subq:${clientIp(req)}`, { limit: 30, windowSec: 600 });
      if (!gate.ok) return res.status(429).json({ error: "Too many attempts. Please wait a few minutes." });
      const prices = planPrices(body.plan);
      if (!prices) return res.status(400).json({ error: "Unknown plan." });
      const resolved = await resolveCode(body.plan, body.code);
      const amount = amountFor(prices, resolved);
      return res.status(200).json({ plan: body.plan, codeValid: resolved.ok, creator: resolved.creator ? resolved.creator.name : null, amount, pctOff: Math.round((1 - amount / prices.full) * 100), currency: currency() });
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
      // Free Premium from the owner (PREMIUM_EMAILS), unless a paid plan runs longer.
      const gift = await giftUntil(user.email);
      if (gift && !(accessActive(rec) && Date.parse(rec.until) > Date.parse(gift))) {
        return res.status(200).json({ enabled: paywallEnabled(), ...publicStatus({ plan: "gift", until: gift }) });
      }
      return res.status(200).json({ enabled: paywallEnabled(), ...publicStatus(rec) });
    }

    // ── Premium: similar past IPOs ──
    if (action === "similar") {
      const allowed = isAdmin(user.email) || !!(await giftUntil(user.email)) || accessActive(await getAccess(user.uid));
      if (!allowed) return res.status(403).json({ error: "Premium members only." });
      const id = String(req.query?.id || body.id || "").trim().slice(0, 160);
      if (!id) return res.status(400).json({ error: "Missing IPO." });
      const { ipos } = await getIpos();
      const ipo = ipos.find((i) => i.id === id);
      if (!ipo) return res.status(404).json({ error: "IPO not found." });
      res.setHeader("Cache-Control", "private, max-age=300");
      return res.status(200).json(similarPastIpos(ipo));
    }

    // ── Premium: anchor investor list ──
    if (action === "anchors") {
      const allowed = isAdmin(user.email) || !!(await giftUntil(user.email)) || accessActive(await getAccess(user.uid));
      if (!allowed) return res.status(403).json({ error: "Premium members only." });
      const id = String(req.query?.id || body.id || "").trim().slice(0, 160);
      const book = id && Object.prototype.hasOwnProperty.call(ANCHOR_BOOKS, id) ? ANCHOR_BOOKS[id] : null;
      res.setHeader("Cache-Control", "private, max-age=300");
      if (!book) return res.status(200).json({ status: "none" });
      const investors = [...book.investors].sort((a, b) => b.a - a.a || a.n.localeCompare(b.n))
        .map((r) => ({ name: r.n, group: r.g, shares: r.s, amountCr: r.a, pctOfAnchor: r.pa, type: r.t }));
      return res.status(200).json({
        status: "ok", count: investors.length, amountCr: book.amountCr, price: book.price, shares: book.shares,
        source: book.source, fetchedAt: book.fetchedAt, investors,
      });
    }

    // ── Creator dashboard (any signed-in Google account that owns a code) ──
    if (action === "creator") {
      const mine = await codesForEmail(user.email);
      // Creators get counts, first names and masked emails (no money figures). The owner uses action=admin.
      const reports = (await Promise.all(mine.map((c) => creatorReport(c.code)))).filter(Boolean).map(creatorView);
      return res.status(200).json({ isCreator: reports.length > 0, isAdmin: isAdmin(user.email), reports });
    }

    // ── Trial link: /premium?trial=CODE (signed in) ──
    if (action === "redeem-trial") {
      if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
      try {
        const r = await redeemTrial(body.code, user.email);
        return res.status(200).json({ enabled: paywallEnabled(), ...publicStatus({ plan: "gift", until: r.until }), trial: { days: r.days, already: r.already } });
      } catch (e) {
        return res.status(400).json({ error: e.message || "Could not start the trial." });
      }
    }

    // ── Admin: manage creators ──
    if (action === "admin" || String(action).startsWith("admin-")) {
      if (!isAdmin(user.email)) return res.status(403).json({ error: "Admins only." });
      if (action === "admin") {
        const codes = await listCodes();
        const reports = (await Promise.all(codes.map((c) => creatorReport(c)))).filter(Boolean);
        return res.status(200).json({ reports });
      }
      if (action === "admin-gifts") return res.status(200).json({ trials: await listTrials(), gifts: await listGifts() });
      if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
      try {
        if (action === "admin-trial-create") return res.status(200).json({ trial: await createTrial(body) });
        if (action === "admin-trial-off") return res.status(200).json({ trial: await setTrialOff(body.code, body.off !== false) });
        if (action === "admin-gift") return res.status(200).json({ gift: await setGift(body.email, body.days) });
        if (action === "admin-gift-remove") return res.status(200).json({ removed: await removeGift(body.email) });
        const envCodes = [process.env.SUB_CODE_MONTHLY, process.env.SUB_CODE_YEARLY, publicCode()?.code].join(",").split(",").filter(Boolean);
        if (action === "admin-rename") {
          return res.status(200).json({ creator: await renameCreator(body.code, { newCode: body.newCode, keepOld: body.keepOld !== false, envCodes }) });
        }
        if (action === "admin-create") {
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
      const resolved = await resolveCode(body.plan, body.code);
      const { ok: withCode, creator } = resolved;
      const amount = amountFor(prices, resolved);
      if (creator) await recordUse(creator.code, user.uid, { told: body.creatorNotice === true, name: user.name, email: user.email }).catch(() => {});

      if (payProvider() === "cashfree") {
        const phone = String(body.phone || "").replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
        if (!/^[6-9]\d{9}$/.test(phone)) return res.status(400).json({ error: "Enter a valid 10-digit Indian mobile number to pay.", needPhone: true });
        const orderId = `cc_${plan.id[0]}_${Date.now().toString(36)}_${user.uid.replace(/[^A-Za-z0-9]/g, "").slice(0, 10)}`;
        const tag = (v) => String(v || "-").slice(0, 255);
        const order = await cf("POST", "/orders", {
          order_id: orderId,
          order_amount: amount / 100,
          order_currency: "INR",
          customer_details: {
            customer_id: user.uid.replace(/[^A-Za-z0-9]/g, "").slice(0, 50) || "member",
            customer_phone: phone,
            customer_email: user.email,
            ...(String(user.name || "").length >= 3 ? { customer_name: String(user.name).slice(0, 100) } : {}),
          },
          order_meta: {
            return_url: `https://calmcapital.space/premium?cf_order={order_id}`,
            notify_url: "https://calmcapital.space/api/cashfree-webhook",
          },
          order_note: `Calm Capital Premium ${plan.label}`,
          order_tags: { uid: tag(user.uid), email: tag(user.email), plan: plan.id, code_applied: withCode ? resolved.kind : "no", creator: creator ? creator.code : "-" },
        });
        return res.status(200).json({
          provider: "cashfree", mode: cfMode(), orderId: order.order_id, paymentSessionId: order.payment_session_id,
          amount, currency: "INR", plan: plan.id, email: user.email,
        });
      }

      const order = await rzp("POST", "/orders", {
        amount,
        currency: currency(),
        receipt: `cc_${plan.id[0]}_${Date.now().toString(36)}_${user.uid.slice(0, 8)}`.slice(0, 40),
        notes: { uid: user.uid, email: user.email, plan: plan.id, code_applied: withCode ? resolved.kind : "no", creator: creator ? creator.code : "" },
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

    if (action === "verify" && body.cf_order_id) {
      if (payProvider() !== "cashfree") return res.status(400).json({ error: "Payment could not be verified." });
      const orderId = String(body.cf_order_id).slice(0, 45);
      if (!/^[A-Za-z0-9_-]{3,45}$/.test(orderId)) return res.status(400).json({ error: "Payment could not be verified." });
      const { order, payment } = await cashfreePaid(orderId);
      const tags = order?.order_tags || {};
      if (tags.uid !== user.uid) return res.status(403).json({ error: "This payment belongs to another account." });
      if (!payment) return res.status(402).json({ error: "Payment is not complete yet. If money was deducted, access is added automatically within a few minutes." });
      const rec = await fulfilPayment({
        uid: user.uid, email: user.email, name: user.name, planId: tags.plan, paymentId: payment.id, orderId,
        amount: payment.amount, currency: payment.currency, method: payment.method, creator: tags.creator && tags.creator !== "-" ? tags.creator : null,
      });
      return res.status(200).json({ enabled: true, ...publicStatus(rec) });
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
        await recordSale(normCode(order.notes.creator), { paymentId, plan: order.notes.plan, amount: payment.amount, currency: payment.currency, buyerEmail: user.email, uid: user.uid })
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
