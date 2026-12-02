import React, { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, PlusCircle, TrendingUp } from "lucide-react";
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine,
} from "recharts";
import {
  computeAnalytics, breakdown, monthCalendar, latestTradeMonth, weekdayOf, WEEKDAYS,
} from "./journalAnalytics.js";

// ── formatting ──────────────────────────────────────────────────────────
const MINUS = "−";
export function money(v, { sign = false, decimals = 2 } = {}) {
  const n = Number(v) || 0;
  const s = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  if (n < 0) return `${MINUS}$${s}`;
  return `${sign && n > 0 ? "+" : ""}$${s}`;
}
function compact(v) {
  const n = Number(v) || 0;
  const a = Math.abs(n);
  const s = a >= 10000 ? `${(a / 1000).toFixed(0)}k` : a >= 1000 ? `${(a / 1000).toFixed(1)}k` : a.toFixed(0);
  return `${n < 0 ? MINUS : n > 0 ? "+" : ""}${s}`;
}
const tone = (v) => (v > 0 ? "text-up" : v < 0 ? "text-down" : "text-muted");
const ratio = (v) => (v === Infinity ? "∞" : (Number(v) || 0).toFixed(2));

function palette(dark) {
  return dark
    ? { brand: "#38b0ea", up: "#16c784", down: "#f05050", grid: "#242b37", axis: "#848d9c", panel: "#131821", line: "#242b37", ink: "#f2f4f7" }
    : { brand: "#1c9bda", up: "#059669", down: "#dc2626", grid: "#e9edf2", axis: "#8694a8", panel: "#ffffff", line: "#e2e8f0", ink: "#0b1220" };
}

