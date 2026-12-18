// Offline checks for api/_lib/subscription.js: pricing, codes, signatures, access grants.
// Run: node scripts/test-subscription.mjs   (no network, no real keys; KV falls back to memory)
import crypto from "crypto";

delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
for (const k of Object.keys(process.env)) if (k.startsWith("STORAGE_")) delete process.env[k];
process.env.SUB_CODE_MONTHLY = "CALM55, launch55";
process.env.SUB_CODE_YEARLY = "CALM75";
process.env.RAZORPAY_KEY_SECRET = "test_secret";
process.env.RAZORPAY_WEBHOOK_SECRET = "hook_secret";
process.env.TELEGRAM_INVITE_URL = "https://t.me/+example";

const S = await import("../api/_lib/subscription.js");
let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) failed++; };

// Pricing (USD default)
ok(S.currency() === "USD", "currency defaults to USD");
ok(JSON.stringify(S.planPrices("monthly")) === JSON.stringify({ full: 2000, withCode: 900 }), "monthly $20 → $9 with code");
ok(JSON.stringify(S.planPrices("yearly")) === JSON.stringify({ full: 20000, withCode: 5000 }), "yearly $200 → $50 with code");
ok(S.planPrices("weekly") === null, "unknown plan rejected");

// INR mode needs explicit prices
process.env.SUB_CURRENCY = "INR";
ok(S.planPrices("monthly") === null, "INR without SUB_INR_PRICES → plan unavailable");
process.env.SUB_INR_PRICES = JSON.stringify({ monthly: [1699, 765], yearly: [16999, 4250] });
ok(S.planPrices("monthly").full === 169900 && S.planPrices("monthly").withCode === 76500, "INR prices read from env");
delete process.env.SUB_CURRENCY;

// Codes
ok(S.codeMatches("monthly", "calm55"), "monthly code is case-insensitive");
ok(S.codeMatches("monthly", " LAUNCH55 "), "second comma-separated code works, trimmed");
ok(!S.codeMatches("yearly", "CALM55"), "monthly code does not unlock yearly price");
ok(S.codeMatches("yearly", "calm75"), "yearly code works");
ok(!S.codeMatches("monthly", ""), "empty code rejected");

// Signatures
const sig = crypto.createHmac("sha256", "test_secret").update("order_1|pay_1").digest("hex");
ok(S.checkoutSignatureOk("order_1", "pay_1", sig), "valid checkout signature accepted");
ok(!S.checkoutSignatureOk("order_1", "pay_2", sig), "signature for another payment rejected");
ok(!S.checkoutSignatureOk("order_1", "pay_1", sig.slice(0, -1) + "0"), "tampered signature rejected");
const raw = JSON.stringify({ event: "order.paid" });
const hsig = crypto.createHmac("sha256", "hook_secret").update(raw).digest("hex");
ok(S.webhookSignatureOk(raw, hsig), "valid webhook signature accepted");
ok(!S.webhookSignatureOk(raw + " ", hsig), "modified webhook body rejected");

// Access grants
ok(S.publicStatus(null).active === false && S.publicStatus(null).telegram === null, "no record → locked, no Telegram link");
const r1 = await S.grantAccess({ uid: "u1", email: "a@b.c", planId: "monthly", paymentId: "pay_1", orderId: "order_1", amount: 900, currency: "USD" });
const d1 = (Date.parse(r1.until) - Date.now()) / 86400e3;
ok(d1 > 29.9 && d1 <= 30, "monthly grant gives 30 days");
const r1b = await S.grantAccess({ uid: "u1", email: "a@b.c", planId: "monthly", paymentId: "pay_1", orderId: "order_1", amount: 900, currency: "USD" });
ok(r1b.until === r1.until && r1b.payments.length === 1, "same payment twice (callback + webhook) applied once");
const r2 = await S.grantAccess({ uid: "u1", email: "a@b.c", planId: "yearly", paymentId: "pay_2", orderId: "order_2", amount: 5000, currency: "USD" });
const d2 = (Date.parse(r2.until) - Date.now()) / 86400e3;
ok(d2 > 394.9 && d2 <= 395, "yearly bought while active extends from current expiry (30 + 365)");
const st = S.publicStatus(await S.getAccess("u1"));
ok(st.active && st.plan === "yearly" && st.telegram === "https://t.me/+example", "active member gets Telegram link");
ok(!S.accessActive({ until: new Date(Date.now() - 1000).toISOString() }), "expired record is locked");

// Public plans never expose codes
ok(!JSON.stringify(S.publicPlans()).includes("CALM"), "public plan list does not leak codes");

console.log(failed ? `\n${failed} FAILED` : "\nAll subscription checks passed");
process.exit(failed ? 1 : 0);
