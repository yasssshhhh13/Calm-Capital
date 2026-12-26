/**
 * /app/ routing: real URLs (refreshable, shareable) on the History API.
 * Root tabs follow Android guidance: from a non-Home tab, Back goes to Home,
 * then leaves the app. Every entry carries a key so scroll is restored on Back.
 */
export const APP_BASE = "/app";
export const STATUS_SLUGS = ["open", "upcoming", "closed", "listed", "score"];
export const ROOTS = ["home", "ipos", "allotment", "demand", "profile"];

const SIMPLE = {
  "": "home", allotment: "allotment", "market-demand": "demand", profile: "profile", tools: "tools",
  watchlist: "watchlist", forex: "forex", premium: "premium", calculator: "calculator", compare: "compare",
  calendar: "calendar", subscriptions: "subscriptions", financials: "financials", docs: "docs",
  creators: "creators", demat: "demat", "my-ipos": "my", alerts: "alerts", search: "search", vault: "vault",
  registrars: "registrars", account: "account",
};
const PATH_OF = Object.fromEntries(Object.entries(SIMPLE).map(([k, v]) => [v, k]));

export function isAppPath(pathname) {
  return pathname === APP_BASE || pathname.startsWith(APP_BASE + "/");
}

/** "/app/ipo/foo?tab=2" -> { name:"detail", id:"foo", tab:2 } */
export function parse(pathname = "/app", search = "") {
  const rest = pathname.replace(/^\/app\/?/, "").replace(/\/+$/, "");
  const q = new URLSearchParams(search);
  const parts = rest.split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] === "ipos") {
    const s = STATUS_SLUGS.indexOf(parts[1] || "open");
    return { name: "ipos", status: s < 0 ? 0 : s };
  }
  if (parts[0] === "ipo" && parts[1]) return { name: "detail", id: parts[1], tab: Number(q.get("tab")) || 0 };
  if (parts[0] === "info" && parts[1]) return { name: "info", page: parts[1] };
  if (parts[0] === "calculator" && parts[1]) return { name: "calculator", id: parts[1] };
  if (parts[0] === "compare" && parts[1]) return { name: "compare", id: parts[1] };
  if (parts[0] === "forex" && parts[1]) return { name: "forex", tab: parts[1] };
  const name = SIMPLE[parts[0] || ""];
  return name ? { name } : { name: "home", unknown: true };
}

export function toPath(route) {
  const r = typeof route === "string" ? { name: route } : route;
  switch (r.name) {
    case "ipos": return `${APP_BASE}/ipos/${STATUS_SLUGS[r.status || 0]}`;
    case "detail": return `${APP_BASE}/ipo/${encodeURIComponent(r.id)}${r.tab ? `?tab=${r.tab}` : ""}`;
    case "info": return `${APP_BASE}/info/${encodeURIComponent(r.page)}`;
    case "calculator": return r.id ? `${APP_BASE}/calculator/${encodeURIComponent(r.id)}` : `${APP_BASE}/calculator`;
    case "compare": return r.id ? `${APP_BASE}/compare/${encodeURIComponent(r.id)}` : `${APP_BASE}/compare`;
    case "forex": return r.tab ? `${APP_BASE}/forex/${encodeURIComponent(r.tab)}` : `${APP_BASE}/forex`;
    default: {
      const p = PATH_OF[r.name];
      return p ? `${APP_BASE}/${p}`.replace(/\/$/, "") || APP_BASE : APP_BASE;
    }
  }
}

let seq = 0;
export const newKey = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`;
