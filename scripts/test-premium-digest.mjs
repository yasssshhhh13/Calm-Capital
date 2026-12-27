// Offline checks for the Premium 3 PM brief and "similar past IPOs".
// Run: node scripts/test-premium-digest.mjs   (no network; KV in memory; reads public/*.json)
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
for (const k of Object.keys(process.env)) if (k.startsWith("STORAGE_")) delete process.env[k];
for (const k of ["SMTP_USER", "MAIL_USER", "EMAIL_USER", "SMTP_PASS", "MAIL_PASS", "EMAIL_PASS", "SMTP_PASSWORD", "RESEND_API_KEY", "CRON_SECRET"]) delete process.env[k];
import { fileURLToPath } from "node:url";
process.env.IPO_DATA_DIR = fileURLToPath(new URL("../public/", import.meta.url));
process.env.ADMIN_EMAILS = "owner@example.com";

const { getIpos } = await import("../api/_lib/ipoData.js");
const { similarPastIpos } = await import("../api/_lib/similarIpos.js");
const { PAST_IPOS } = await import("../api/_lib/pastIpos.js");
const { buildDigest } = await import("../api/_lib/digestEmail.js");
const D = await import("../api/premium-digest.js");
const S = await import("../api/_lib/subscription.js");
const { kvGetJson } = await import("../api/_lib/kv.js");

let failed = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) failed++; };

// Past IPO data
ok(PAST_IPOS.length > 400, `past IPO dataset loaded (${PAST_IPOS.length})`);
ok(PAST_IPOS.every((p) => p.ip > 0 && p.c > 0 && Math.abs(((p.c - p.ip) / p.ip) * 100 - p.cp) < 0.6), "every listing-day % matches close vs issue price");

// Merged data + similar IPOs
const { ipos } = await getIpos();
ok(ipos.length > 50, "site data merges");
const mb = (s) => ipos.filter((i) => i.type === "Mainboard" && i.status === s);
const sme = ipos.find((i) => i.type === "SME");
ok(similarPastIpos(sme).status === "na", "SME → not available");
for (const i of [...mb("Listed").slice(0, 3), ...mb("Open").slice(0, 3)]) {
  const r = similarPastIpos(i);
  if (r.status !== "ok") { ok(r.status === "pending", `${i.id}: ${r.reason}`); continue; }
  ok(r.matches.length === 5, `${i.id}: 5 matches (${r.mode})`);
  ok(!r.matches.some((m) => m.name.toLowerCase().startsWith(String(i.company).toLowerCase().split(" ")[0]) && m.listed === i.listing), `${i.id}: never matches itself`);
  ok(r.mode === (r.provisional ? "fundamentals" : "full"), `${i.id}: live subscription is not matched against final numbers`);
  ok(r.summary.listedUp === r.matches.filter((m) => m.closePct > 0).length, `${i.id}: summary counts are right`);
}

// Send slot (IST weekdays): 3 PM = 15:00-16:29
const at = (t) => D.briefSlot(new Date(t));
ok(at("2026-12-18T14:59:00+05:30") === null, "14:59 IST → no slot");
ok(at("2026-12-18T15:00:00+05:30") === "3pm", "Fri 15:00 IST → 3 PM slot");
ok(at("2026-12-18T16:29:00+05:30") === "3pm", "16:29 IST → 3 PM slot (backup cron)");
ok(at("2026-12-18T16:30:00+05:30") === null, "16:30 IST → no slot");
ok(at("2026-12-19T15:30:00+05:30") === null, "Saturday → no slot");

