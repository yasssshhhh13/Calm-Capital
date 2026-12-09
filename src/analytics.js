/**
 * Google Analytics 4 helpers for Calm Capital.
 * Uses VITE_GA_MEASUREMENT_ID when set; falls back to the Calm Capital GA4 property
 * so production tracking is not silently dropped if a Vercel env var is missing.
 *
 * Privacy: we send only navigation metadata (path + tab id/label).
 * No emails, names, search queries, watchlists, or chat text are sent.
 */

const MEASUREMENT_ID =
  import.meta.env.VITE_GA_MEASUREMENT_ID || "G-6S0W1ME2NT";

/** Keep only pathname — drop query/hash that could carry user-entered text. */
function sanitizeAnalyticsPath(path) {
  if (!path || typeof path !== "string") return "/";
  try {
    if (path.startsWith("http://") || path.startsWith("https://")) {
      const u = new URL(path);
      return u.pathname || "/";
    }
  } catch { /* fall through */ }
  const noHash = path.split("#")[0] || "/";
  const noQuery = noHash.split("?")[0] || "/";
  return noQuery.startsWith("/") ? noQuery : `/${noQuery}`;
}

export function initAnalytics() {
  if (!MEASUREMENT_ID || typeof document === "undefined") return;
  if (window.__calmGaInitialized) return;
  window.__calmGaInitialized = true;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };

  window.gtag("js", new Date());
  window.gtag("config", MEASUREMENT_ID, {
    send_page_view: false, // SPA: we send page_view manually on tab changes
    anonymize_ip: true,
  });

  // Load the (heavy, ~0.5 s of main-thread on phones) GA script only after the
  // page has loaded and is idle. Events sent before then wait in dataLayer, so
  // nothing is lost — the site just becomes interactive sooner.
  const inject = () => {
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
    document.head.appendChild(script);
  };
  // Wait for a quiet moment (no scrolling/touching for 2.5 s) so the script's
  // parse/compile never lands in the middle of a scroll and causes jank.
  const QUIET_MS = 2500;
  let timer = 0;
  const events = ["scroll", "wheel", "touchmove", "pointerdown", "keydown"];
  const done = () => {
    events.forEach((e) => window.removeEventListener(e, bump, true));
    if (window.requestIdleCallback) window.requestIdleCallback(inject, { timeout: 2000 });
    else inject();
  };
  function bump() {
    clearTimeout(timer);
    timer = setTimeout(done, QUIET_MS);
  }
  const start = () => {
    events.forEach((e) => window.addEventListener(e, bump, { capture: true, passive: true }));
    bump();
  };
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
}

export function trackPageView(path, title) {
  if (!MEASUREMENT_ID || typeof window === "undefined" || typeof window.gtag !== "function") return;
  const pagePath = sanitizeAnalyticsPath(path || window.location.pathname);
  window.gtag("event", "page_view", {
    page_path: pagePath,
    page_title: typeof title === "string" ? title.slice(0, 150) : document.title,
    // Origin only — never include query strings or user-typed search.
    page_location: `${window.location.origin}${pagePath}`,
  });
}

export function trackEvent(name, params = {}) {
  if (!MEASUREMENT_ID || typeof window === "undefined" || typeof window.gtag !== "function") return;
  // Allowlist event params — never forward arbitrary objects that might hold PII.
  const safe = {};
  if (typeof params.tab_id === "string") safe.tab_id = params.tab_id.slice(0, 64);
  if (typeof params.tab_name === "string") safe.tab_name = params.tab_name.slice(0, 64);
  window.gtag("event", name, safe);
}

export function trackTabView(tabId, tabLabel, path, title) {
  if (!tabId) return;
  const pagePath = sanitizeAnalyticsPath(path || TAB_PATH_FALLBACK[tabId] || `/tab/${tabId}`);
  const pageTitle = title || (tabLabel ? `${tabLabel} | Calm Capital` : `Calm Capital — ${tabId}`);
  trackPageView(pagePath, pageTitle);
  trackEvent("tab_view", {
    tab_id: tabId,
    tab_name: tabLabel || tabId,
  });
}

const TAB_PATH_FALLBACK = {
  overview: "/",
  open: "/open",
  upcoming: "/upcoming",
  closed: "/closed",
  listed: "/listed",
  gmp: "/gmp",
  subscriptions: "/subscriptions",
  allotment: "/allotment",
  financials: "/financials",
  docs: "/docs",
  calculator: "/calculator",
  watchlist: "/watchlist",
  demat: "/demat",
};

export function isAnalyticsEnabled() {
  return Boolean(MEASUREMENT_ID);
}
