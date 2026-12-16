import React, { useState, useEffect, memo } from "react";
import { ArrowRight, Calendar, BookOpen, Calculator } from "lucide-react";
import { fetchLiveForexRates } from "../../services/forexLiveRates.js";

// Real Live Trading Pairs (Updated dynamically from institutional exchange feeds)
const INITIAL_TRADING_PAIRS = [
  {
    pairKey: "EUR/USD",
    code: "EUR/USD",
    name: "Euro / US Dollar",
    flag: "🇪🇺🇺🇸",
    rate: "1.0960",
    change: "+0.18%",
    isUp: true,
    session: "London / NY Open",
    type: "Major FX Pair",
    description: "World's primary currency pair with institutional interbank spread."
  },
  {
    pairKey: "GBP/USD",
    code: "GBP/USD",
    name: "British Pound / USD",
    flag: "🇬🇧🇺🇸",
    rate: "1.3102",
    change: "+0.24%",
    isUp: true,
    session: "London Fix Active",
    type: "Major FX Pair",
    description: "Cable pair tracking UK GDP trajectory and Bank of England policy."
  },
  {
    pairKey: "USD/JPY",
    code: "USD/JPY",
    name: "USD / Japanese Yen",
    flag: "🇺🇸🇯🇵",
    rate: "159.24",
    change: "-0.15%",
    isUp: false,
    session: "Tokyo / Interbank",
    type: "Carry Trade Anchor",
    description: "Global risk-sentiment barometer and yen carry liquidity flow."
  },
  {
    pairKey: "XAU/USD",
    code: "XAU/USD",
    name: "Spot Gold Bullion",
    flag: "🥇",
    rate: "$3,560.50",
    change: "+0.85%",
    isUp: true,
    session: "Global Bullion Fix",
    type: "Safe Haven Bullion",
    description: "Physical reserve bullion and global macro inflation hedge."
  },
  {
    pairKey: "USD/INR",
    code: "USD/INR",
    name: "USD / Indian Rupee",
    flag: "🇺🇸🇮🇳",
    rate: "92.93",
    change: "+0.04%",
    isUp: true,
    session: "NSE / Interbank",
    type: "Emerging Market FX",
    description: "RBI reference rate for cross-border Indian capital flows."
  },
  {
    pairKey: "BTC/USD",
    code: "BTC/USD",
    name: "Bitcoin Spot",
    flag: "⚡",
    rate: "$60,670",
    change: "+2.40%",
    isUp: true,
    session: "24/7 Global Liquid",
    type: "Digital Macro Asset",
    description: "Global decentralized liquidity and institutional ETF flow tracker."
  }
];

// Currency symbol badges (flag emoji render as plain letters on Windows).
const PAIR_SYMBOL = { "EUR/USD": "€", "GBP/USD": "£", "USD/JPY": "¥", "XAU/USD": "Au", "USD/INR": "₹", "BTC/USD": "₿" };

function PairBadge({ code, size = "md", active = false }) {
  const sym = PAIR_SYMBOL[code] || code.slice(0, 1);
  const dim = size === "sm" ? "w-8 h-8 text-[13px]" : "w-10 h-10 text-base";
  return (
    <span
      className={`${dim} shrink-0 rounded-xl flex items-center justify-center font-black text-white shadow-sm ${active
        ? "bg-gradient-to-br from-[#1C9BDA] to-[#14B8A6]"
        : "bg-[#102A43] dark:bg-white/10 dark:ring-1 dark:ring-white/10"
        }`}
      aria-hidden="true"
    >
      {sym}
    </span>
  );
}

/**
 * Glass reference-rate board (replaces the old orbit, whose chips overlapped).
 * Grid of tiles on phones, a ranked list on desktop.
 */