// Live subscription is merged in only when newer than the 30-min data
{
  const { ipos: base, updatedAt: baseAt } = await getIpos({ fresh: true });
  const open = base.find((i) => i.type === "Mainboard" && i.status === "Open");
  if (open) {
    const nowT = new Date(open.close + "T15:05:00+05:30");
    const newer = new Date(Date.parse(baseAt) + 3600e3).toISOString();
    const r1 = await D.freshBriefData(nowT, async () => ({ ipos: { [open.id]: { sub: { qib: 999.99, overall: 123.4 }, asOf: newer } } }));
    const m1 = r1.ipos.find((i) => i.id === open.id);
    ok(m1.sub.qib === 999.99 && m1.subAsOf === newer, "newer live QIB replaces the 30-min figure");
    const older = new Date(Date.parse(baseAt) - 3600e3).toISOString();
    const r2 = await D.freshBriefData(nowT, async () => ({ ipos: { [open.id]: { sub: { qib: 1.11 }, asOf: older } } }));
    ok(r2.ipos.find((i) => i.id === open.id).sub?.qib !== 1.11, "older live figure is ignored");
    const r3 = await D.freshBriefData(nowT, async () => { throw new Error("down"); });
    ok(r3.ipos.length === base.length, "live feed down → falls back to 30-min data");
  } else ok(true, "no open mainboard IPO in local data; merge test skipped");
}

// Market Demand watch (owner alert): dead tracker / stale step / IPO missing a value
{
  const now = new Date();
  const good = { at: now.toISOString(), sources: { a: { rows: 10 }, b: { rows: 5 } }, ipos: {} };
  const p1 = await D.marketDemandProblems(now, async () => good);
  ok(!p1.some((x) => /Tracker|last ran|could not be read/.test(x)), 'healthy trackers → no tracker problems: ' + JSON.stringify(p1.slice(0, 2)));
  const p2 = await D.marketDemandProblems(now, async () => ({ ...good, sources: { ...good.sources, ipoguru: { rows: 0, error: 'HTTP 403' } } }));
  ok(p2.some((x) => /Tracker "ipoguru" returned no rows: HTTP 403/.test(x)), 'dead tracker is reported');
  const p2b = await D.marketDemandProblems(now, async () => ({ ...good, sources: { ...good.sources, ipogyani: { rows: 0, emptyRuns: 1 } } }));
  ok(!p2b.some((x) => /ipogyani/.test(x)), 'one empty run (blip) is not reported');
  const p2c = await D.marketDemandProblems(now, async () => ({ ...good, sources: { ...good.sources, ipogyani: { rows: 0, emptyRuns: 2 } } }));
  ok(p2c.some((x) => /Tracker "ipogyani" returned no rows/.test(x)), '2 empty runs in a row are reported');
  const p3 = await D.marketDemandProblems(now, async () => ({ ...good, at: new Date(now - 3 * 3600e3).toISOString() }));
  ok(p3.some((x) => /last ran 180 min ago/.test(x)), 'stuck Market Demand step is reported');
  const p4 = await D.marketDemandProblems(now, async () => null);
  ok(p4.some((x) => /could not be read/.test(x)), 'missing report is reported');
  const { ipos: all } = await getIpos({ fresh: true });
  const lacking = all.filter((i) => i.type === 'Mainboard' && ['Open', 'Closed'].includes(i.status) && !(i.listing && i.listing <= now.toISOString().slice(0, 10)) && !i.marketDemand);
  ok(p1.filter((x) => /has no Market Demand/.test(x)).length === lacking.length, `IPOs without Market Demand reported (${lacking.length})`);
}

