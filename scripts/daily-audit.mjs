/**
 * Daily full audit of calmcapital.space: what users actually see, every number
 * behind it, every API, and every automation that keeps it fresh.
 *
 *   node scripts/daily-audit.mjs            full audit (needs Playwright + Chromium)
 *   node scripts/daily-audit.mjs --no-browser   skip the rendered-page checks
 *
 * FAIL = something is wrong on the live site or a job is broken (exit 1, so
 * GitHub emails the owner). WARN = worth a look, not broken.
 * Writes a Markdown report to audit-report.md and the GitHub step summary.
 *
 * Sections
 *  1. Pages & SEO        every section URL + every visible IPO page answers 200
 *  2. Rendered pages     desktop + mobile: no crashes, no NaN/undefined/"GMP", no sideways scroll
 *  3. IPO data           each visible IPO: dates, status, price band, lot, issue size,
 *                        subscription, score, financials, listing price, anchor book, allotment basis
 *  4. Premium            prices/codes, members-only APIs locked, no Premium data in public files
 *  5. APIs & security    auth required where it must be, webhooks signed, methods enforced
 *  6. Automation         data bot running & succeeding, site deploy current, data fresh,
 *                        KV + Gmail login healthy, 3 PM brief sent on bidding days
 *  7. Test suites        every scripts/test-*.mjs + the data quality gate
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { mergeIpos, liveStatus, calculateCalmCapitalScore, validateFinancials, isSameCompanyName, validMarketDemand } from "../src/ipoCore.js";
import { isIpoVisible, istTodayYmd, SITEMAP_SECTION_PATHS } from "../src/seo.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = process.env.AUDIT_SITE || "https://calmcapital.space";
const REPO = process.env.GITHUB_REPOSITORY || "yasssshhhh13/Calm-Capital";
const GH_TOKEN = process.env.GITHUB_TOKEN || "";
const NO_BROWSER = process.argv.includes("--no-browser");
const NOW = new Date();
const TODAY = istTodayYmd(NOW);

// ── result collection ───────────────────────────────────────────────────────
const results = [];
let section = "";
const sec = (name) => { section = name; console.log(`\n== ${name} ==`); };
const pass = (msg) => { results.push({ section, level: "pass", msg }); console.log(`  PASS  ${msg}`); };
const fail = (msg) => { results.push({ section, level: "fail", msg }); console.log(`  FAIL  ${msg}`); };
const warn = (msg) => { results.push({ section, level: "warn", msg }); console.log(`  WARN  ${msg}`); };
const check = (ok, msg, level = "fail") => (ok ? pass(msg) : level === "warn" ? warn(msg) : fail(msg));
/** Collects per-item problems and reports one line per rule. */
function rule(name, problems, { level = "fail", max = 6 } = {}) {
  if (!problems.length) return pass(name);
  const shown = problems.slice(0, max).join("; ");
  (level === "warn" ? warn : fail)(`${name}: ${problems.length} issue(s): ${shown}${problems.length > max ? " …" : ""}`);
}

async function get(url, opts = {}) {
  const r = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(opts.timeout || 20000), ...opts });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, text, json, headers: r.headers };
}
/** One retry for network blips, so a single dropped request isn't reported as a broken page. */
const getRetry = (url, opts) => get(url, opts).catch(() => new Promise((r) => setTimeout(r, 3000)).then(() => get(url, opts)));
const bust = () => `t=${Date.now()}`;
const ymd = (v) => (v && /^\d{4}-\d{2}-\d{2}/.test(String(v)) ? String(v).slice(0, 10) : null);
const addDays = (d, k) => new Date(Date.parse(`${d}T00:00:00Z`) + k * 86400000).toISOString().slice(0, 10);
const fin = (v) => typeof v === "number" && Number.isFinite(v);
const minsAgo = (iso) => (Date.now() - Date.parse(iso)) / 60000;

