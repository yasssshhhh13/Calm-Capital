import React, { useState, useEffect, useMemo } from "react";
import { forexNewsReady, getPrefetchedForexNews } from "../../forexNewsPrefetch.js";
import {
  Search, AlertCircle, RefreshCw, Globe, ChevronDown, Clock, CalendarDays,
  Zap, ArrowUpRight, ArrowDownRight, Minus, X, Flame, Activity, Info
} from "lucide-react";

// Currency metadata. Symbols render as brand badges (flag emoji show up as
// plain letters like "CA" on Windows, so they are not used).
const CURRENCIES = {
  USD: { label: "US Dollar", sym: "$", pairs: ["EUR/USD", "GBP/USD", "USD/JPY", "USD/CAD", "XAU/USD"] },
  EUR: { label: "Euro", sym: "€", pairs: ["EUR/USD", "EUR/GBP", "EUR/JPY", "EUR/CHF"] },
  GBP: { label: "British Pound", sym: "£", pairs: ["GBP/USD", "EUR/GBP", "GBP/JPY"] },
  JPY: { label: "Japanese Yen", sym: "¥", pairs: ["USD/JPY", "EUR/JPY", "GBP/JPY"] },
  CAD: { label: "Canadian Dollar", sym: "C$", pairs: ["USD/CAD", "CAD/JPY"] },
  AUD: { label: "Australian Dollar", sym: "A$", pairs: ["AUD/USD", "AUD/JPY", "AUD/NZD"] },
  NZD: { label: "New Zealand Dollar", sym: "NZ$", pairs: ["NZD/USD", "AUD/NZD"] },
  CHF: { label: "Swiss Franc", sym: "Fr", pairs: ["USD/CHF", "EUR/CHF"] },
  CNY: { label: "Chinese Yuan", sym: "元", pairs: ["USD/CNH", "AUD/USD"] },
  All: { label: "All currencies", sym: null, pairs: [] },
};
const CURRENCY_ORDER = ["USD", "EUR", "GBP", "JPY", "CAD", "AUD", "NZD", "CHF", "CNY"];

const IMPACT = {
  High: { level: 3, text: "text-rose-600 dark:text-rose-400", bar: "bg-rose-500", soft: "bg-rose-500/10 border-rose-500/30", label: "High" },
  Medium: { level: 2, text: "text-amber-600 dark:text-amber-400", bar: "bg-amber-500", soft: "bg-amber-500/10 border-amber-500/30", label: "Medium" },
  Low: { level: 1, text: "text-slate-500 dark:text-slate-400", bar: "bg-slate-400", soft: "bg-slate-500/10 border-slate-400/30", label: "Low" },
  Holiday: { level: 0, text: "text-sky-600 dark:text-sky-400", bar: "bg-sky-400", soft: "bg-sky-500/10 border-sky-400/30", label: "Holiday" },
};
const impactOf = (ev) => IMPACT[ev.impact] || IMPACT.Low;

// ── Instant calendar: never show an empty "0 / Fetching…" screen ─────────
// 1) This week's calendar ships inside the bundle (public/forex-news.json is
//    refreshed hourly by the data workflow, and every deploy re-bundles it).
// 2) The newest copy fetched is remembered in this browser.
// 3) The live feed refreshes quietly in the background.
const NEWS_CACHE_KEY = "calm_forex_news_cache_v1";
const isEventList = (x) => Array.isArray(x) && x.length > 0 && x[0] && x[0].date;
const latestDate = (list) => (isEventList(list) ? list.reduce((m, e) => (e.date > m ? e.date : m), "") : "");
let _sessionNews = null; // survives switching tabs within the app

function readCachedNews() {
  const pre = getPrefetchedForexNews(); // fetched at site start-up (src/forexNewsPrefetch.js)
  let best = isEventList(pre) ? pre : null;
  for (const cand of [_sessionNews, (() => {
    try { return JSON.parse(localStorage.getItem(NEWS_CACHE_KEY) || "null")?.data; } catch { return null; }
  })()]) {
    if (isEventList(cand) && latestDate(cand) >= latestDate(best)) best = cand;
  }
  return best || [];
}

function rememberNews(data) {
  _sessionNews = data;
  try { localStorage.setItem(NEWS_CACHE_KEY, JSON.stringify({ at: Date.now(), data })); } catch { /* ignore */ }
}

