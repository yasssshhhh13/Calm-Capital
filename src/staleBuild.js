// A new version of the site is deployed every time data or code changes. A tab
// opened on an older version still references the old code-split file names
// (e.g. the Forex desk chunk), which no longer exist, so loading that part of
// the app fails. The cure is simply to load the new version: reload once.

const KEY = "cc_stale_build_reload_at";

export function isStaleBuildError(err) {
  const msg = String(err?.message || err || "");
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk [\w-]+ failed|is not a valid JavaScript MIME type|Expected a JavaScript-or-Wasm module script/i.test(msg);
}

/** Reload the page once per minute at most (prevents a reload loop). Returns true if reloading. */
export function reloadForNewVersion() {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < 60000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch { /* storage blocked: still reload once */ }
  window.location.reload();
  return true;
}

/** Wrap a dynamic import so a stale-build failure reloads into the new version. */
export function importWithReload(loader) {
  return () => loader().catch((err) => {
    if (isStaleBuildError(err) && reloadForNewVersion()) {
      return new Promise(() => {}); // keep Suspense showing while the page reloads
    }
    throw err;
  });
}
