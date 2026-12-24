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

// Pricing: INR by default, USD only when asked for
ok(S.currency() === "INR", "currency defaults to INR");
process.env.SUB_CURRENCY = "USD";
ok(S.currency() === "USD", "SUB_CURRENCY=USD switches to USD");
ok(JSON.stringify(S.planPrices("monthly")) === JSON.stringify({ full: 2000, withCode: 900, pub: 1000 }), "monthly $20 → $9 with code, $10 with public code");
ok(JSON.stringify(S.planPrices("yearly")) === JSON.stringify({ full: 20000, withCode: 5000, pub: 8000 }), "yearly $200 → $50 with code, $80 with public code (60%)");
ok(S.planPrices("weekly") === null, "unknown plan rejected");

// INR mode needs explicit prices
process.env.SUB_CURRENCY = "INR";
ok(S.planPrices("monthly").full === 99900 && S.planPrices("monthly").pub === 49900 && S.planPrices("monthly").withCode === 44900, "INR default: monthly ₹999 → ₹499 with CALMCAPITAL (50%), ₹449 with a creator code");
ok(S.planPrices("yearly").full === 999900 && S.planPrices("yearly").pub === 399900 && S.planPrices("yearly").withCode === 359900, "INR default: yearly ₹9,999 → ₹3,999 with CALMCAPITAL (60%), ₹3,599 with a creator code");
process.env.SUB_INR_PRICES = JSON.stringify({ monthly: [1699, 765], yearly: [16999, 4250] });
ok(S.planPrices("monthly").full === 169900 && S.planPrices("monthly").withCode === 76500, "INR prices read from env");
process.env.SUB_INR_PRICES = JSON.stringify({ monthly: [1999, 899], yearly: [17999, 4499] });
ok(S.planPrices("monthly").pub === 99900 && S.planPrices("yearly").pub === 719900, "override prices: monthly 50% ₹1,999 → ₹999, yearly 60% ₹17,999 → ₹7,199 (whole rupees)");
ok(S.planPrices("monthly").withCode < S.planPrices("monthly").pub && S.planPrices("yearly").withCode < S.planPrices("yearly").pub, "creator/env codes stay cheaper than the public code");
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
{
  const C = await import("../api/_lib/creators.js");
  process.env.PREMIUM_EMAILS = "Friend@Example.com, dated@example.com:2099-01-31, old@example.com:2020-01-01";
  ok(!!C.giftedUntil("friend@example.com") && !!C.giftedUntil("FRIEND@example.com"), "gifted email (any case) has free Premium");
  ok(C.giftedUntil("dated@example.com")?.startsWith("2099-01-31"), "gift with an end date runs to that day");
  ok(C.giftedUntil("old@example.com") === null, "expired gift gives nothing");
  ok(C.giftedUntil("someone@example.com") === null && C.giftedUntil("") === null, "other emails get nothing");
  ok(C.giftedEmails().sort().join(",") === "dated@example.com,friend@example.com", "brief goes to active gifted emails");
  delete process.env.PREMIUM_EMAILS;
}
// Trial links + free access by email (owner dashboard, KV)
{
  const G = await import("../api/_lib/gifts.js");
  const t0 = Date.parse("2026-12-24T10:00:00+05:30");
  const t = await G.createTrial({ label: "Rahul", days: 7, maxUses: 2, validDays: 10 }, t0);
  ok(/^[A-Z2-9]{8}$/.test(t.code) && t.days === 7 && t.maxUses === 2, "trial link created");
  const r1 = await G.redeemTrial(t.code.toLowerCase(), "Creator@Gmail.com", t0);
  ok(!r1.already && Date.parse(r1.until) === t0 + 7 * 86400e3, "trial gives 7 days of Premium");
  ok((await G.giftUntil("creator@gmail.com", t0)) === r1.until, "trial user has free Premium");
  const r2 = await G.redeemTrial(t.code, "creator@gmail.com", t0 + 3600e3);
  ok(r2.already && r2.until === r1.until, "opening the link again does not add more days or use it up");
  await G.redeemTrial(t.code, "second@gmail.com", t0);
  let e3 = ""; try { await G.redeemTrial(t.code, "third@gmail.com", t0); } catch (e) { e3 = e.message; }
  ok(/already been used/.test(e3), "use limit enforced: " + e3);
  const t2 = await G.createTrial({ days: 3, maxUses: 5, validDays: 1 }, t0);
  let e4 = ""; try { await G.redeemTrial(t2.code, "late@gmail.com", t0 + 2 * 86400e3); } catch (e) { e4 = e.message; }
  ok(/expired/.test(e4), "expired link refused");
  await G.setTrialOff(t2.code);
  let e5 = ""; try { await G.redeemTrial(t2.code, "x@gmail.com", t0); } catch (e) { e5 = e.message; }
  ok(/switched off/.test(e5), "switched-off link refused");
  let e6 = ""; try { await G.redeemTrial("NOPE2345", "x@gmail.com", t0); } catch (e) { e6 = e.message; }
  ok(/not valid/.test(e6), "unknown link refused");
  await G.setGift("vip@gmail.com", 30, "manual", t0);
  const r7 = await G.redeemTrial((await G.createTrial({ days: 2 }, t0)).code, "vip@gmail.com", t0);
  ok(Date.parse(r7.until) === t0 + 30 * 86400e3, "trial never shortens longer free access");
  ok((await G.giftEmails(t0)).includes("vip@gmail.com"), "free-access emails get the brief");
  ok(await G.removeGift("VIP@gmail.com") && (await G.giftUntil("vip@gmail.com", t0)) === null, "remove works");
  ok((await G.giftUntil("creator@gmail.com", t0 + 8 * 86400e3)) === null, "trial ends after its days");
  let e8 = ""; try { await G.setGift("not-an-email", 5); } catch (e) { e8 = e.message; }
  ok(/valid email/.test(e8), "bad email refused");
}
process.env.WHATSAPP_INVITE_URL = "https://chat.whatsapp.com/example";
ok(S.publicStatus(await S.getAccess("u1")).whatsapp === "https://chat.whatsapp.com/example", "active member gets WhatsApp link");
ok(S.publicStatus(null).whatsapp === null, "no record → no WhatsApp link");
const waMail = (await import("../api/_lib/purchaseEmail.js")).buildPurchaseEmail({ email: "x@y.z", planId: "yearly", amount: 399900, currency: "INR", paymentId: "pay_2", paidAt: "2026-12-18T09:00:00Z", until: "2027-01-17T10:00:00.000Z", telegramUrl: "https://t.me/+example", whatsappUrl: "https://chat.whatsapp.com/example" });
ok(waMail.html.includes("chat.whatsapp.com/example") && /Join the WhatsApp group/.test(waMail.html) && !waMail.html.includes("t.me/") && waMail.text.includes("chat.whatsapp.com/example"), "purchase email uses WhatsApp when set");
delete process.env.WHATSAPP_INVITE_URL;
ok(!S.accessActive({ until: new Date(Date.now() - 1000).toISOString() }), "expired record is locked");