// ── data loaded once ────────────────────────────────────────────────────────
let raw = [], live = {}, finDoc = { items: {} }, merged = [], visible = [];

async function loadData() {
  const [a, b, c] = await Promise.all([get(`${SITE}/ipos.json?${bust()}`), get(`${SITE}/live-data.json?${bust()}`), get(`${SITE}/financials.json?${bust()}`)]);
  raw = Array.isArray(a.json) ? a.json : [];
  live = b.json || {};
  finDoc = c.json || { items: {} };
  const quiet = console.warn; console.warn = () => {};
  try { merged = mergeIpos({ base: raw, overlay: live.ipos || {}, finDocs: finDoc.items || {}, now: NOW }); } finally { console.warn = quiet; }
  visible = merged.filter((i) => isIpoVisible(i, NOW));
}

// ── 1. Pages & SEO ──────────────────────────────────────────────────────────
async function pages() {
  sec("1. Pages & SEO");
  const paths = [...new Set([...SITEMAP_SECTION_PATHS, "/premium", "/creator", "/allotment-status", "/watchlist", "/demat"])];
  const bad = [];
  for (const p of paths) {
    const r = await getRetry(`${SITE}${p}`).catch((e) => ({ status: e.message }));
    if (r.status !== 200 || !/<div id="root"/.test(r.text || "")) bad.push(`${p} → ${r.status}`);
  }
  rule(`All ${paths.length} section pages load`, bad);

  const badIpo = [];
  for (const i of visible) {
    const r = await getRetry(`${SITE}/ipo/${encodeURIComponent(i.id)}`).catch((e) => ({ status: e.message }));
    if (r.status !== 200) badIpo.push(`${i.id} → ${r.status}`);
  }
  rule(`All ${visible.length} visible IPO pages load`, badIpo);

  const sm = await get(`${SITE}/sitemap.xml`);
  const locs = (sm.text.match(/<loc>[^<]+<\/loc>/g) || []).length;
  check(sm.status === 200 && locs > 10, `sitemap.xml served (${locs} URLs)`);
  const missing = visible.filter((i) => !sm.text.includes(`/ipo/${i.id}<`)).map((i) => i.id);
  rule("Every visible IPO is in the sitemap", missing, { level: "warn" });
  const rb = await get(`${SITE}/robots.txt`);
  check(rb.status === 200 && /Sitemap:/.test(rb.text) && /Disallow: \/api\//.test(rb.text), "robots.txt points to sitemap and blocks /api/");
}

// ── 2. Rendered pages ───────────────────────────────────────────────────────
async function rendered() {
  sec("2. Rendered pages (desktop + mobile)");
  if (NO_BROWSER) return warn("Skipped (--no-browser)");
  let chromium;
  try { ({ chromium } = await import(pathToFileURL(path.join(ROOT, "node_modules/playwright/index.mjs")).href)); }
  catch { return fail("Playwright not installed, rendered pages not checked"); }
  const browser = await chromium.launch();
  const sample = [
    ...visible.filter((i) => i.type === "Mainboard" && i.status === "Open").slice(0, 2),
    ...visible.filter((i) => i.type === "Mainboard" && i.status !== "Open").slice(0, 2),
    ...visible.filter((i) => i.type === "SME").slice(0, 1),
  ].map((i) => `/ipo/${i.id}`);
  const routes = ["/", "/premium", "/market-demand", "/compare", "/open", "/listed", "/allotment", "/calculator", "/creator", "/forex", ...sample];
  const BAD_TEXT = /\bNaN\b|\bundefined\b|\bInfinity\b|\[object Object\]|₹\s*null/;
  const problems = { crash: [], text: [], gmp: [], overflow: [], empty: [] };
  for (const [vn, vp, mobile] of [["desktop", { width: 1400, height: 900 }, false], ["mobile", { width: 390, height: 844 }, true]]) {
    const ctx = await browser.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile });
    for (const route of routes) {
      const p = await ctx.newPage();
      const errs = [];
      p.on("pageerror", (e) => errs.push(e.message.slice(0, 80)));
      try {
        // One retry: a single slow response shouldn't count as a broken page.
        await p.goto(`${SITE}${route}`, { waitUntil: "domcontentloaded", timeout: 45000 })
          .catch(() => p.goto(`${SITE}${route}`, { waitUntil: "domcontentloaded", timeout: 60000 }));
        await p.waitForTimeout(5000);
        const t = await p.evaluate(() => document.body.innerText);
        const tag = `${route} (${vn})`;
        if (errs.length) problems.crash.push(`${tag}: ${errs[0]}`);
        const m = t.match(BAD_TEXT);
        if (m) problems.text.push(`${tag}: "${t.slice(Math.max(0, m.index - 30), m.index + 20).replace(/\s+/g, " ")}"`);
        if (/\bGMP\b/i.test(t)) problems.gmp.push(tag);
        if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)) problems.overflow.push(tag);
        if (t.trim().length < 200) problems.empty.push(tag);
      } catch (e) {
        problems.crash.push(`${route} (${vn}): ${e.message.slice(0, 60)}`);
      }
      await p.close();
    }
    await ctx.close();
  }
  await browser.close();
  rule(`No page crashes or script errors (${routes.length} pages × 2 sizes)`, problems.crash);
  rule("No broken numbers on screen (NaN / undefined / Infinity / null)", problems.text);
  rule('The word "GMP" never appears', problems.gmp);
  rule("No sideways scrolling", problems.overflow, { level: "warn" });
  rule("No blank pages", problems.empty);
}

