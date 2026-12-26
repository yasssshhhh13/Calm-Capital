import { useCallback, useEffect, useRef, useState } from "react";
import { loadIpoData } from "../services/ipoData.js";

const CACHE = "ccm_ipo_cache_v1";
const readCache = () => {
  try {
    const c = JSON.parse(sessionStorage.getItem(CACHE) || "null");
    return c && Array.isArray(c.ipos) ? c : null;
  } catch { return null; }
};

/** Live IPO data with the website's cadence: refresh every 60 s while the
 *  app is visible, on focus and when the connection returns. Read-only:
 *  never calls POST /api/refresh (that starts the production scraper). */
export function useIpoData() {
  const cached = useRef(readCache());
  const [state, setState] = useState(() => ({
    ipos: cached.current?.ipos || [],
    updatedAt: cached.current?.updatedAt || null,
    loadedAt: cached.current?.loadedAt || null,
    loading: true,
    error: null,
    ready: !!cached.current,
  }));
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setState((s) => ({ ...s, loading: true }));
    try {
      const d = await loadIpoData();
      setState({ ...d, loading: false, error: null, ready: true });
      try { sessionStorage.setItem(CACHE, JSON.stringify(d)); } catch { /* quota */ }
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e?.message || "Network error" }));
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    refresh();
    const tick = () => { if (document.visibilityState === "visible" && navigator.onLine !== false) refresh(); };
    const iv = setInterval(tick, 60000);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("online", tick);
    return () => { clearInterval(iv); document.removeEventListener("visibilitychange", tick); window.removeEventListener("online", tick); };
  }, [refresh]);

  return [state, refresh];
}