// ── Helpers ──────────────────────────────────────────────────────────────
const dayKey = (d) => d.toLocaleDateString("en-CA"); // local YYYY-MM-DD
const toDate = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? null : d; };
const fmtTime = (d) => d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });

function countdown(ms) {
  if (ms <= 0) return "now";
  const min = Math.floor(ms / 60000);
  if (min < 1) return "< 1m";
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ${min % 60}m`;
  const days = Math.floor(h / 24);
  return `${days}d ${h % 24}h`;
}

// "0.3%" / "225K" / "-1.2B" → comparable numbers, only if both use the same unit.
function parseFigure(s) {
  if (s == null) return null;
  const m = String(s).trim().match(/^(-?[\d.,]+)\s*([%KMBT]?)$/i);
  if (!m) return null;
  const n = parseFloat(m[1].replace(/,/g, ""));
  return Number.isFinite(n) ? { n, unit: m[2].toUpperCase() } : null;
}
function compareFigures(forecast, previous) {
  const f = parseFigure(forecast), p = parseFigure(previous);
  if (!f || !p || f.unit !== p.unit) return null;
  if (f.n > p.n) return "up";
  if (f.n < p.n) return "down";
  return "flat";
}

function CurrencyBadge({ code, size = "md", active = false }) {
  const meta = CURRENCIES[code];
  const dim = size === "sm" ? "w-7 h-7 text-[11px] rounded-lg" : "w-9 h-9 text-[13px] rounded-xl";
  const tight = meta?.sym && meta.sym.length > 2 ? "tracking-tighter text-[10px]" : "";
  return (
    <span
      className={`${dim} ${tight} shrink-0 inline-flex items-center justify-center font-black text-white shadow-sm ${active
        ? "bg-gradient-to-br from-[#1C9BDA] to-[#14B8A6]"
        : "bg-[#102A43] dark:bg-white/10 dark:ring-1 dark:ring-white/10"
        }`}
      aria-hidden="true"
    >
      {meta?.sym ? meta.sym : <Globe className={size === "sm" ? "w-3.5 h-3.5" : "w-4 h-4"} />}
    </span>
  );
}

function ImpactBars({ impact, className = "" }) {
  const cfg = IMPACT[impact] || IMPACT.Low;
  return (
    <span className={`inline-flex items-end gap-[3px] h-3.5 ${className}`} title={`${cfg.label} impact`} aria-label={`${cfg.label} impact`}>
      {[1, 2, 3].map((i) => (
        <span
          key={i}
          className={`w-[4px] rounded-sm ${i <= cfg.level ? cfg.bar : "bg-slate-300/70 dark:bg-white/10"}`}
          style={{ height: `${4 + i * 3}px` }}
        />
      ))}
    </span>
  );
}

// Solid, high-contrast impact badge (the plain text label read as dull).
const CHIP = {
  High: { cls: "bg-gradient-to-r from-rose-500 to-red-600 text-white border-transparent shadow-[0_2px_10px_-2px_rgba(244,63,94,0.55)]", Icon: Flame, bars: "bg-white", off: "bg-white/35" },
  Medium: { cls: "bg-gradient-to-r from-amber-400 to-orange-500 text-white border-transparent shadow-[0_2px_10px_-2px_rgba(245,158,11,0.5)]", Icon: Activity, bars: "bg-white", off: "bg-white/35" },
  Low: { cls: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-white/[0.06] dark:text-slate-300 dark:border-white/10", Icon: Info, bars: "bg-slate-500 dark:bg-slate-300", off: "bg-slate-300 dark:bg-white/15" },
  Holiday: { cls: "bg-sky-500/15 text-sky-700 border-sky-500/30 dark:text-sky-300", Icon: CalendarDays, bars: "bg-sky-500", off: "bg-sky-500/25" },
};
function ImpactChip({ impact }) {
  const cfg = IMPACT[impact] || IMPACT.Low;
  const c = CHIP[impact] || CHIP.Low;
  return (
    <span className={`inline-flex items-center gap-1.5 h-6 pl-1.5 pr-2 rounded-lg border text-[11px] font-bold tracking-wide ${c.cls}`} title={`${cfg.label} impact`}>
      <c.Icon className="w-3.5 h-3.5" strokeWidth={2.5} aria-hidden="true" />
      {cfg.label}
      <span className="inline-flex items-end gap-[2px] h-3 ml-0.5" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <span key={i} className={`w-[3px] rounded-sm ${i <= cfg.level ? c.bars : c.off}`} style={{ height: `${3 + i * 3}px` }} />
        ))}
      </span>
    </span>
  );
}

function Trend({ dir }) {
  if (!dir) return null;
  const Icon = dir === "up" ? ArrowUpRight : dir === "down" ? ArrowDownRight : Minus;
  const label = dir === "up" ? "Forecast above previous" : dir === "down" ? "Forecast below previous" : "Forecast same as previous";
  return <Icon className="w-3.5 h-3.5 text-brand inline-block" aria-label={label} title={label} />;
}

export default function ForexNewsTab() {
  const [events, setEvents] = useState(readCachedNews);
  const [loading, setLoading] = useState(() => readCachedNews().length === 0);

  // First visit in this browser and the start-up fetch hasn't landed yet:
  // use it the moment it arrives.
  useEffect(() => {
    if (events.length) return;
    let alive = true;
    forexNewsReady.then((d) => {
      if (!alive || !isEventList(d)) return;
      setEvents((prev) => (prev.length ? prev : d));
      setLoading(false);
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [selectedCurrency, setSelectedCurrency] = useState("ALL");
  const [selectedImpact, setSelectedImpact] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [lastRefreshed, setLastRefreshed] = useState(null);
  // "TODAY" | "UPCOMING" | "ALL" | "D:<yyyy-mm-dd>"; null = not chosen yet
  const [pickedDate, setPickedDate] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  // Fetch Forex Factory Calendar Data (API proxy with local fallback)
  const loadData = async ({ silent = true } = {}) => {
    // Background refresh: keep showing current events, no spinner.
    if (!silent || events.length === 0) setLoading(true);
    try {
      let data = null;
      // 1. Try serverless edge proxy (CORS-free, cached)
      try {
        const apiRes = await fetch("/api/forex-calendar", { cache: "no-store" });
        if (apiRes.ok) {
          const json = await apiRes.json();
          if (Array.isArray(json) && json.length > 0) data = json;
        }
      } catch (e) { /* fallback */ }

      // 2. Try static local json
      if (!data) {
        try {
          const localRes = await fetch("/forex-news.json");
          if (localRes.ok) {
            const json = await localRes.json();
            if (Array.isArray(json) && json.length > 0) data = json;
          }
        } catch (e) { /* fallback */ }
      }

      // 3. Try direct upstream if accessible
      if (!data) {
        try {
          const directRes = await fetch("https://nfs.faireconomy.media/ff_calendar_thisweek.json", { cache: "no-store" });
          if (directRes.ok) {
            const json = await directRes.json();
            if (Array.isArray(json) && json.length > 0) data = json;
          }
        } catch (e) { /* ignore */ }
      }

      // Only replace what's on screen with data that's at least as recent.
      if (isEventList(data) && latestDate(data) >= latestDate(events)) {
        setEvents(data);
        rememberNews(data);
      }
      setLastRefreshed(new Date());
    } catch (err) {
      console.error("Failed to load Forex Factory calendar:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const id = setInterval(() => { if (!document.hidden) loadData(); }, 15 * 60 * 1000); // quiet refresh every 15 min
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live clock for countdowns / released state (only while the tab is visible).
  useEffect(() => {
    const tick = () => { if (!document.hidden) setNow(Date.now()); };
    const id = setInterval(tick, 30 * 1000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, []);

  // Normalised events: parsed date, local day key, stable id, sorted by time.
  const items = useMemo(() => events
    .map((ev, i) => {
      const d = toDate(ev.date);
      return d ? { ...ev, _d: d, _t: d.getTime(), _day: dayKey(d), _id: `${ev.date}|${ev.country}|${ev.title}|${i}` } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a._t - b._t), [events]);

  const todayKey = dayKey(new Date(now));

  const stats = useMemo(() => ({
    total: items.length,
    High: items.filter((e) => e.impact === "High").length,
    Medium: items.filter((e) => e.impact === "Medium").length,
    Low: items.filter((e) => e.impact === "Low").length,
  }), [items]);

  // Next high-impact release (headline countdown).
  const nextHigh = useMemo(() => items.find((e) => e.impact === "High" && e._t >= now) || null, [items, now]);
  const nextAny = useMemo(() => items.find((e) => e._t >= now) || null, [items, now]);

  // Week strip: every local day present in the feed.
  const days = useMemo(() => {
    const map = new Map();
    for (const e of items) {
      if (!map.has(e._day)) map.set(e._day, { key: e._day, date: e._d, total: 0, high: 0 });
      const d = map.get(e._day);
      d.total += 1;
      if (e.impact === "High") d.high += 1;
    }
    return [...map.values()];
  }, [items]);

  // Default view: Today if anything is scheduled today, otherwise Upcoming.
  const hasToday = days.some((d) => d.key === todayKey);
  const dateFilter = pickedDate || (hasToday ? "TODAY" : "UPCOMING");

  // Impact + search + currency (everything except the date filter).
  const baseEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((ev) => {
      if (selectedImpact !== "ALL" && ev.impact !== selectedImpact) return false;
      if (q && !ev.title?.toLowerCase().includes(q) && !ev.country?.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, selectedImpact, searchQuery]);

  const matchesDate = (ev, f) => {
    if (f === "TODAY") return ev._day === todayKey;
    if (f === "UPCOMING") return ev._t >= now;
    if (f.startsWith("D:")) return ev._day === f.slice(2);
    return true;
  };

  const dateFiltered = useMemo(() => baseEvents.filter((ev) => matchesDate(ev, dateFilter)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baseEvents, dateFilter, todayKey, now]);

  const currencyCounts = useMemo(() => {
    const byCur = { ALL: dateFiltered.length };
    dateFiltered.forEach((e) => { byCur[e.country] = (byCur[e.country] || 0) + 1; });
    return byCur;
  }, [dateFiltered]);

  const filteredEvents = useMemo(() => (selectedCurrency === "ALL"
    ? dateFiltered
    : dateFiltered.filter((ev) => ev.country === selectedCurrency)), [dateFiltered, selectedCurrency]);

  const curFiltered = useMemo(() => (selectedCurrency === "ALL" ? baseEvents : baseEvents.filter((e) => e.country === selectedCurrency)), [baseEvents, selectedCurrency]);
  const countFor = (f) => curFiltered.filter((ev) => matchesDate(ev, f)).length;

  // Group the visible list by local day.
  const groups = useMemo(() => {
    const out = [];
    for (const ev of filteredEvents) {
      const last = out[out.length - 1];
      if (last && last.key === ev._day) last.events.push(ev);
      else out.push({ key: ev._day, date: ev._d, events: [ev] });
    }
    return out;
  }, [filteredEvents]);

  const resetFilters = () => {
    setSelectedCurrency("ALL");
    setSelectedImpact("ALL");
    setSearchQuery("");
    setPickedDate("ALL");
  };

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, " ");
  const dayLabel = (d, key) => {
    const name = d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
    if (key === todayKey) return { name, tag: "Today" };
    const tmr = dayKey(new Date(new Date(now).setHours(24, 0, 0, 0)));
    if (key === tmr) return { name, tag: "Tomorrow" };
    return { name, tag: null };
  };

  const curList = CURRENCY_ORDER.filter((c) => items.some((e) => e.country === c));
  if (items.some((e) => e.country === "All")) curList.push("All");

  return (
    <div className="space-y-5">
      {/* ── Hero: next high-impact release ─────────────────────────────── */}
      <section className="relative overflow-hidden rounded-3xl border border-[#1C9BDA]/20 bg-gradient-to-br from-[#0B1F33] via-[#102A43] to-[#0B1F33] text-white shadow-lg">
        <div className="pointer-events-none absolute -top-24 -right-16 w-80 h-80 rounded-full bg-[#1C9BDA]/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 -left-10 w-72 h-72 rounded-full bg-[#14B8A6]/20 blur-3xl" />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.6) 1px, transparent 1px)", backgroundSize: "32px 32px" }}
        />

        <div className="relative p-5 md:p-7 grid gap-5 lg:grid-cols-[1fr_minmax(300px,380px)] lg:items-center">
          <div className="space-y-3 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white/10 border border-white/15">
                <span className="relative flex w-1.5 h-1.5">
                  <span className="absolute inline-flex w-full h-full rounded-full bg-[#14B8A6] opacity-75 animate-ping" />
                  <span className="relative inline-flex w-1.5 h-1.5 rounded-full bg-[#14B8A6]" />
                </span>
                Live schedule
              </span>
              <span className="text-[11px] text-white/60 inline-flex items-center gap-1">
                <Clock className="w-3 h-3" /> Times in {tz}
              </span>
            </div>
            <h2 className="text-2xl md:text-3xl font-black tracking-tight leading-tight">
              Economic calendar
            </h2>
            <p className="text-sm text-white/70 max-w-xl leading-relaxed">
              Rate decisions, inflation, jobs and growth data for the major currencies this week.              <span className="hidden sm:inline"> Check high-impact releases before you open or hold a trade.</span>
            </p>

            {/* Impact summary chips (click to filter) */}
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                onClick={() => setSelectedImpact("ALL")}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${selectedImpact === "ALL" ? "bg-white text-[#102A43] border-white" : "bg-white/5 border-white/15 text-white/80 hover:bg-white/10"}`}
              >
                All <span className="font-mono ml-1 opacity-70">{stats.total}</span>
              </button>
              {["High", "Medium", "Low"].map((k) => (
                <button
                  key={k}
                  onClick={() => setSelectedImpact(selectedImpact === k ? "ALL" : k)}
                  aria-pressed={selectedImpact === k}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer inline-flex items-center gap-2 ${selectedImpact === k ? (k === "High" ? "bg-gradient-to-r from-rose-500 to-red-600 text-white border-transparent shadow-lg shadow-rose-500/30" : k === "Medium" ? "bg-gradient-to-r from-amber-400 to-orange-500 text-white border-transparent shadow-lg shadow-amber-500/30" : "bg-white text-[#102A43] border-white") : (k === "High" ? "bg-rose-500/15 border-rose-400/40 text-rose-100 hover:bg-rose-500/25" : k === "Medium" ? "bg-amber-500/15 border-amber-400/40 text-amber-100 hover:bg-amber-500/25" : "bg-white/5 border-white/15 text-white/80 hover:bg-white/10")}`}
                >
                  <ImpactBars impact={k} />
                  {k}
                  <span className="font-mono opacity-70">{stats[k]}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Countdown card */}
          <div className="rounded-2xl bg-white/[0.06] border border-white/15 backdrop-blur-sm p-4 md:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-white/60 inline-flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-rose-400" /> Next high-impact
              </span>
              {nextHigh && (
                <span className="text-[11px] text-white/60">{nextHigh._d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}</span>
              )}
            </div>
            {nextHigh ? (
              <>
                <div className="mt-3 flex items-center gap-3 min-w-0">
                  <CurrencyBadge code={nextHigh.country} active />
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate" title={nextHigh.title}>{nextHigh.title}</p>
                    <p className="text-xs text-white/60">{nextHigh.country} · {fmtTime(nextHigh._d)}</p>
                  </div>
                </div>
                <div className="mt-4 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-[11px] text-white/50">Starts in</p>
                    <p className="text-3xl font-black font-mono tracking-tight bg-gradient-to-r from-[#7DD3FC] to-[#5EEAD4] bg-clip-text text-transparent">
                      {countdown(nextHigh._t - now)}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-right">
                    <div>
                      <p className="text-[10px] text-white/50">Forecast</p>
                      <p className="text-sm font-mono font-semibold">{nextHigh.forecast || "—"}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-white/50">Previous</p>
                      <p className="text-sm font-mono text-white/70">{nextHigh.previous || "—"}</p>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <p className="mt-3 text-sm text-white/70">
                {items.length ? "No more high-impact releases scheduled this week." : "Loading this week's schedule…"}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* ── Week strip ─────────────────────────────────────────────────── */}
      <div className="flex items-stretch gap-2 overflow-x-auto pb-1 scrollbar-none" role="tablist" aria-label="Choose day">
        {[
          { id: "TODAY", top: "Today", bottom: `${countFor("TODAY")} events` },
          { id: "UPCOMING", top: "Upcoming", bottom: `${countFor("UPCOMING")} left` },
          { id: "ALL", top: "All week", bottom: `${countFor("ALL")} events` },
        ].map((t) => {
          const on = dateFilter === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={on}
              onClick={() => setPickedDate(t.id)}
              className={`shrink-0 min-w-[92px] px-3.5 py-2 rounded-2xl border text-left transition-all cursor-pointer ${on
                ? "bg-[#102A43] dark:bg-[#1C9BDA] text-white border-transparent shadow-md"
                : "bg-panel border-line text-ink hover:border-[#1C9BDA]/50"}`}
            >
              <p className="text-xs font-bold">{t.top}</p>
              <p className={`text-[11px] font-mono ${on ? "text-white/70" : "text-subtle"}`}>{t.bottom}</p>
            </button>
          );
        })}
        <span className="shrink-0 w-px bg-line mx-1" aria-hidden="true" />
        {days.map((d) => {
          const id = `D:${d.key}`;
          const on = dateFilter === id;
          const past = d.key < todayKey;
          const isToday = d.key === todayKey;
          return (
            <button
              key={d.key}
              role="tab"
              aria-selected={on}
              onClick={() => setPickedDate(id)}
              className={`shrink-0 w-[68px] py-2 rounded-2xl border text-center transition-all cursor-pointer relative ${on
                ? "bg-gradient-to-br from-[#1C9BDA] to-[#14B8A6] text-white border-transparent shadow-md"
                : `bg-panel border-line hover:border-[#1C9BDA]/50 ${past ? "opacity-60" : ""}`}`}
            >
              <p className={`text-[10px] font-semibold uppercase tracking-wide ${on ? "text-white/80" : isToday ? "text-brand" : "text-subtle"}`}>
                {d.date.toLocaleDateString("en-US", { weekday: "short" })}
              </p>
              <p className={`text-lg font-black leading-tight ${on ? "text-white" : "text-ink"}`}>{d.date.getDate()}</p>
              <p className={`text-[10px] font-mono ${on ? "text-white/80" : "text-subtle"}`}>
                {d.total}
                {d.high > 0 && <span className={`ml-1 ${on ? "text-white" : "text-rose-500"}`}>● {d.high}</span>}
              </p>
            </button>
          );
        })}
      </div>

      {/* ── Currency + search ──────────────────────────────────────────── */}
      <div className="rounded-2xl bg-panel border border-line p-3 md:p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none flex-1 min-w-0 pb-0.5">
          <button
            onClick={() => setSelectedCurrency("ALL")}
            className={`shrink-0 h-10 px-3 rounded-xl text-xs font-bold border flex items-center gap-2 transition-all cursor-pointer ${selectedCurrency === "ALL"
              ? "bg-[#1C9BDA]/10 border-[#1C9BDA] text-brand"
              : "border-line text-muted hover:border-[#1C9BDA]/50"}`}
          >
            All <span className="font-mono text-[10px] opacity-70">{currencyCounts.ALL || 0}</span>
          </button>
          {curList.map((code) => {
            const on = selectedCurrency === code;
            const count = currencyCounts[code] || 0;
            return (
              <button
                key={code}
                onClick={() => setSelectedCurrency(on ? "ALL" : code)}
                title={CURRENCIES[code]?.label || code}
                className={`shrink-0 h-10 pl-1.5 pr-2.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-all cursor-pointer ${on
                  ? "bg-[#1C9BDA]/10 border-[#1C9BDA] text-brand"
                  : `border-line text-ink hover:border-[#1C9BDA]/50 ${count === 0 ? "opacity-50" : ""}`}`}
              >
                <CurrencyBadge code={code} size="sm" active={on} />
                <span className="font-mono">{code === "All" ? "Global" : code}</span>
                <span className="font-mono text-[10px] text-subtle">{count}</span>
              </button>
            );
          })}
        </div>
        <div className="relative w-full lg:w-72 shrink-0">
          <Search className="w-4 h-4 text-subtle absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search CPI, rate decision, PMI…"
            aria-label="Search events"
            className="w-full h-10 pl-10 pr-9 rounded-xl bg-panel-2 border border-line text-xs text-ink placeholder:text-subtle focus:outline-none focus:border-[#1C9BDA] transition-all"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-subtle hover:text-ink cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* ── Event list ─────────────────────────────────────────────────── */}
      <div className="rounded-2xl bg-panel border border-line overflow-hidden">
        <div className="hidden md:grid grid-cols-[104px_92px_74px_1fr_196px_24px] items-center gap-3 px-5 py-2.5 border-b border-line bg-panel-2/70 text-[11px] font-semibold uppercase tracking-wider text-subtle">
          <span>Time</span><span>Currency</span><span>Impact</span><span>Event</span>
          <span className="grid grid-cols-2 text-right"><span>Forecast</span><span>Previous</span></span><span />
        </div>

        {loading && items.length === 0 ? (
          <div className="p-12 flex flex-col items-center justify-center space-y-3">
            <RefreshCw className="w-6 h-6 text-brand animate-spin" />
            <p className="text-xs font-semibold text-subtle">Loading this week's economic calendar…</p>
          </div>
        ) : groups.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <CalendarDays className="w-9 h-9 text-subtle mx-auto" />
            <p className="text-sm font-bold text-ink">No events match these filters</p>
            <p className="text-xs text-subtle">
              {nextAny && dateFilter === "TODAY"
                ? `Next release: ${nextAny.title} (${nextAny.country}), ${nextAny._d.toLocaleDateString("en-US", { weekday: "short" })} ${fmtTime(nextAny._d)}.`
                : "Try another day, currency or impact level."}
            </p>
            <button
              onClick={resetFilters}
              className="mt-3 px-4 py-2 rounded-xl bg-[#1C9BDA] text-white text-xs font-bold cursor-pointer hover:brightness-110"
            >
              Show the full week
            </button>
          </div>
        ) : (
          groups.map((g) => {
            const { name, tag } = dayLabel(g.date, g.key);
            const highs = g.events.filter((e) => e.impact === "High").length;
            return (
              <div key={g.key}>
                <div className="flex items-center justify-between gap-2 px-4 md:px-5 py-2 bg-panel-2/95 backdrop-blur border-b border-line">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-ink">{name}</span>
                    {tag && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gradient-to-r from-[#1C9BDA] to-[#14B8A6] text-white">{tag}</span>
                    )}
                  </div>
                  <span className="text-[11px] text-subtle font-mono">
                    {g.events.length} events{highs > 0 && <span className="text-rose-500"> · {highs} high</span>}
                  </span>
                </div>

                <div className="divide-y divide-line">
                  {g.events.map((ev) => {
                    const cfg = impactOf(ev);
                    const released = ev._t < now;
                    const isNext = nextAny && ev._id === nextAny._id;
                    const soon = !released && ev._t - now < 60 * 60 * 1000;
                    const open = expandedId === ev._id;
                    const dir = compareFigures(ev.forecast, ev.previous);
                    const meta = CURRENCIES[ev.country];
                    const toggle = () => setExpandedId(open ? null : ev._id);

                    return (
                      <div
                        key={ev._id}
                        className={`relative transition-colors ${isNext ? "bg-[#1C9BDA]/[0.07]" : ev.impact === "High" ? "bg-rose-500/[0.05] hover:bg-rose-500/[0.09]" : ev.impact === "Medium" ? "bg-amber-500/[0.04] hover:bg-amber-500/[0.08]" : "hover:bg-panel-2/60"}`}
                      >
                        {(ev.impact === "High" || ev.impact === "Medium") && <span className={`absolute left-0 top-0 bottom-0 w-[3px] ${ev.impact === "High" ? "bg-gradient-to-b from-rose-500 to-red-600" : "bg-gradient-to-b from-amber-400 to-orange-500"}`} aria-hidden="true" />}
                        <div
                          role="button"
                          tabIndex={0}
                          aria-expanded={open}
                          onClick={toggle}
                          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } }}
                          className="px-4 md:px-5 py-3 grid grid-cols-[auto_1fr_auto] md:grid-cols-[104px_92px_104px_1fr_196px_24px] items-center gap-x-3 gap-y-1.5 cursor-pointer"
                        >
                          {/* Time + status */}
                          <div className="flex md:block items-center gap-2 col-span-3 md:col-span-1">
                            <p className="text-xs font-mono font-bold text-ink">{fmtTime(ev._d)}</p>
                            {released ? (
                              <p className="text-[10px] font-semibold text-subtle">Released</p>
                            ) : isNext ? (
                              <p className="inline-flex items-center gap-1 text-[10px] font-bold text-brand">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#1C9BDA] animate-pulse" /> Next · {countdown(ev._t - now)}
                              </p>
                            ) : (
                              <p className={`text-[10px] font-semibold ${soon ? "text-amber-600 dark:text-amber-400" : "text-subtle"}`}>in {countdown(ev._t - now)}</p>
                            )}
                            {/* mobile: impact on the same line */}
                            <span className="md:hidden ml-auto"><ImpactChip impact={ev.impact} /></span>
                          </div>

                          {/* Currency */}
                          <div className="flex items-center gap-2">
                            <CurrencyBadge code={ev.country} size="sm" />
                            <span className="hidden md:inline text-xs font-mono font-bold text-ink">{ev.country === "All" ? "Global" : ev.country}</span>
                          </div>

                          {/* Impact (desktop) */}
                          <span className="hidden md:inline-flex"><ImpactChip impact={ev.impact} /></span>

                          {/* Event */}
                          <div className="min-w-0">
                            <p className={`text-[13px] leading-snug md:truncate ${ev.impact === "High" ? "font-bold" : "font-semibold"} ${released ? "text-muted" : "text-ink"}`} title={ev.title}>{ev.title}</p>
                            <p className="md:hidden text-[11px] text-subtle font-mono">{ev.country === "All" ? "Global" : ev.country}{meta?.label && ev.country !== "All" ? ` · ${meta.label}` : ""}</p>
                          </div>

                          {/* Figures */}
                          <div className="grid grid-cols-2 gap-3 text-right text-xs font-mono">
                            <span className="text-ink font-semibold inline-flex items-center justify-end gap-1" title="Forecast">
                              <span className="md:hidden text-[9px] font-sans text-subtle mr-0.5">F</span>
                              {ev.forecast || "—"} <Trend dir={dir} />
                            </span>
                            <span className="text-muted" title="Previous">
                              <span className="md:hidden text-[9px] font-sans text-subtle mr-1">P</span>
                              {ev.previous || "—"}
                            </span>
                          </div>

                          <ChevronDown className={`hidden md:block w-4 h-4 text-subtle justify-self-end transition-transform ${open ? "rotate-180" : ""}`} />
                        </div>

                        {open && (
                          <div className="px-4 md:px-5 pb-4">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl border border-line bg-panel-2/60 p-3.5 text-xs">
                              <div>
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">Pairs to watch</p>
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                  {(meta?.pairs?.length ? meta.pairs : ["All majors"]).map((p) => (
                                    <span key={p} className="px-2 py-0.5 rounded-md bg-panel border border-line font-mono text-[11px] text-ink">{p}</span>
                                  ))}
                                </div>
                              </div>
                              <div>
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">Forecast vs previous</p>
                                <p className="mt-1.5 text-ink">
                                  {dir === "up" && <>Forecast <b>{ev.forecast}</b> is above the previous <b>{ev.previous}</b>.</>}
                                  {dir === "down" && <>Forecast <b>{ev.forecast}</b> is below the previous <b>{ev.previous}</b>.</>}
                                  {dir === "flat" && <>Forecast is unchanged at <b>{ev.forecast}</b>.</>}
                                  {!dir && (ev.forecast
                                    ? <>Forecast <b>{ev.forecast}</b>{ev.previous ? <>, previous <b>{ev.previous}</b></> : null}.</>
                                    : "No consensus forecast published.")}
                                </p>
                                <p className="mt-1 text-subtle">
                                  {ev._d.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">Risk note</p>
                                <p className={`mt-1.5 ${ev.impact === "High" ? "text-rose-600 dark:text-rose-400" : ev.impact === "Medium" ? "text-amber-600 dark:text-amber-400" : "text-muted"}`}>
                                  {ev.impact === "High"
                                    ? "Spreads can widen and price can gap at the release. Consider smaller size or waiting until the first move settles."
                                    : ev.impact === "Medium"
                                      ? "Can move the currency, especially if the number surprises. Watch stops near the release."
                                      : "Usually a small reaction. Your normal plan applies."}
                                </p>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}

        <div className="px-4 md:px-5 py-2.5 border-t border-line flex flex-wrap items-center justify-between gap-2 text-[11px] text-subtle">
          <span>Schedule from the Forex Factory weekly calendar feed. Forecasts are market consensus.</span>
          <span>
            {filteredEvents.length} shown
            {lastRefreshed && <> · synced {lastRefreshed.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</>}
          </span>
        </div>
      </div>
    </div>
  );
}