// ── 3. IPO data ─────────────────────────────────────────────────────────────
function ipoData() {
  sec("3. IPO data (every visible IPO, every number)");
  check(raw.length > 0, `ipos.json has ${raw.length} IPOs`);
  const ids = raw.map((i) => i.id);
  rule("IPO ids are unique", ids.filter((id, k) => ids.indexOf(id) !== k));
  check(visible.length > 0, `${visible.length} IPOs visible (${visible.filter((i) => i.type === "Mainboard").length} mainboard)`);

  const P = { fields: [], dates: [], order: [], status: [], price: [], lot: [], issue: [], parts: [], sub: [], subMissing: [], score: [], fin: [], finNums: [], listed: [], md: [], dup: [], anchor: [], boa: [] };
  for (const i of visible) {
    const id = i.id;
    if (!id || !(i.company || i.name) || !["Mainboard", "SME"].includes(i.type)) P.fields.push(id || "(no id)");
    const d = { open: i.open, close: i.close, allotment: i.allotment, listing: i.listing };
    for (const [k, v] of Object.entries(d)) if (v != null && v !== "" && !ymd(v)) P.dates.push(`${id}.${k}=${v}`);
    const seq = ["open", "close", "allotment", "listing"].map((k) => ymd(d[k]));
    for (let a = 0; a < seq.length; a++) for (let b = a + 1; b < seq.length; b++) if (seq[a] && seq[b] && seq[a] > seq[b]) P.order.push(`${id}: ${seq[a]} > ${seq[b]}`);
    if (i.status !== "Upcoming" && (!ymd(i.open) || !ymd(i.close))) P.dates.push(`${id}: ${i.status} without open/close dates`);

    // Status the stored file says vs what the dates say (allow the 30-min refresh lag).
    const rawRec = raw.find((r) => r.id === id);
    const expect = liveStatus(i, NOW);
    const expect90 = liveStatus(i, new Date(NOW.getTime() - 90 * 60000));
    if (rawRec && rawRec.status !== expect && rawRec.status !== expect90) P.status.push(`${id}: file says ${rawRec.status}, dates say ${expect}`);

    if (i.status !== "Upcoming" || i.priceMax) {
      if (!(fin(+i.priceMin) && fin(+i.priceMax) && +i.priceMin > 0 && +i.priceMin <= +i.priceMax)) P.price.push(`${id}: ₹${i.priceMin}-${i.priceMax}`);
      else if (+i.priceMax / +i.priceMin > 1.25) P.price.push(`${id}: band ₹${i.priceMin}-${i.priceMax} wider than 25%`);
      if (!(Number.isInteger(+i.lot) && +i.lot > 0)) P.lot.push(`${id}: lot ${i.lot}`);
    }
    const size = +i.issueSize, fr = +i.freshIssue || 0, ofs = +i.ofs || 0;
    if (i.status !== "Upcoming" && !(size > 0)) P.issue.push(`${id}: ${i.issueSize}`);
    // SME: Chittorgarh's "fresh issue" excludes the market-maker shares (≈5%), so fresh + OFS sits a little below the total.
    if (size > 0 && fr > 0 && ofs > 0) {
      const sum = fr + ofs;
      const okParts = i.type === "SME" ? sum <= size * 1.01 && sum >= size * 0.85 : Math.abs(sum - size) <= Math.max(1, size * 0.02);
      if (!okParts) P.parts.push(`${id}: fresh ${fr} + OFS ${ofs} vs issue ${size}`);
    }
    if (size > 0 && fr > size * 1.02) P.parts.push(`${id}: fresh ${fr} > issue ${size}`);

    const s = i.sub || {};
    for (const [k, v] of Object.entries(s)) if (v != null && typeof v !== "object" && (!fin(+v) || +v < 0)) P.sub.push(`${id}.sub.${k}=${v}`);
    if (i.type === "Mainboard" && ["Closed", "Listed"].includes(i.status) && !(+(s.total ?? s.overall) > 0)) P.subMissing.push(id);

    const sc = calculateCalmCapitalScore(i);
    if (!(fin(sc?.score) && sc.score >= 0 && sc.score <= 100)) P.score.push(`${id}: ${sc?.score}`);

    if (i.fin) {
      const quiet = console.warn; console.warn = () => {};
      let okFin; try { okFin = validateFinancials(i); } finally { console.warn = quiet; }
      if (!okFin && i.finMeta?.status === "Verified") P.fin.push(id);
      for (const k of ["revenue", "pat", "roe", "pe", "eps", "margin"]) if (i.fin[k] != null && !fin(i.fin[k])) P.finNums.push(`${id}.fin.${k}=${i.fin[k]}`);
    }
    if (i.status === "Listed" && i.type === "Mainboard" && !(+i.listedAt > 0)) P.listed.push(id);
    const md = validMarketDemand(i);
    if (md && typeof md === "object") for (const [k, v] of Object.entries(md)) if (typeof v === "number" && !fin(v)) P.md.push(`${id}.${k}`);

    if (i.anchor) {
      const a = i.anchor;
      if (i.type !== "Mainboard") P.anchor.push(`${id}: anchor on SME`);
      if (!(a.amountCr > 0 && a.count > 0 && a.price > 0 && a.shares > 0)) P.anchor.push(`${id}: missing figures`);
      else if (Math.abs((a.shares * a.price) / 1e7 - a.amountCr) > Math.max(0.02, a.amountCr * 0.001)) P.anchor.push(`${id}: shares × price ≠ ₹${a.amountCr} Cr`);
      if (a.price < +i.priceMin || a.price > +i.priceMax) P.anchor.push(`${id}: anchor price ₹${a.price} outside band`);
      if (a.lockEnd30) {
        if (a.allotment !== ymd(i.allotment)) P.anchor.push(`${id}: anchor allotment ${a.allotment} ≠ IPO allotment ${ymd(i.allotment)}`);
        if (a.lockEnd30 !== addDays(a.allotment, 30) || a.lockEnd90 !== addDays(a.allotment, 90)) P.anchor.push(`${id}: lock-in dates not allotment + 30/90`);
      }
      if (a.locked30 != null && a.locked30 + a.locked90 !== a.shares) P.anchor.push(`${id}: locked shares ≠ total`);
      if ("investors" in a) P.anchor.push(`${id}: investor names in public file`);
    }
    for (const [k, c] of Object.entries(i.allotmentBasis?.categories || {})) if (!(c.allottees <= c.applications)) P.boa.push(`${id}.${k}: ${c.allottees} allottees > ${c.applications} applications`);
  }
  for (let a = 0; a < visible.length; a++) for (let b = a + 1; b < visible.length; b++) {
    if (visible[a].type === visible[b].type && isSameCompanyName(visible[a].company || visible[a].name, visible[b].company || visible[b].name)) P.dup.push(`${visible[a].id} / ${visible[b].id}`);
  }

  rule("Every IPO has id, name and type", P.fields);
  rule("All dates are valid", P.dates);
  rule("Dates in order (open ≤ close ≤ allotment ≤ listing)", P.order);
  rule("Status matches the dates (Upcoming/Open/Closed/Listed)", P.status);
  rule("Price bands valid", P.price);
  rule("Lot sizes valid", P.lot);
  rule("Issue sizes present", P.issue);
  rule("Fresh issue + OFS = issue size", P.parts, { level: "warn" });
  rule("Subscription figures are valid numbers", P.sub);
  rule("Closed/listed mainboard IPOs have final subscription", P.subMissing, { level: "warn" });
  rule("CalmCapital Score computes (0–100) for every IPO", P.score);
  rule("Financials pass validation (P/E vs EPS, PAT ≤ revenue, ROE range)", P.fin, { level: "warn" });
  rule("Financial figures are valid numbers", P.finNums);
  rule("Listed mainboard IPOs have a listing price", P.listed);
  rule("Market Demand figures are valid numbers", P.md);
  rule("No duplicate IPOs", P.dup);
  rule("Anchor book figures add up (amount, price, lock-in dates, no names)", P.anchor);
  rule("Allotment basis: allottees ≤ applications", P.boa);

  const anchored = visible.filter((i) => i.type === "Mainboard" && i.status !== "Upcoming" && !i.anchor && !/invit|reit/i.test(`${i.id} ${i.name}`));
  rule("Open/closed/listed mainboard IPOs have an anchor book", anchored.map((i) => i.id), { level: "warn" });
}

