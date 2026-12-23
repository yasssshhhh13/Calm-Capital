// A tab opened on an older version of the site still references that
// version's code-split file names (e.g. the Forex desk). After a new deploy
// those files no longer exist, so loading that part of the app fails with
//   Chrome:  "Failed to fetch dynamically imported module"
//   Safari:  "Importing a module script failed."
// The cure is to load the new version: refresh the cached page, then reload.

const KEY = "cc_stale_build_reloads";
const WINDOW_MS = 120000; // at most MAX_TRIES reloads per 2 minutes (no loops)
const MAX_TRIES = 2;

export function isStaleBuildError(err) {
  const msg = String(err?.message || err || "");
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk [\w-]+ failed|Loading CSS chunk|is not a valid JavaScript MIME type|Expected a JavaScript-or-Wasm module script|Unable to preload CSS/i.test(msg);
}

function recentReloads() {
  try {
    const list = JSON.parse(sessionStorage.getItem(KEY) || "[]");
    return Array.isArray(list) ? list.filter((t) => Date.now() - t < WINDOW_MS) : [];
  } catch {
    return [];
  }
}

/** Fetch the page fresh (bypassing any cached copy) and reload into it. */
export function hardReload() {
  const go = () => window.location.reload();
  try {
    fetch(window.location.pathname, { cache: "reload", credentials: "same-origin" }).then(go, go);
    setTimeout(go, 2500); // never hang if the fetch stalls
  } catch {
    go();
  }
}

/** Reload into the new version unless we already tried twice recently. Returns true if reloading. */
let memReloads = []; // fallback cap when sessionStorage is blocked

export function reloadForNewVersion() {
  // Offline, a module load fails with the same message; reloading would just
  // land the user on the browser's offline page.
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  const list = recentReloads();
  memReloads = memReloads.filter((t) => Date.now() - t < WINDOW_MS);
  if (list.length >= MAX_TRIES || memReloads.length >= MAX_TRIES) return false;
  memReloads.push(Date.now());
  try { sessionStorage.setItem(KEY, JSON.stringify([...list, Date.now()])); } catch { /* storage blocked */ }
  hardReload();
  return true;
}

/**
 * Phone tabs stay open for days and keep polling fresh data with OLD code; when the
 * data format moves on, that old code can hide things (all Market Demand vanished
 * for such tabs on 23 Dec 2026). When the tab becomes visible again, and every 10
 * minutes, compare our entry script with the one the live index.html points to; if
 * it changed, reload (not while the user is typing; at most twice per 2 minutes).
 */
export function startVersionWatch() {
  if (typeof document === "undefined") return;
  const entry = (html) => (String(html).match(/\/assets\/index-[A-Za-z0-9_-]+\.js/) || [])[0] || null;
  const mine = [...document.querySelectorAll("script[src]")].map((s) => entry(s.getAttribute("src") || "")).find(Boolean);
  if (!mine) return; // dev server: no hashed entry
  let busy = false;
  const check = async () => {
    if (busy || document.hidden || (typeof navigator !== "undefined" && navigator.onLine === false)) return;
    const el = document.activeElement;
    if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return;
    busy = true;
    try {
      const r = await fetch(`/?v=${Date.now()}`, { cache: "no-store", credentials: "same-origin" });
      const live = r.ok ? entry(await r.text()) : null;
      if (live && live !== mine) reloadForNewVersion();
    } catch { /* offline / blocked: try again later */ } finally { busy = false; }
  };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
  setInterval(check, 10 * 60 * 1000);
}

/** Wrap a dynamic import so a stale-build failure reloads into the new version. */
export function importWithReload(loader) {
  return () => loader().catch((err) => {
    if (isStaleBuildError(err) && reloadForNewVersion()) {
      return new Promise(() => {}); // keep the loading state while the page reloads
    }
    throw err;
  });
}
