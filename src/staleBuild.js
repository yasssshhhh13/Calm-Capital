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

/** Wrap a dynamic import so a stale-build failure reloads into the new version. */
export function importWithReload(loader) {
  return () => loader().catch((err) => {
    if (isStaleBuildError(err) && reloadForNewVersion()) {
      return new Promise(() => {}); // keep the loading state while the page reloads
    }
    throw err;
  });
}