// ── 4. Premium ──────────────────────────────────────────────────────────────
async function premium() {
  sec("4. Premium (prices, codes, locks)");
  const c = await get(`${SITE}/api/subscription?action=config&${bust()}`);
  check(c.status === 200 && Array.isArray(c.json?.plans), "Plan config loads");
  const pc = c.json?.publicCode;
  check(pc?.code === "CALMCAPITAL" && pc?.pcts?.monthly === 50 && pc?.pcts?.yearly === 60, `Public code CALMCAPITAL = 50% monthly / 60% yearly (got ${JSON.stringify(pc?.pcts)})`);
  const plans = c.json?.plans || [];
  const badPrice = plans.filter((p) => !(p.full > 0 && p.pub > 0 && p.pub <= p.full && (!p.withCode || p.withCode <= p.pub))).map((p) => p.id);
  rule("Prices: full ≥ CALMCAPITAL ≥ creator code", badPrice);
  if (c.json?.enabled === false) warn("Paywall is OFF (payments not live yet)");

  for (const [action, q] of [["similar", "&id=x"], ["anchors", "&id=x"], ["status", ""], ["admin", ""], ["creator", ""]]) {
    const r = await get(`${SITE}/api/subscription?action=${action}${q}`);
    check(r.status === 401, `${action}: needs sign-in (got ${r.status})`);
  }
  const iposText = JSON.stringify(raw);
  let names = [];
  try { const { ANCHOR_BOOKS } = await import(pathToFileURL(path.join(ROOT, "api/_lib/anchorBooks.js")).href); names = Object.values(ANCHOR_BOOKS).flatMap((b) => b.investors.map((r) => r.n)).filter((n) => n.length > 12); } catch { /* none yet */ }
  const leakedJson = names.filter((n) => iposText.includes(n));
  rule("Anchor investor names not in public ipos.json", leakedJson.slice(0, 3));

  const home = await get(`${SITE}/`);
  const js = (home.text.match(/assets\/index-[^"]+\.js/) || [])[0];
  if (js) {
    const bundle = (await get(`${SITE}/${js}`, { timeout: 30000 })).text;
    rule("Anchor investor names not in the site's code", names.filter((n) => bundle.includes(n)).slice(0, 3));
    check(!/ADMIN_EMAILS|RAZORPAY_KEY_SECRET|SMTP_PASS|sk_live|rzp_live_[A-Za-z0-9]{8,}:/.test(bundle), "No server secrets in the site's code");
  } else fail("Could not find the site's main script");
}

// ── 5. APIs & security ─────────────────────────────────────────────────────
async function apis() {
  sec("5. APIs & security");
  const cases = [
    ["GET", "/api/auth", null, 401, "PAN vault read needs sign-in"],
    ["POST", "/api/auth", {}, 401, "PAN vault write needs sign-in"],
    ["POST", "/api/send-welcome-email", { to: "x@example.com" }, 401, "Welcome email can't be sent by strangers (no open mail relay)"],
    ["POST", "/api/razorpay-webhook", {}, 401, "Payment webhook rejects unsigned calls"],
    ["GET", "/api/razorpay-webhook", null, 405, "Payment webhook accepts POST only"],
    ["GET", "/api/refresh", null, 405, "Refresh trigger accepts POST only"],
    ["POST", "/api/check-allotment", {}, 400, "Allotment check rejects empty requests"],
    ["GET", "/api/check-allotment", null, 200, "Allotment check online"],
    ["GET", "/api/premium-digest?action=preview", null, 401, "IPO brief preview needs sign-in"],
    ["GET", "/api/premium-digest?action=unsubscribe&e=a@b.c&t=bad", null, 200, "IPO brief unsubscribe rejects bad links"],
  ];
  for (const [m, u, body, want, label] of cases) {
    const r = await get(`${SITE}${u}`, { method: m, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined }).catch((e) => ({ status: e.message, text: "" }));
    const okExtra = u.includes("unsubscribe") ? /not valid/i.test(r.text) : true;
    check(r.status === want && okExtra, `${label} (${r.status})`);
  }
  const fx = await get(`${SITE}/api/forex-calendar`);
  check(fx.status === 200 && Array.isArray(fx.json) && fx.json.length > 0, `Forex calendar API returns events (${fx.json?.length || 0})`);
}

// ── 6. Automation & freshness ──────────────────────────────────────────────
async function automation() {
  sec("6. Automation & freshness");
  const age = live.updatedAt ? minsAgo(live.updatedAt) : Infinity;
  check(age < 90, `Live data refreshed ${Math.round(age)} min ago (should be ≤ 90)`);
  check(Array.isArray(live.errors) ? live.errors.length === 0 : true, `Last data refresh had no source errors${live.errors?.length ? `: ${JSON.stringify(live.errors).slice(0, 120)}` : ""}`, "warn");

  const fx = await get(`${SITE}/forex-news.json?${bust()}`);
  const latest = (fx.json || []).map((e) => Date.parse(e.date)).filter(Number.isFinite).sort((a, b) => b - a)[0];
  check(latest && (Date.now() - latest) / 86400000 < 8, `Forex calendar covers the current week (latest event ${latest ? new Date(latest).toISOString().slice(0, 10) : "none"})`);

  // GitHub: data bot runs and the site deploy.
  const gh = (u) => get(`https://api.github.com/repos/${REPO}${u}`, { headers: { Accept: "application/vnd.github+json", "User-Agent": "calmcapital-audit", ...(GH_TOKEN ? { Authorization: `Bearer ${GH_TOKEN}` } : {}) } });
  const runs = await gh(`/actions/workflows/update-ipo-data.yml/runs?per_page=100&created=>=${new Date(Date.now() - 86400000).toISOString().slice(0, 19)}`);
  if (runs.status === 200) {
    const done = (runs.json.workflow_runs || []).filter((r) => r.status === "completed");
    const ok = done.filter((r) => r.conclusion === "success").length;
    const bad = done.filter((r) => r.conclusion === "failure");
    check(ok >= 30, `Data bot: ${ok} successful runs in the last 24 h (expect ~48)`);
    check(bad.length <= 2, `Data bot: ${bad.length} failed runs in the last 24 h`, bad.length > 6 ? "fail" : "warn");
  } else warn(`Could not read GitHub runs (HTTP ${runs.status})`);
  const commits = await gh(`/commits?per_page=1&sha=main`);
  if (commits.status === 200) {
    const last = commits.json[0];
    const cAge = minsAgo(last.commit.committer.date);
    check(cAge < 120, `Last commit to main ${Math.round(cAge)} min ago`);
    // Deploy check: live ipos.json should match main once a commit is > 15 min old.
    const repoFile = await get(`https://raw.githubusercontent.com/${REPO}/main/public/ipos.json?${bust()}`);
    if (repoFile.status === 200 && cAge > 15) {
      const same = JSON.stringify(repoFile.json) === JSON.stringify(raw);
      check(same, same ? "Site serves the latest data from main (deploys working)" : "Site data differs from main for > 15 min (deploy stuck?)");
    }
  } else warn(`Could not read GitHub commits (HTTP ${commits.status})`);

  // Market Demand trackers: catch a tracker that went dead (blocked / redesigned)
  // before IPOs lose their Market Demand and Est. Profit (IPO Guru, 23 Dec 2026).
  const mdDbg = await get(`https://raw.githubusercontent.com/${REPO}/main/data/market-demand-debug.json?${bust()}`);
  if (mdDbg.status === 200 && mdDbg.json?.at) {
    const d = mdDbg.json;
    check(minsAgo(d.at) < 180, `Market Demand step ran ${Math.round(minsAgo(d.at))} min ago`);
    const srcs = Object.entries(d.sources || {});
    const dead = srcs.filter(([, v]) => !(v.rows > 0)).map(([k, v]) => `${k}${v.error ? ` (${String(v.error).slice(0, 60)})` : ""}`);
    check(srcs.length > 0 && !dead.length, `Market Demand trackers responding: ${srcs.length - dead.length}/${srcs.length}${dead.length ? `; not working: ${dead.join(", ")}` : ""}`, srcs.length - dead.length < 3 ? "fail" : "warn");
    // Every open / not-yet-listed mainboard IPO shown on the site should carry Market Demand.
    const missing = merged.filter((i) => i.type === "Mainboard" && ["Open", "Closed"].includes(i.status) && !(i.listing && ymd(i.listing) <= TODAY) && !validMarketDemand(i))
      .map((i) => `${i.id} [${(d.ipos?.[i.id]?.quotes || []).map((x) => `${x.source}=${x.gmp}`).join(", ") || "no quotes"}]`);
    check(!missing.length, missing.length ? `Open/closed mainboard IPOs without Market Demand / Est. Profit: ${missing.join("; ")}` : "Every open/closed mainboard IPO shows Market Demand and Est. Profit", "warn");
  } else warn(`Could not read Market Demand debug report (HTTP ${mdDbg.status})`);

  const h = await get(`${SITE}/api/premium-digest?action=health&${bust()}`);
  if (h.status !== 200 || !h.json) return fail(`Health endpoint failed (HTTP ${h.status})`);
  check(h.json.kv?.configured && h.json.kv?.ok, `Database (KV) reachable${h.json.kv?.error ? `: ${h.json.kv.error}` : ""}`);
  check(h.json.mail?.ok, `Email login works (${h.json.mail?.provider || "none"}${h.json.mail?.error ? `: ${h.json.mail.error}` : ""})`);

  // IPO brief: on the last weekday, if a mainboard IPO was open, the 3 PM brief
  // must have been sent (it was a 2 PM send before 24 Dec 2026).
  let day = TODAY; const ist = new Date(NOW.getTime() + 5.5 * 3600000);
  const afterSlots = ist.getUTCHours() * 60 + ist.getUTCMinutes() >= 17 * 60;
  if (!afterSlots) day = addDays(day, -1);
  while ([0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay())) day = addDays(day, -1);
  const wasOpen = merged.some((i) => i.type === "Mainboard" && ymd(i.open) && ymd(i.close) && ymd(i.open) <= day && day <= ymd(i.close));
  const entries = (h.json.digest || []).filter((d) => d.day === day);
  if (day < "2026-12-21") pass(`IPO brief: first scheduled send is Mon 21 Dec 2026 (went live after the 18 Dec window)`);
  else if (!wasOpen) pass(`IPO briefs: no mainboard IPO open on ${day}, nothing due`);
  else if (day < "2026-12-24") check(entries.some((e) => e.ok), `IPO brief sent on ${day} (mainboard IPO open that day)${entries.length ? "" : ": no send recorded"}`);
  else {
    const e = entries.find((x) => x.slot === "3pm");
    check(e?.ok, `3 PM brief sent on ${day} (mainboard IPO open that day)${e ? "" : ": no send recorded"}`);
  }
}

// ── 7. Test suites ──────────────────────────────────────────────────────────
function suites() {
  sec("7. Test suites");
  const files = fs.readdirSync(path.join(ROOT, "scripts")).filter((f) => /^test-.*\.mjs$/.test(f) && !/live/.test(f));
  for (const f of [...files, "monthly-system-audit.mjs"]) {
    const r = spawnSync(process.execPath, [path.join("scripts", f)], { cwd: ROOT, encoding: "utf8", timeout: 180000 });
    const tail = `${r.stdout || ""}${r.stderr || ""}`.trim().split("\n").filter((l) => /FAIL/.test(l)).slice(0, 2).join(" | ");
    check(r.status === 0, `${f}${r.status === 0 ? "" : `: ${tail || `exit ${r.status}`}`}`);
  }
}

// ── report ──────────────────────────────────────────────────────────────────
function report() {
  const f = results.filter((r) => r.level === "fail"), w = results.filter((r) => r.level === "warn"), p = results.filter((r) => r.level === "pass");
  const icon = { fail: "❌", warn: "⚠️", pass: "✅" };
  const lines = [`# Calm Capital daily audit, ${TODAY}`, "", `**${f.length ? `${f.length} problem(s)` : "All good"}** · ${p.length} passed · ${w.length} warning(s) · ${f.length} failed`, ""];
  for (const s of [...new Set(results.map((r) => r.section))]) {
    lines.push(`## ${s}`);
    for (const r of results.filter((x) => x.section === s)) lines.push(`- ${icon[r.level]} ${r.msg}`);
    lines.push("");
  }
  const md = lines.join("\n");
  fs.writeFileSync(path.join(ROOT, "audit-report.md"), md);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
  console.log(`\nAUDIT: ${p.length} passed, ${w.length} warnings, ${f.length} failed`);
  return f.length;
}

async function main() {
  try { await loadData(); } catch (e) { sec("0. Data"); fail(`Could not load site data: ${e.message}`); }
  for (const step of [pages, rendered, ipoData, premium, apis, automation, suites]) {
    try { await step(); } catch (e) { fail(`${step.name} crashed: ${e.message}`); }
  }
  process.exit(report() ? 1 : 0);
}
main();