const RateBoard = memo(function RateBoard({ selectedCurrency, onSelectCurrency, currencies }) {
  return (
    <div className="w-full max-w-[380px] rounded-3xl bg-white/85 dark:bg-[#131821]/85 ring-1 ring-slate-200/90 dark:ring-white/10 backdrop-blur-md p-3 sm:p-4 shadow-[0_24px_60px_-28px_rgba(16,42,67,0.35)] dark:shadow-[0_30px_80px_-30px_rgba(0,0,0,0.8)]">
      <div className="flex items-center justify-between px-1 pb-3">
        <span className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.14em] uppercase text-[#0F766E] dark:text-teal-300">
          <span className="relative flex w-1.5 h-1.5">
            <span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-60" />
            <span className="relative w-1.5 h-1.5 rounded-full bg-emerald-400" />
          </span>
          Reference rates
        </span>
        <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">Indicative</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-2 lg:gap-1.5">
        {currencies.map((cur) => {
          const active = selectedCurrency.code === cur.code;
          return (
            <button
              key={cur.code}
              type="button"
              onClick={() => onSelectCurrency(cur)}
              className={`group relative flex items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition-all duration-300 cursor-pointer ${active
                ? "bg-[#1C9BDA]/[0.08] dark:bg-[#1C9BDA]/[0.14] ring-1 ring-[#1C9BDA]/35"
                : "hover:bg-slate-50 dark:hover:bg-white/[0.05] ring-1 ring-transparent"
                }`}
            >
              {active && <span className="hidden lg:block absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-gradient-to-b from-[#1C9BDA] to-[#14B8A6]" />}
              <PairBadge code={cur.code} size="sm" active={active} />
              <span className="min-w-0 flex-1 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-0.5 lg:gap-2">
                <span className="min-w-0">
                  <span className="block text-[12.5px] lg:text-[13px] font-bold text-slate-900 dark:text-white leading-tight">{cur.code}</span>
                  <span className="hidden lg:block text-[10.5px] text-slate-500 dark:text-slate-400 truncate">{cur.name}</span>
                </span>
                <span className={`font-mono text-[12px] lg:text-[13.5px] font-bold tabular-nums truncate ${active ? "text-[#1C9BDA] dark:text-sky-300" : "text-slate-700 dark:text-slate-200"}`}>
                  {cur.rate}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
});

// Film grain (tiny inline SVG noise, no network request).
const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

// Decorative candles for the backdrop (abstract art, not market data).
const DECOR_CANDLES = [
  [40, 70, 52, 62], [62, 80, 60, 74], [55, 72, 46, 58], [48, 66, 40, 52], [52, 60, 34, 44],
  [38, 54, 30, 50], [44, 58, 36, 40], [30, 46, 22, 42], [36, 50, 26, 30], [22, 38, 16, 34],
  [28, 40, 18, 22], [16, 30, 10, 26], [20, 34, 12, 16], [10, 24, 6, 20],
];

function LuxuryBackdrop({ dark }) {
  const ink = dark ? "255,255,255" : "16,42,67"; // grid line colour per theme
  const gridA = dark ? 0.045 : 0.05;
  return (
    <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
      {/* Base: Calm Capital panel lit by brand blue and teal */}
      <div
        className="absolute inset-0"
        style={{
          background: dark
            ? "radial-gradient(900px 420px at 88% -10%, rgba(28,155,218,0.22), transparent 62%)," +
              "radial-gradient(700px 420px at -6% 112%, rgba(20,184,166,0.16), transparent 60%)," +
              "linear-gradient(135deg, #0F141C 0%, #131821 50%, #0E1219 100%)"
            : "radial-gradient(900px 420px at 88% -10%, rgba(28,155,218,0.20), transparent 62%)," +
              "radial-gradient(700px 420px at -6% 112%, rgba(20,184,166,0.16), transparent 60%)," +
              "linear-gradient(135deg, #FFFFFF 0%, #F4F9FD 48%, #EFF8F7 100%)",
        }}
      />
      {/* Slow aurora drift */}
      <div className={`cc-aurora absolute -inset-[20%] ${dark ? "opacity-60" : "opacity-50"}`} />
      {/* Fine grid, fading toward the edges */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `linear-gradient(rgba(${ink},${gridA}) 1px, transparent 1px), linear-gradient(90deg, rgba(${ink},${gridA}) 1px, transparent 1px)`,
          backgroundSize: "46px 46px",
          WebkitMaskImage: "radial-gradient(ellipse 70% 65% at 68% 42%, #000 25%, transparent 78%)",
          maskImage: "radial-gradient(ellipse 70% 65% at 68% 42%, #000 25%, transparent 78%)",
        }}
      />
      {/* Brand price curve + candles (decorative, not market data) */}
      <svg className="absolute right-0 bottom-0 w-[85%] h-[78%] opacity-40 sm:opacity-100" viewBox="0 0 600 300" preserveAspectRatio="none">
        <defs>
          <linearGradient id="ccBrandLine" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#1C9BDA" stopOpacity="0" />
            <stop offset="0.4" stopColor="#1C9BDA" stopOpacity="0.55" />
            <stop offset="1" stopColor="#14B8A6" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="ccBrandFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#1C9BDA" stopOpacity={dark ? 0.2 : 0.14} />
            <stop offset="1" stopColor="#1C9BDA" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g opacity={dark ? 0.14 : 0.09}>
          {DECOR_CANDLES.map(([hi, close, lo, open], i) => {
            const x = 70 + i * 38;
            const up = close < open;
            const y = (v) => 300 - v * 2.6 - 20;
            const ink2 = dark ? "#B4BCC8" : "#102A43";
            return (
              <g key={i}>
                <line x1={x} x2={x} y1={y(hi + 8)} y2={y(lo - 6)} stroke={ink2} strokeWidth="1.2" />
                <rect x={x - 6} width="12" y={Math.min(y(close), y(open))} height={Math.max(3, Math.abs(y(close) - y(open)))} rx="2" fill={up ? "#14B8A6" : ink2} />
              </g>
            );
          })}
        </g>
        <path d="M0,250 C60,240 90,205 140,212 C190,219 210,170 260,168 C310,166 330,190 380,150 C430,110 450,128 500,92 C540,64 570,58 600,36 L600,300 L0,300 Z" fill="url(#ccBrandFill)" />
        <path className="cc-goldline" d="M0,250 C60,240 90,205 140,212 C190,219 210,170 260,168 C310,166 330,190 380,150 C430,110 450,128 500,92 C540,64 570,58 600,36" fill="none" stroke="url(#ccBrandLine)" strokeWidth="2.2" />
        <circle cx="600" cy="36" r="4" fill="#14B8A6" />
        <circle cx="600" cy="36" r="10" fill="#14B8A6" opacity="0.2" />
      </svg>
      {/* Film grain + vignette */}
      <div className={`absolute inset-0 ${dark ? "opacity-[0.06]" : "opacity-[0.035]"} mix-blend-overlay`} style={{ backgroundImage: GRAIN }} />
      {dark && <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at 50% 40%, transparent 55%, rgba(0,0,0,0.35) 100%)" }} />}
      {/* Brand hairlines */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#1C9BDA]/60 to-transparent" />
      <div className="absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-[#14B8A6]/30 to-transparent" />
    </div>
  );
}

const formatRate = (pairKey, liveVal) => {
  if (pairKey === "XAU/USD") return `$${Number(liveVal).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (pairKey === "BTC/USD") return `$${Math.round(liveVal).toLocaleString("en-US")}`;
  if (pairKey.includes("JPY") || pairKey.includes("INR")) return Number(liveVal).toFixed(2);
  return Number(liveVal).toFixed(4);
};

export default function CalmMacro3DStage({ onSelectTab, dark }) {
  const [currencies, setCurrencies] = useState(INITIAL_TRADING_PAIRS);
  const [selectedCode, setSelectedCode] = useState(INITIAL_TRADING_PAIRS[0].code);
  const selectedCurrency = currencies.find((c) => c.code === selectedCode) || currencies[0];

  // Live rates every 15 s, only while the tab is visible.
  useEffect(() => {
    let isMounted = true;
    const loadRates = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      fetchLiveForexRates()
        .then((rates) => {
          if (!isMounted || !rates) return;
          setCurrencies((prev) => prev.map((c) => (rates[c.pairKey] ? { ...c, rate: formatRate(c.pairKey, rates[c.pairKey]) } : c)));
        })
        .catch(() => { });
    };
    loadRates();
    const interval = setInterval(loadRates, 15000);
    document.addEventListener("visibilitychange", loadRates);
    return () => {
      isMounted = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", loadRates);
    };
  }, []);

  return (
    <div className="relative w-full rounded-[28px] overflow-hidden ring-1 ring-slate-200/80 dark:ring-white/10 shadow-[0_30px_90px_-40px_rgba(16,42,67,0.35)] dark:shadow-[0_40px_120px_-40px_rgba(0,0,0,0.8)] p-5 sm:p-8 lg:p-10 select-none isolate">
      <style>{`
        @keyframes ccAurora { 0% { transform: translate3d(-4%, -2%, 0) rotate(0deg); } 50% { transform: translate3d(4%, 3%, 0) rotate(8deg); } 100% { transform: translate3d(-4%, -2%, 0) rotate(0deg); } }
        .cc-aurora { background: conic-gradient(from 200deg at 70% 30%, transparent 0deg, rgba(28,155,218,0.16) 60deg, transparent 130deg, rgba(45,212,191,0.12) 220deg, transparent 300deg); filter: blur(40px); animation: ccAurora 22s ease-in-out infinite; will-change: transform; }
        @keyframes ccDraw { from { stroke-dashoffset: 900; } to { stroke-dashoffset: 0; } }
        .cc-goldline { stroke-dasharray: 900; animation: ccDraw 2.6s cubic-bezier(.22,.8,.2,1) both; }
        @media (prefers-reduced-motion: reduce) { .cc-aurora, .cc-goldline { animation: none; } }
      `}</style>

      <LuxuryBackdrop dark={dark} />

      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-8 items-center">
        {/* Left: editorial */}
        <div className="lg:col-span-7 space-y-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="px-3 py-1 rounded-full text-[11px] font-semibold tracking-wide bg-teal-500/10 text-teal-700 dark:text-teal-300 ring-1 ring-teal-500/25 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-pulse" />
              Institutional Macro Desk
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Discipline-Engineered Execution</span>
          </div>

          <div className="space-y-3">
            <h1 className="text-[28px] sm:text-4xl lg:text-[52px] font-black text-slate-900 dark:text-white tracking-tight leading-[1.08]">
              Macro Intelligence &amp; <br />
              <span className="bg-gradient-to-r from-[#1C9BDA] via-[#1C9BDA] to-[#14B8A6] bg-clip-text text-transparent">
                Discipline-First Trading.
              </span>
            </h1>
            <p className="text-[13px] sm:text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              Calm Capital unifies an institutional economic-calendar radar with a full-suite trading journal.
              Built for disciplined execution, capital preservation and zero revenge trading.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            {[
              { k: "Risk per trade", v: "Max 1%", s: "Of account equity", c: "text-emerald-600 dark:text-emerald-400" },
              { k: "Capital floor", v: "5% Daily Max", s: "Drawdown guarded", c: "text-[#1C9BDA]" },
              { k: "Target R:R", v: "Min 1 : 2.0", s: "Expectancy positive", c: "text-slate-900 dark:text-white" },
            ].map((m) => (
              <div key={m.k} className="p-3 sm:p-4 rounded-2xl bg-white/80 dark:bg-white/[0.04] ring-1 ring-slate-200/90 dark:ring-white/10 backdrop-blur-sm shadow-sm">
                <span className="text-[10px] sm:text-[11px] font-semibold sm:uppercase sm:tracking-[0.1em] text-slate-500 dark:text-slate-400 block leading-tight">{m.k}</span>
                <span className={`text-[13px] sm:text-lg font-black font-mono ${m.c} block mt-1 leading-tight`}>{m.v}</span>
                <span className="text-[9.5px] sm:text-[11px] text-slate-500 block leading-tight mt-0.5">{m.s}</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2 sm:gap-3 pt-1">
            <button
              onClick={() => onSelectTab("news")}
              className="px-2 sm:px-5 py-3 rounded-2xl bg-[#102A43] hover:bg-[#0B1F33] dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 font-bold text-xs shadow-[0_10px_30px_-12px_rgba(16,42,67,0.6)] transition-all flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer border-0 active:scale-[0.98]"
            >
              <Calendar className="w-4 h-4 text-teal-400 dark:text-teal-600 shrink-0" />
              <span className="truncate sm:hidden">News</span>
              <span className="hidden sm:inline">Economic News</span>
              <ArrowRight className="w-3.5 h-3.5 ml-1 shrink-0 hidden sm:inline" />
            </button>
            <button
              onClick={() => onSelectTab("journal")}
              className="px-2 sm:px-5 py-3 rounded-2xl bg-white hover:bg-slate-50 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] text-slate-900 dark:text-white font-bold text-xs ring-1 ring-slate-200 dark:ring-white/15 shadow-sm transition-all flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer border-0 active:scale-[0.98]"
            >
              <BookOpen className="w-4 h-4 text-[#1C9BDA] shrink-0" />
              <span className="truncate sm:hidden">Journal</span>
              <span className="hidden sm:inline">Journal Suite</span>
            </button>
            <button
              onClick={() => onSelectTab("calculator")}
              className="px-2 sm:px-5 py-3 rounded-2xl bg-teal-500/10 hover:bg-teal-500/15 text-teal-700 dark:text-teal-300 font-bold text-xs ring-1 ring-teal-500/30 transition-all flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer border-0 active:scale-[0.98]"
            >
              <Calculator className="w-4 h-4 shrink-0" />
              <span className="truncate sm:hidden">Calculator</span>
              <span className="hidden sm:inline">Profit Calculator</span>
            </button>
          </div>
        </div>

        {/* Right: rate board + selected pair */}
        <div className="lg:col-span-5 flex flex-col items-center lg:items-end w-full gap-3">
          <RateBoard selectedCurrency={selectedCurrency} onSelectCurrency={(c) => setSelectedCode(c.code)} currencies={currencies} />
          <div className="w-full max-w-[380px] p-4 rounded-2xl bg-white/85 dark:bg-[#131821]/85 ring-1 ring-slate-200/90 dark:ring-white/10 backdrop-blur-md shadow-sm">
            <div className="flex items-center gap-3">
              <PairBadge code={selectedCurrency.code} active />
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block truncate">
                  {selectedCurrency.name} · {selectedCurrency.session}
                </span>
                <span className="font-mono font-black text-slate-900 dark:text-white text-lg tabular-nums">
                  {selectedCurrency.code} <span className="text-[#1C9BDA] dark:text-sky-300">{selectedCurrency.rate}</span>
                </span>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-white/10 pt-2 mt-3 leading-relaxed">
              {selectedCurrency.description}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