function Card({ title, right, children, className = "" }) {
  return (
    <section className={`rounded-2xl bg-panel border border-line ${className}`}>
      {(title || right) && (
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 pt-4">
          <h3 className="text-sm font-semibold text-ink">{title}</h3>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

function Segmented({ value, onChange, options }) {
  return (
    <div className="inline-flex p-0.5 rounded-lg bg-panel-2 border border-line overflow-x-auto no-scrollbar max-w-full">
      {options.map(([k, label]) => (
        <button
          key={k}
          type="button"
          onClick={() => onChange(k)}
          className={`px-2.5 sm:px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
            value === k ? "bg-panel text-ink shadow-card" : "text-muted hover:text-ink"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// ── Equity + drawdown ───────────────────────────────────────────────────
function EquityTooltip({ active, payload, dark }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  const c = palette(dark);
  return (
    <div className="rounded-lg border px-3 py-2 text-xs shadow-pop" style={{ background: c.panel, borderColor: c.line, color: c.ink }}>
      <p className="font-medium">{p.n === 0 ? "Starting balance" : `Trade ${p.label}${p.pair ? ` · ${p.pair}` : ""}`}</p>
      {p.date && <p className="opacity-60">{p.date}</p>}
      <p className="font-mono mt-1">Equity {money(p.equity)}</p>
      {p.n > 0 && <p className="font-mono" style={{ color: p.pnl >= 0 ? c.up : c.down }}>Trade {money(p.pnl, { sign: true })}</p>}
      {p.drawdown < 0 && <p className="font-mono" style={{ color: c.down }}>Drawdown {money(p.drawdown)} ({MINUS}{Math.abs(p.drawdownPct).toFixed(2)}%)</p>}
    </div>
  );
}

function EquityChart({ a, start, dark }) {
  const c = palette(dark);
  const up = a.endEquity >= start;
  const stroke = up ? c.brand : c.down;
  const hasDD = a.maxDrawdown < 0;
  return (
    <div className="px-2 sm:px-3 pb-3">
      <div className="h-56 sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={a.curve} syncId="cc-equity" margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
            <defs>
              <linearGradient id="ccEquityFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={stroke} stopOpacity={0.22} />
                <stop offset="100%" stopColor={stroke} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={c.grid} vertical={false} />
            <XAxis dataKey="label" hide={hasDD} stroke={c.axis} fontSize={10} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis
              stroke={c.axis} fontSize={10} tickLine={false} axisLine={false} width={56}
              domain={["auto", "auto"]} tickFormatter={(v) => `$${Math.round(v).toLocaleString()}`}
            />
            <ReferenceLine y={start} stroke={c.axis} strokeDasharray="4 4" strokeOpacity={0.6} />
            <Tooltip content={<EquityTooltip dark={dark} />} cursor={{ stroke: c.axis, strokeOpacity: 0.4 }} />
            <Area type="monotone" dataKey="equity" stroke={stroke} strokeWidth={2} fill="url(#ccEquityFill)" dot={false} activeDot={{ r: 3.5 }} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {hasDD && (
        <div className="h-20 -mt-1">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={a.curve} syncId="cc-equity" margin={{ top: 4, right: 12, left: 4, bottom: 0 }}>
              <XAxis dataKey="label" stroke={c.axis} fontSize={10} tickLine={false} axisLine={false} minTickGap={24} />
              <YAxis stroke={c.axis} fontSize={10} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => `${v < 0 ? MINUS : ""}${Math.abs(Math.round(v))}%`} dataKey="drawdownPct" />
              <Tooltip content={() => null} cursor={{ stroke: c.axis, strokeOpacity: 0.4 }} />
              <Area type="stepAfter" dataKey="drawdownPct" stroke={c.down} strokeWidth={1.25} fill={c.down} fillOpacity={0.14} dot={false} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

function StatRow({ label, value, valueClass = "text-ink", hint }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2 border-b border-line last:border-0">
      <span className="text-xs text-muted">{label}</span>
      <span className="text-right">
        <span className={`font-mono text-[13px] font-semibold ${valueClass}`}>{value}</span>
        {hint && <span className="block text-[10px] text-subtle">{hint}</span>}
      </span>
    </div>
  );
}

// ── Breakdown table ─────────────────────────────────────────────────────
const DIMENSIONS = [
  ["setup", "Setup", (t) => t.strategy],
  ["pair", "Pair", (t) => t.pair],
  ["session", "Session", (t) => t.session],
  ["weekday", "Weekday", weekdayOf],
  ["side", "Direction", (t) => (t.type === "SHORT" ? "Short" : t.type === "LONG" ? "Long" : t.type)],
  ["mindset", "Mindset", (t) => t.psychology],
];

function Breakdown({ trades }) {
  const [dim, setDim] = useState("setup");
  const rows = useMemo(() => {
    const d = DIMENSIONS.find((x) => x[0] === dim);
    const r = breakdown(trades, d[2]);
    if (dim === "weekday") r.sort((a, b) => WEEKDAYS.indexOf(a.key) - WEEKDAYS.indexOf(b.key));
    return r;
  }, [trades, dim]);
  const maxAbs = rows.reduce((m, r) => Math.max(m, Math.abs(r.net)), 0) || 1;

  return (
    <Card
      title="Performance breakdown"
      right={<Segmented value={dim} onChange={setDim} options={DIMENSIONS.map(([k, l]) => [k, l])} />}
      className="overflow-hidden"
    >
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] text-muted border-b border-line">
              <th className="text-left font-medium px-4 sm:px-5 py-2">{DIMENSIONS.find((x) => x[0] === dim)[1]}</th>
              <th className="text-right font-medium px-2 py-2">Trades</th>
              <th className="text-left font-medium px-2 py-2 w-[30%] min-w-[120px]">Win rate</th>
              <th className="text-right font-medium px-2 py-2 hidden sm:table-cell">Avg / trade</th>
              <th className="text-right font-medium px-4 sm:px-5 py-2">Net P&amp;L</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={5} className="px-5 py-8 text-center text-xs text-muted">Close a trade to see this breakdown.</td></tr>
            )}
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-line last:border-0 hover:bg-panel-2/60">
                <td className="px-4 sm:px-5 py-2.5 max-w-[180px] truncate" title={r.key}><span className="text-ink font-medium">{r.key}</span></td>
                <td className="px-2 py-2.5 text-right font-mono text-muted">{r.count}</td>
                <td className="px-2 py-2.5">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 rounded-full bg-down/15 overflow-hidden">
                      <div className="h-full rounded-full bg-up" style={{ width: `${r.winRate}%` }} />
                    </div>
                    <span className="font-mono text-xs text-ink w-10 text-right">{Math.round(r.winRate)}%</span>
                  </div>
                </td>
                <td className="px-2 py-2.5 text-right hidden sm:table-cell"><span className={`font-mono ${tone(r.avg)}`}>{money(r.avg, { sign: true })}</span></td>
                <td className="px-4 sm:px-5 py-2.5 text-right">
                  <span className={`font-mono font-semibold ${tone(r.net)}`}>{money(r.net, { sign: true })}</span>
                  <div className={`h-0.5 mt-1 ml-auto rounded-full ${r.net >= 0 ? "bg-up/60" : "bg-down/60"}`} style={{ width: `${(Math.abs(r.net) / maxAbs) * 100}%` }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

// ── P&L calendar ────────────────────────────────────────────────────────
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function PnlCalendar({ trades, onSelectDay }) {
  const initial = useMemo(() => latestTradeMonth(trades), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [ym, setYm] = useState(initial);
  const cal = useMemo(() => monthCalendar(trades, ym.year, ym.month), [trades, ym]);
  const shift = (d) => setYm(({ year, month }) => {
    const m = month + d;
    return { year: year + Math.floor(m / 12), month: ((m % 12) + 12) % 12 };
  });

  const cellStyle = (d) => {
    if (!d || !d.count) return undefined;
    if (d.pnl === 0) return undefined;
    const k = 0.1 + 0.3 * Math.min(1, Math.abs(d.pnl) / (cal.maxAbs || 1));
    const v = d.pnl > 0 ? "--cc-up" : "--cc-down";
    return { background: `rgb(var(${v}) / ${k.toFixed(3)})`, borderColor: `rgb(var(${v}) / ${(k + 0.15).toFixed(3)})` };
  };

  return (
    <Card
      title={
        <span className="flex items-center gap-1">
          <button type="button" aria-label="Previous month" onClick={() => shift(-1)} className="w-7 h-7 rounded-md flex items-center justify-center text-muted hover:text-ink hover:bg-panel-2 cursor-pointer"><ChevronLeft size={16} /></button>
          <span className="min-w-[128px] text-center">{MONTHS[ym.month]} {ym.year}</span>
          <button type="button" aria-label="Next month" onClick={() => shift(1)} className="w-7 h-7 rounded-md flex items-center justify-center text-muted hover:text-ink hover:bg-panel-2 cursor-pointer"><ChevronRight size={16} /></button>
        </span>
      }
      right={
        <div className="text-right">
          <p className={`font-mono text-sm font-semibold ${tone(cal.net)}`}>{money(cal.net, { sign: true })}</p>
          <p className="text-[11px] text-muted">{cal.tradeCount} trades · {cal.greenDays} green / {cal.redDays} red days</p>
        </div>
      }
    >
      <div className="p-3 sm:p-5 pt-3">
        <div className="grid grid-cols-7 sm:grid-cols-8 gap-1 sm:gap-1.5 text-[10px] sm:text-[11px] text-muted pb-1.5">
          {WEEKDAYS.map((w) => <div key={w} className="text-center">{w}</div>)}
          <div className="hidden sm:block text-center">Week</div>
        </div>
        <div className="space-y-1 sm:space-y-1.5">
          {cal.weeks.map((w, wi) => (
            <div key={wi} className="grid grid-cols-7 sm:grid-cols-8 gap-1 sm:gap-1.5">
              {w.days.map((d, di) => d ? (
                <button
                  type="button"
                  key={di}
                  disabled={!d.count}
                  onClick={() => d.count && onSelectDay?.(d.date)}
                  title={d.count ? `${d.date}: ${money(d.pnl, { sign: true })} · ${d.count} trade${d.count > 1 ? "s" : ""}${d.pairs.length ? ` · ${d.pairs.join(", ")}` : ""}` : d.date}
                  style={cellStyle(d)}
                  className={`h-12 sm:h-16 rounded-md sm:rounded-lg border p-1 sm:p-1.5 flex flex-col justify-between text-left transition-colors ${
                    d.count ? "border-line cursor-pointer hover:ring-1 hover:ring-brand/40" : "border-line/60 bg-panel-2/40 cursor-default"
                  }`}
                >
                  <span className="text-[10px] sm:text-[11px] text-muted leading-none">{d.day}</span>
                  {d.count > 0 && (
                    <span className="leading-none">
                      <span className={`block font-mono text-[10px] sm:text-xs font-semibold ${tone(d.pnl)}`}>
                        <span className="sm:hidden">{compact(d.pnl)}</span>
                        <span className="hidden sm:inline">{money(d.pnl, { sign: true, decimals: 0 })}</span>
                      </span>
                      <span className="hidden sm:block text-[10px] text-muted mt-0.5">{d.count} trade{d.count > 1 ? "s" : ""}</span>
                    </span>
                  )}
                </button>
              ) : <div key={di} />)}
              <div className="hidden sm:flex h-16 rounded-lg bg-panel-2 border border-line flex-col justify-center items-end px-2">
                <span className={`font-mono text-xs font-semibold ${w.count ? tone(w.pnl) : "text-subtle"}`}>{w.count ? money(w.pnl, { sign: true, decimals: 0 }) : "—"}</span>
                {w.count > 0 && <span className="text-[10px] text-muted">{w.count} trade{w.count > 1 ? "s" : ""}</span>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

// ── Main analytics block ────────────────────────────────────────────────
export default function JournalAnalytics({ trades, startingBalance, dark, onAddTrade }) {
  const start = Number(startingBalance) || 0;
  const a = useMemo(() => computeAnalytics(trades, start), [trades, start]);
  const change = a.endEquity - start;
  const changePct = start > 0 ? (change / start) * 100 : 0;

  if (a.closedCount === 0) {
    return (
      <Card>
        <div className="p-8 flex flex-col items-center text-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-brand/10 text-brand flex items-center justify-center"><TrendingUp size={20} /></div>
          <div>
            <p className="text-sm font-semibold text-ink">Your analytics start with your first closed trade</p>
            <p className="text-xs text-muted mt-1 max-w-sm">
              Equity curve, drawdown, expectancy and a breakdown by setup, pair and session appear here automatically.
              Starting balance: <span className="font-mono text-ink">{money(start)}</span>.
            </p>
          </div>
          {onAddTrade && (
            <button type="button" onClick={onAddTrade} className="mt-1 h-9 px-4 rounded-lg bg-brand text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-brand/90 cursor-pointer">
              <PlusCircle size={14} /> Log a trade
            </button>
          )}
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card
          className="lg:col-span-2"
          title="Equity curve"
          right={
            <div className="text-right">
              <p className="font-mono text-sm font-semibold text-ink">{money(a.endEquity)}</p>
              <p className={`text-[11px] font-mono ${tone(change)}`}>{money(change, { sign: true })} ({change >= 0 ? "+" : MINUS}{Math.abs(changePct).toFixed(2)}%)</p>
            </div>
          }
        >
          <EquityChart a={a} start={start} dark={dark} />
        </Card>

        <Card title="Performance">
          <div className="px-4 sm:px-5 pb-3 pt-1">
            <StatRow label="Expectancy / trade" value={money(a.expectancy, { sign: true })} valueClass={tone(a.expectancy)} />
            <StatRow label="Avg win / avg loss" value={`${money(a.avgWin)} / ${money(a.avgLoss)}`} hint={`Payoff ratio ${ratio(a.payoff)}`} />
            <StatRow label="Profit factor" value={ratio(a.profitFactor)} valueClass={a.profitFactor >= 1 ? "text-up" : "text-down"} />
            <StatRow label="Largest win / loss" value={<><span className="text-up">{money(a.largestWin, { sign: true })}</span> <span className="text-subtle">/</span> <span className="text-down">{money(a.largestLoss)}</span></>} />
            <StatRow label="Max drawdown" value={a.maxDrawdown < 0 ? `${money(a.maxDrawdown)}` : "None"} valueClass={a.maxDrawdown < 0 ? "text-down" : "text-up"} hint={a.maxDrawdown < 0 ? `${MINUS}${Math.abs(a.maxDrawdownPct).toFixed(2)}% from peak` : undefined} />
            <StatRow label="Best streak / worst streak" value={`${a.maxWinStreak}W / ${a.maxLossStreak}L`} hint={a.currentStreak.type ? `Now: ${a.currentStreak.count}${a.currentStreak.type}` : undefined} />
            <StatRow label="Green days" value={`${a.greenDays} of ${a.tradingDays}`} hint={a.bestDay ? `Best ${money(a.bestDay.pnl, { sign: true })} · worst ${money(a.worstDay.pnl, { sign: true })}` : undefined} />
          </div>
        </Card>
      </div>

      <Breakdown trades={trades} />
    </div>
  );
}
