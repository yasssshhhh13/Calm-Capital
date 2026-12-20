// Offline checks for the Cashfree gateway: provider choice, webhook signature,
// paid-order lookup and the webhook handler granting access once.
// Run: node scripts/test-cashfree.mjs   (no network: Cashfree's API is mocked; KV in memory)
import crypto from "crypto";
import { Readable } from "stream";

for (const k of Object.keys(process.env)) if (/^(KV_|UPSTASH_|STORAGE_|SMTP_|MAIL_|EMAIL_|RESEND_)/.test(k)) delete process.env[k];
delete process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_SECRET;
process.env.SUB_CURRENCY = "INR";
process.env.SUB_INR_PRICES = JSON.stringify({ monthly: [1999, 899], yearly: [17999, 4499] });

const S = await import("../api/_lib/subscription.js");
let failed = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) failed++; };

ok(S.payProvider() === null && !S.paywallEnabled(), "no keys → paywall off");
process.env.RAZORPAY_KEY_ID = "rzp"; process.env.RAZORPAY_KEY_SECRET = "rzps";
ok(S.payProvider() === "razorpay", "Razorpay keys only → Razorpay");
process.env.CASHFREE_APP_ID = "cf_app"; process.env.CASHFREE_SECRET_KEY = "cf_secret";
ok(S.payProvider() === "cashfree", "Cashfree keys set → Cashfree wins");
ok(S.cfMode() === "production", "production by default");
process.env.CASHFREE_ENV = "sandbox";
ok(S.cfMode() === "sandbox", "CASHFREE_ENV=sandbox → sandbox");

// Signature: base64(HMAC_SHA256(timestamp + raw, secret))
const raw = '{"type":"PAYMENT_SUCCESS_WEBHOOK","data":{"order":{"order_id":"cc_m_abc_u1","order_amount":999.00},"payment":{"payment_status":"SUCCESS"}}}';
const ts = "1766200000";
const sig = crypto.createHmac("sha256", "cf_secret").update(ts + raw).digest("base64");
ok(S.cashfreeWebhookOk(raw, ts, sig), "valid webhook signature accepted");
ok(!S.cashfreeWebhookOk(raw, "1766200001", sig), "different timestamp rejected");
ok(!S.cashfreeWebhookOk(raw.replace("999.00", "999"), ts, sig), "re-serialised body rejected (must use raw)");
ok(!S.cashfreeWebhookOk(raw, ts, ""), "missing signature rejected");

// Mock Cashfree API
const calls = [];
let paid = true;
globalThis.fetch = async (url, opts = {}) => {
  calls.push({ url: String(url), method: opts.method || "GET", headers: opts.headers });
  const u = String(url);
  const json = (b, status = 200) => ({ ok: status < 400, status, json: async () => b, text: async () => JSON.stringify(b) });
  if (u.endsWith("/orders/cc_m_abc_u1/payments")) return json(paid ? [{ payment_status: "FAILED", cf_payment_id: 1 }, { payment_status: "SUCCESS", cf_payment_id: 77, payment_amount: 999, payment_currency: "INR", payment_group: "upi" }] : []);
  if (u.endsWith("/orders/cc_m_abc_u1")) return json({ order_id: "cc_m_abc_u1", order_status: paid ? "PAID" : "ACTIVE", order_amount: 999, order_currency: "INR", order_tags: { uid: "u1", email: "buyer@gmail.com", plan: "monthly", creator: "-" } });
  return json({ message: "not mocked" }, 404);
};

const p = await S.cashfreePaid("cc_m_abc_u1");
ok(p.payment?.id === "cf_77" && p.payment.amount === 99900 && p.payment.method === "upi", "paid order → payment cf_77, ₹999 in paise, UPI");
ok(calls[0].url.startsWith("https://sandbox.cashfree.com/pg/orders/") && calls[0].headers["x-api-version"] === "2023-08-01" && calls[0].headers["x-client-id"] === "cf_app", "calls sandbox API with version + keys");
paid = false;
ok((await S.cashfreePaid("cc_m_abc_u1")).payment === null, "unpaid order → no payment");
paid = true;

// Webhook handler end-to-end
const { default: hook } = await import("../api/cashfree-webhook.js");
async function send(body, headers) {
  const req = Readable.from([Buffer.from(body)]);
  req.method = "POST"; req.headers = headers;
  let status = 0, out = null;
  const res = { status(c) { status = c; return this; }, json(b) { out = b; return this; }, setHeader() {} };
  await hook(req, res);
  return { status, out };
}
const bad = await send(raw, { "x-webhook-timestamp": ts, "x-webhook-signature": "nope" });
ok(bad.status === 401, "webhook with bad signature → 401");
const good = await send(raw, { "x-webhook-timestamp": ts, "x-webhook-signature": sig });
ok(good.status === 200, "webhook with good signature → 200");
const rec = await S.getAccess("u1");
ok(S.accessActive(rec) && rec.plan === "monthly" && rec.payments[0].paymentId === "cf_77", "webhook granted 30 days of Premium to the right account");
await send(raw, { "x-webhook-timestamp": ts, "x-webhook-signature": sig });
ok((await S.getAccess("u1")).payments.length === 1, "repeated webhook applies the payment once");
ok((await S.listMembers()).includes("u1"), "buyer added to members (2 PM brief)");

const { buildPurchaseEmail } = await import("../api/_lib/purchaseEmail.js");
const m = buildPurchaseEmail({ name: "A", email: "a@b.c", planId: "monthly", amount: 99900, currency: "INR", paymentId: "cf_77", orderId: "cc_m_abc_u1", method: "upi", paidAt: new Date().toISOString(), until: new Date(Date.now() + 30 * 86400e3).toISOString() });
ok(m.text.includes("UPI (Cashfree)") && !m.text.includes("Razorpay"), "receipt says paid via UPI (Cashfree)");

console.log(failed ? `\n${failed} Cashfree check(s) FAILED` : "\nAll Cashfree checks passed");
process.exit(failed ? 1 : 0);