// Public code
ok(JSON.stringify(S.publicCode()) === JSON.stringify({ code: "CALMCAPITAL", pcts: { monthly: 50, yearly: 60 }, pct: 60 }), "public code defaults to CALMCAPITAL, 50% monthly / 60% yearly");
process.env.SUB_PUBLIC_CODE = "off";
ok(S.publicCode() === null && S.planPrices("monthly").pub === null, "SUB_PUBLIC_CODE=off hides it");
process.env.SUB_PUBLIC_CODE = "launch"; process.env.SUB_PUBLIC_PCT = "40";
ok(S.publicCode().code === "LAUNCH" && S.planPrices("monthly").pub === 119900, "public code and % come from env (₹1,999 − 40% → ₹1,199)");
delete process.env.SUB_PUBLIC_CODE; delete process.env.SUB_PUBLIC_PCT;

// Public plans never expose private codes
ok(!JSON.stringify(S.publicPlans()).includes("CALM"), "public plan list does not leak codes");

// Purchase email: invoice + invite, sent once per payment
for (const k of ["SMTP_USER","MAIL_USER","EMAIL_USER","SMTP_PASS","MAIL_PASS","EMAIL_PASS","SMTP_PASSWORD","RESEND_API_KEY"]) delete process.env[k];
const P = await import("../api/_lib/purchaseEmail.js");
const until = new Date(Date.UTC(2027, 0, 17, 10)).toISOString();
const m = P.buildPurchaseEmail({ name: "Asha <b>Rao</b>", email: "asha@example.com", planId: "monthly", amount: 89900, currency: "INR",
  paymentId: "pay_ABCDEF12345678", orderId: "order_9", method: "upi", paidAt: "2026-12-18T09:00:00Z", until, telegramUrl: "https://t.me/+example" });
ok(m.invoice === "CC-202612-12345678", "invoice number from month + payment id (" + m.invoice + ")");
ok(m.html.includes("₹899") && m.text.includes("₹899") && m.html.includes("Total paid"), "invoice shows rupee amount and total");
ok(m.html.includes("https://t.me/+example") && m.text.includes("https://t.me/+example"), "email carries the Telegram invite");
ok(m.html.includes("18 Dec 2026") && m.html.includes("17 Jan 2027") && m.html.includes("UPI (Razorpay)"), "date, access period end and method shown");
ok(!m.html.includes("<b>Rao") && m.html.includes("Asha"), "name is escaped");
ok(!/GMP|grey market|405/i.test(m.html), "no banned wording");
const noTg = P.buildPurchaseEmail({ email: "x@y.z", planId: "yearly", amount: 449900, currency: "INR", paymentId: "pay_1", paidAt: "2026-12-18T09:00:00Z", until, telegramUrl: "" });
ok(!noTg.html.includes("t.me") && noTg.html.includes("₹4,499") && noTg.html.includes("365 days"), "no invite block without TELEGRAM_INVITE_URL; yearly plan");
ok(P.formatMoney(900, "USD") === "$9.00", "USD formatting");
const e1 = await P.sendPurchaseEmail({ email: "a@b.c", planId: "monthly", amount: 89900, currency: "INR", paymentId: "pay_m1", until });
ok(!e1.sent && e1.reason === "not-configured", "no mail provider: not sent, no crash");
const K = await import("../api/_lib/kv.js");
ok(await K.kvSetOnce("cc:mail:purchase:pay_m1", 1), "unsent email releases its once-key so a retry can send");
ok(!(await K.kvSetOnce("cc:mail:purchase:pay_m1", 1)), "once-key blocks a second send");
const e2 = await P.sendPurchaseEmail({ email: "a@b.c", planId: "monthly", amount: 89900, currency: "INR", paymentId: "pay_m1", until });
ok(!e2.sent && e2.reason === "already", "verify + webhook for the same payment send only one email");

console.log(failed ? `\n${failed} FAILED` : "\nAll subscription checks passed");
process.exit(failed ? 1 : 0);
