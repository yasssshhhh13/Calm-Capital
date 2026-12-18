// Offline checks for api/_lib/creators.js (KV falls back to memory). Run: node scripts/test-creators.mjs
for (const k of Object.keys(process.env)) if (/^(KV_|UPSTASH_|STORAGE_)/.test(k)) delete process.env[k];
process.env.ADMIN_EMAILS = "owner@example.com, Second@Example.com";

const C = await import("../api/_lib/creators.js");
let failed = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) failed++; };
const throws = async (fn, m) => { try { await fn(); ok(false, m); } catch { ok(true, m); } };

ok(C.isAdmin("OWNER@example.com") && C.isAdmin("second@example.com") && !C.isAdmin("x@example.com") && !C.isAdmin(""), "admin list from env, case-insensitive");

const cr = await C.createCreator({ code: "rahul10", name: "Rahul", email: "Rahul@Gmail.com", commissionPct: 20 });
ok(cr.code === "RAHUL10" && cr.email === "rahul@gmail.com" && cr.active, "create normalises code and email");
await throws(() => C.createCreator({ code: "RAHUL10", name: "x", email: "a@b.co", commissionPct: 10 }), "duplicate code rejected");
await throws(() => C.createCreator({ code: "CALM55", name: "x", email: "a@b.co", commissionPct: 10, envCodes: ["calm55"] }), "code clashing with a general code rejected");
await throws(() => C.createCreator({ code: "AB", name: "x", email: "a@b.co", commissionPct: 10 }), "too-short code rejected");
await throws(() => C.createCreator({ code: "GOODCODE", name: "x", email: "nope", commissionPct: 10 }), "bad email rejected");
await throws(() => C.createCreator({ code: "GOODCODE", name: "x", email: "a@b.co", commissionPct: 150 }), "commission over 100% rejected");

ok((await C.activeCreator("rahul10"))?.code === "RAHUL10", "active code resolves (any case)");
ok((await C.activeCreator("NOPE1234")) === null, "unknown code does not resolve");

ok(await C.recordSale("RAHUL10", { paymentId: "pay_1", plan: "monthly", amount: 900, currency: "USD", buyerEmail: "buyer@mail.com" }), "sale recorded");
ok(!(await C.recordSale("RAHUL10", { paymentId: "pay_1", plan: "monthly", amount: 900, currency: "USD", buyerEmail: "buyer@mail.com" })), "same payment (callback + webhook) credited once");
await C.recordSale("RAHUL10", { paymentId: "pay_2", plan: "yearly", amount: 5000, currency: "USD", buyerEmail: "z@mail.com" });

let rep = await C.creatorReport("RAHUL10");
let t = rep.totals[0];
ok(t.sales === 2 && t.revenue === 5900 && t.commission === 1180 && t.owed === 1180, "totals: 2 sales, $59 revenue, 20% = $11.80 owed");
ok(rep.sales[0].buyer === "z•@mail.com" && !JSON.stringify(rep).includes("buyer@mail.com"), "buyer emails are masked for creators");

await C.recordPayout("RAHUL10", { amount: "5", currency: "USD", note: "UPI" });
t = (await C.creatorReport("RAHUL10")).totals[0];
ok(t.paid === 500 && t.owed === 680, "payout reduces amount owed");

await C.updateCreator("RAHUL10", { active: false });
ok((await C.activeCreator("RAHUL10")) === null, "paused code no longer gives a discount");
await C.updateCreator("RAHUL10", { commissionPct: 30 });
await C.recordSale("RAHUL10", { paymentId: "pay_3", plan: "monthly", amount: 900, currency: "USD", buyerEmail: "q@mail.com" });
t = (await C.creatorReport("RAHUL10")).totals[0];
ok(t.commission === 1180 + 270, "new commission % applies to new sales only");

ok(await C.recordUse("RAHUL10", "uid-a") && !(await C.recordUse("RAHUL10", "uid-a")) && await C.recordUse("rahul10", "uid-b"), "code use counted once per user");
rep = await C.creatorReport("RAHUL10");
ok(rep.used === 2, "owner report has used count");
const view = C.creatorView(rep);
const vs = JSON.stringify(view);
ok(view.used === 2 && view.purchased === 3 && view.purchases.length === 3 && view.purchases[0].plan, "creator view: used, purchased, dates/plans");
ok(!/revenue|commission|amount|paid|owed|buyer|email|payout/i.test(vs), "creator view has no money figures, commission or buyer details");

ok((await C.codesForEmail("RAHUL@gmail.com")).length === 1 && (await C.codesForEmail("other@gmail.com")).length === 0, "creator sees only their own codes");

console.log(failed ? `\n${failed} FAILED` : "\nAll creator checks passed");
process.exit(failed ? 1 : 0);
