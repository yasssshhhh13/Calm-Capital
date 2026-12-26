/**
 * IPO data for the /app/ interface.
 *
 * Same sources and rules as the website (App.jsx getLiveIPOS):
 *   /ipos.json (baseline) + /live-data.json (bot overlay)
 *   + /api/refresh?action=live-sub (fast subscription, only when newer)
 *   + /financials.json (verified offer-document financials)
 * merged with ipoCore.mergeIpos (the documented equivalent of getLiveIPOS:
 * live IST status, verified financials only, fresh Market Demand only, no GMP)
 * and filtered with seo.isIpoVisible (upcoming ≤30 days, open, closed,
 * listed ≤7 days). No calculation here differs from the website.
 */
import { mergeIpos } from "../../ipoCore.js";
import { isIpoVisible, displayIpoName } from "../../seo.js";

const STATUS_ORDER = ["Open", "Upcoming", "Closed", "Listed"];

async function getJson(url, timeout = 30000) {
  const ctrl = typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(timeout) : undefined;
  const res = await fetch(url, { cache: "no-cache", signal: ctrl });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.json();
}

/** Mirrors App.jsx fetchLiveData(): an empty/seed overlay is "not synced". */
function validOverlay(json) {
  if (!json || typeof json.ipos !== "object" || !json.ipos) return null;
  if (!json.updatedAt || Object.keys(json.ipos).length === 0) return null;
  const hasRealData = Object.values(json.ipos).some((p) => p && ((p.sub && typeof p.sub === "object" && Object.values(p.sub).some((v) => typeof v === "number")) || typeof p.status === "string" || typeof p.open === "string"));
  return hasRealData ? json : null;
}

/** Mirrors App.jsx applyFastSub(): newer fast subscription wins over the bot. */
function applyFastSub(overlay, fast) {
  const byId = { ...(overlay?.ipos || {}) };
  const botAt = Date.parse(overlay?.updatedAt || "") || 0;
  for (const [id, f] of Object.entries(fast?.ipos || {})) {
    const t = Date.parse(f?.asOf || "");
    if (!f?.sub || !Number.isFinite(t) || t <= botAt) continue;
    const patch = byId[id] || {};
    byId[id] = { ...patch, sub: { ...(patch.sub || {}), ...f.sub }, subAsOf: f.asOf };
  }
  return byId;
}

export async function loadIpoData() {
  const finUrl = `/financials.json?t=${Math.floor(Date.now() / 600000)}`;
  const [base, live, fast, fin] = await Promise.allSettled([
    getJson("/ipos.json"),
    getJson("/live-data.json"),
    getJson("/api/refresh?action=live-sub", 15000),
    getJson(finUrl),
  ]);
  if (base.status !== "fulfilled" || !Array.isArray(base.value) || !base.value.length) {
    throw new Error("IPO data unavailable");
  }
  const overlay = live.status === "fulfilled" ? validOverlay(live.value) : null;
  const fastSub = fast.status === "fulfilled" && fast.value && typeof fast.value.ipos === "object" ? fast.value : null;
  const finDocs = fin.status === "fulfilled" && fin.value?.items && typeof fin.value.items === "object" ? fin.value.items : {};
  const now = new Date();
  const merged = mergeIpos({ base: base.value, overlay: applyFastSub(overlay, fastSub), finDocs, now });
  const visible = merged
    .filter((ipo) => isIpoVisible(ipo, now))
    .map((ipo) => ({ ...ipo, displayName: displayIpoName(ipo) }));
  return {
    ipos: sortIpos(visible),
    // Website shows the bot's updatedAt as "data as of".
    updatedAt: overlay?.updatedAt || null,
    fastAt: fastSub?.at || null,
    loadedAt: Date.now(),
  };
}

const ymd = (s) => (s ? String(s).slice(0, 10) : "");
export function sortIpos(list) {
  return [...list].sort((a, b) =>
    STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) ||
    (a.status === "Listed" || a.status === "Closed"
      ? ymd(b.listing || b.close).localeCompare(ymd(a.listing || a.close))
      : ymd(a.open || "9999").localeCompare(ymd(b.open || "9999"))));
}

export { STATUS_ORDER };
