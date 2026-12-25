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
ok(!/revenue|commission|amount|paid|owed|buyer|email|payout|@/i.test(vs), "creator view has no money figures, and no details of people who were not told");

// People told at checkout: first name + masked email
await C.updateCreator("RAHUL10", { active: true });
ok(!(await C.recordUse("RAHUL10", "uid-a", { told: true, name: "Asha Verma", email: "asha.verma@mail.com" })), "told later: same person, count unchanged");
await C.recordUse("RAHUL10", "uid-c", { told: true, name: "Priya Shah", email: "priya@mail.com" });
await C.recordUse("RAHUL10", "uid-d", { name: "Secret Person", email: "secret@mail.com" });
await C.recordSale("RAHUL10", { paymentId: "pay_4", plan: "yearly", amount: 900, currency: "USD", buyerEmail: "asha.verma@mail.com", uid: "uid-a" });
await C.recordSale("RAHUL10", { paymentId: "pay_5", plan: "monthly", amount: 900, currency: "USD", buyerEmail: "secret@mail.com", uid: "uid-d" });
let v2 = C.creatorView(await C.creatorReport("RAHUL10"));
let v2s = JSON.stringify(v2);
const asha = v2.people.filter((p) => p.name === "Asha");
ok(asha.length === 1 && asha[0].status === "bought" && asha[0].plan === "yearly" && asha[0].contact === "as••••••@mail.com", "told buyer: first name, masked email, plan, listed once");
ok(v2.people.some((p) => p.name === "Priya" && p.status === "started"), "told but not bought is listed");
ok(!/Verma|Shah|Secret|secret|se•|asha\.verma|priya@|pay_|"u"|amount|commission/.test(v2s), "no surnames, full emails, untold people, ids or money reach the creator");
ok(C.maskEmail("ab@x.com") === "a•@x.com" && C.firstName("x@y.com") === "" && C.firstName("  Ravi  K ") === "Ravi", "short emails stay hidden; first name only");

// Editing a code
await C.createCreator({ code: "TAKEN123", name: "T", email: "t@b.co", commissionPct: 10 });
await throws(() => C.renameCreator("RAHUL10", { newCode: "TAKEN123" }), "rename to another creator's code rejected");
await throws(() => C.renameCreator("RAHUL10", { newCode: "CALM55", envCodes: ["CALM55"] }), "rename to a general code rejected");
await throws(() => C.renameCreator("RAHUL10", { newCode: "AB" }), "rename to a bad code rejected");
const before = await C.creatorReport("RAHUL10");
await C.renameCreator("RAHUL10", { newCode: "rahulipo", keepOld: true });
const after = await C.creatorReport("RAHULIPO");
ok(after.creator.code === "RAHULIPO" && after.used === before.used && after.totals[0].sales === before.totals[0].sales && after.totals[0].paid === before.totals[0].paid, "rename keeps uses, sales and payouts");
ok((await C.activeCreator("RAHUL10"))?.code === "RAHULIPO" && (await C.activeCreator("RAHULIPO"))?.code === "RAHULIPO", "old code kept on: both work");
await C.renameCreator("RAHULIPO", { newCode: "RAHUL2027", keepOld: false });
ok((await C.activeCreator("RAHULIPO")) === null && !!(await C.activeCreator("RAHUL2027")) && !!(await C.activeCreator("RAHUL10")), "old code switched off stops; others still work");
ok(await C.recordSale("RAHULIPO", { paymentId: "pay_6", plan: "monthly", amount: 900, currency: "USD", buyerEmail: "late@mail.com" }) && (await C.creatorReport("RAHUL2027")).totals[0].sales === 6, "payment in progress on a switched-off code is still credited");
await throws(() => C.createCreator({ code: "RAHULIPO", name: "x", email: "a@b.co", commissionPct: 10 }), "an old code cannot be given to someone else");
await C.renameCreator("RAHUL2027", { newCode: "RAHUL10", keepOld: false });
ok((await C.activeCreator("RAHUL10"))?.code === "RAHUL10" && (await C.activeCreator("RAHUL2027")) === null, "can change back to an earlier code");
ok((await C.listCodes()).length === 2 && (await C.codesForEmail("rahul@gmail.com")).length === 1, "no duplicate creators after renames");

ok((await C.codesForEmail("RAHUL@gmail.com")).length === 1 && (await C.codesForEmail("other@gmail.com")).length === 0, "creator sees only their own codes");

console.log(failed ? `\n${failed} FAILED` : "\nAll creator checks passed");
process.exit(failed ? 1 : 0);