// Email content
const now = new Date("2026-12-18T14:05:00+05:30");
const d = buildDigest({ ipos, now, updatedAt: new Date().toISOString(), unsubscribeUrl: "https://x/unsub" });
ok(d && d.counts.open > 0, `brief built (${d?.counts.open} open)`);
ok(/3 PM IPO brief/.test(d.subject), "subject: " + d.subject);
ok(d.html.includes("3 PM IPO BRIEF") && !/[24] PM (IPO )?brief/i.test(d.html + d.text), "labelled 3 PM, no 2 PM / 4 PM left");
ok(d.html.includes("https://x/unsub") && d.text.includes("https://x/unsub"), "stop link in html and text");
ok(d.html.includes("/100") && d.html.includes("Investor demand") && d.html.includes("QIB demand"), "score and tests shown");
ok(!/\bGMP\b|grey market/i.test(d.html + d.text), "never says GMP / grey market");
const smeNames = ipos.filter((i) => i.type === "SME").map((i) => i.company || i.name);
ok(!smeNames.some((n) => d.html.includes(n)) && !/>SME</.test(d.html), "no SME IPOs anywhere in the brief");
const onlySme = ipos.map((i) => (i.status === "Open" && i.type === "Mainboard" ? { ...i, status: "Closed" } : i));
ok(buildDigest({ ipos: onlySme, now }) === null, "only SME IPOs open → no email");
ok(!/telegram/i.test(d.html + d.text), "no Telegram mention");
ok(!/est\.? listing gain/i.test(d.html), "no est. listing gain");
ok(!/(\d+) of \1 sources|agree/i.test(d.html.replace(/agreements?/g, "")), "no source-agreement counts");
ok(/not investment advice/i.test(d.html), "disclaimer present");
const noneOpen = ipos.map((i) => ({ ...i, status: i.status === "Open" ? "Closed" : i.status }));
ok(buildDigest({ ipos: noneOpen, now }) === null, "nothing open → no email");
const closing = ipos.map((i) => (i.status === "Open" ? { ...i, close: "2026-12-18" } : i));
const dc = buildDigest({ ipos: closing, now });
ok(/closes today/.test(dc.subject) && dc.html.includes("Closes today, 5 PM"), "closing-today IPOs lead: " + dc.subject);

// Recipients + unsubscribe
await S.grantAccess({ uid: "m1", email: "Member@Example.com", planId: "monthly", paymentId: "pay_x1", orderId: "o1", amount: 89900, currency: "INR" });
await S.grantAccess({ uid: "m2", email: "gone@example.com", planId: "monthly", paymentId: "pay_x2", orderId: "o2", amount: 89900, currency: "INR" });
const rec2 = await S.getAccess("m2"); rec2.until = new Date(Date.now() - 1000).toISOString();
await (await import("../api/_lib/kv.js")).kvSetJson("cc:sub:m2", rec2);
let to = await D.recipients();
ok(to.includes("member@example.com") && to.includes("owner@example.com") && !to.includes("gone@example.com"), "active members + owner; expired members left out");
const res = () => { const r = { code: 0, body: null, headers: {}, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; }, send(b) { r.body = b; return r; }, setHeader(k, v) { r.headers[k] = v; } }; return r; };
let r = res();
await D.default({ method: "GET", query: { action: "unsubscribe", e: "member@example.com", t: "0".repeat(32) }, headers: {} }, r);
ok(/not valid/.test(r.body) && (await D.recipients()).includes("member@example.com"), "forged stop link rejected");
r = res();
await D.default({ method: "GET", query: { action: "unsubscribe", e: "member@example.com", t: D.unsubToken("member@example.com") }, headers: {} }, r);
to = await D.recipients();
ok(/stopped/.test(r.body) && !to.includes("member@example.com"), "valid stop link removes the member");
r = res();
await D.default({ method: "GET", query: { action: "resubscribe", e: "member@example.com", t: D.unsubToken("member@example.com") }, headers: {} }, r);
ok((await D.recipients()).includes("member@example.com"), "turn back on works");

// Run: outside the window → nothing; inside without mail → key released
r = res();
await D.default({ method: "POST", query: {}, headers: {} }, r);
const inWin = D.inSendWindow();
ok(r.code === 200 && (inWin ? true : /outside/.test(r.body.skipped)), "run outside the window does nothing: " + JSON.stringify(r.body));
process.env.CRON_SECRET = "s3cret";
r = res();
await D.default({ method: "POST", query: {}, headers: {} }, r);
ok(r.code === 401, "with CRON_SECRET set, a run without it is refused");
delete process.env.CRON_SECRET;
ok((await kvGetJson("cc:members")).length === 2, "member index records paying uids once");

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll digest checks passed");
process.exit(failed ? 1 : 0);
