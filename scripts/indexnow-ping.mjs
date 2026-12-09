/**
 * Tell search engines (Bing, Yandex, Seznam, Naver… via IndexNow) which pages
 * changed, and keep a per-URL "last changed" date that generate-seo.mjs puts
 * in sitemap.xml <lastmod> so Google re-crawls the right pages too.
 *
 * A page counts as changed when its title, description or key facts change —
 * e.g. an IPO page flipping to "Allotment Status" on close day, new dates,
 * a new Market Demand figure, or a new IPO appearing.
 *
 * State: data/seo/page-state.json  { url: { hash, changed: "YYYY-MM-DD" } }
 * Run by the data workflow before it commits. Never fails the workflow.
 *
 *   node scripts/indexnow-ping.mjs            # update state + ping
 *   node scripts/indexnow-ping.mjs --dry-run  # show what would be sent
 */
import { readFile, writeFile, mkdir } from "fs/promises";
import { createHash } from "crypto";
import path from "path";
import { fileURLToPath } from "url";
import {
  getSiteUrl,
  absoluteUrl,
  buildIpoMeta,
  buildSectionMeta,
  SECTION_META,
  SITEMAP_SECTION_PATHS,
  ipoPath,
  isIpoVisible,
  istTodayYmd,
} from "../src/seo.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const STATE_PATH = path.join(ROOT, "data", "seo", "page-state.json");
const SITE_URL = getSiteUrl(process.env.VITE_SITE_URL);
const HOST = new URL(SITE_URL).host;
// Public by design: IndexNow verifies ownership by fetching /<key>.txt.
const INDEXNOW_KEY = "21cb12b08fd36fa07c50e7671f1d6190";
const DRY = process.argv.includes("--dry-run");

const hash = (v) => createHash("sha1").update(JSON.stringify(v)).digest("hex").slice(0, 16);

function pageFingerprints(ipos) {
  const pages = {};
  for (const [tabId, section] of Object.entries(SECTION_META)) {
    if (!SITEMAP_SECTION_PATHS.includes(section.path)) continue; // same pages as sitemap.xml
    const m = buildSectionMeta(tabId, SITE_URL);
    pages[absoluteUrl(section.path, SITE_URL)] = hash([m.title, m.description]);
  }
  for (const ipo of ipos) {
    if (!ipo?.id) continue;
    const m = buildIpoMeta(ipo, SITE_URL);
    pages[absoluteUrl(ipoPath(ipo.id), SITE_URL)] = hash([
      m.title, m.description, ipo.status, ipo.open, ipo.close, ipo.allotment, ipo.listing,
      ipo.priceMin, ipo.priceMax, ipo.lot, ipo.registrar, ipo.gmp, ipo.issueSize,
    ]);
  }
  return pages;
}

async function main() {
  const ipos = JSON.parse(await readFile(path.join(ROOT, "public", "ipos.json"), "utf-8")).filter((i) => isIpoVisible(i));
  let state = {};
  try { state = JSON.parse(await readFile(STATE_PATH, "utf-8")); } catch { /* first run */ }

  const today = istTodayYmd();
  const now = pageFingerprints(ipos);
  const changed = [];
  const next = {};
  for (const [url, h] of Object.entries(now)) {
    const prev = state[url];
    if (!prev || prev.hash !== h) {
      changed.push(url);
      next[url] = { hash: h, changed: today };
    } else {
      next[url] = prev;
    }
  }
  // URLs no longer shown are dropped from state (and from the sitemap).
  console.log(`[indexnow] ${Object.keys(now).length} pages, ${changed.length} changed`);

  if (!DRY) {
    await mkdir(path.dirname(STATE_PATH), { recursive: true });
    const sorted = Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b)));
    await writeFile(STATE_PATH, JSON.stringify(sorted, null, 2) + "\n", "utf-8");
  }
  if (!changed.length) return;
  if (DRY) { changed.forEach((u) => console.log("  would send", u)); return; }

  try {
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host: HOST,
        key: INDEXNOW_KEY,
        keyLocation: `${SITE_URL}/${INDEXNOW_KEY}.txt`,
        urlList: changed.slice(0, 10000),
      }),
      signal: AbortSignal.timeout(20000),
    });
    // 200/202 = accepted. 422/403 usually mean the key file isn't live yet.
    console.log(`[indexnow] submitted ${changed.length} URL(s): HTTP ${res.status}`);
    if (res.status >= 400) console.log(`::warning title=IndexNow::HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  } catch (e) {
    console.log(`::warning title=IndexNow::${e.message}`);
  }
}

main().catch((e) => { console.log(`::warning title=IndexNow::${e.message}`); });
