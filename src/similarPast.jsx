// Premium: "Similar past IPOs" on the IPO detail page. The 5 past NSE mainboard
// IPOs most like this one (score tests, subscription, valuation) side by side,
// with how each actually listed. Data comes from /api/subscription?action=similar
// (members only), so nothing here is in the public bundle.
import React, { useEffect, useState } from "react";
import { History, Check, X, Clock, Loader2 } from "lucide-react";
import { useAuth } from "./auth.jsx";
import { getFirebaseIdToken } from "./firebase.js";
import { usePremium, ScoreLockPanel } from "./premium.jsx";

const num = (v, d = 1) => (v == null || !Number.isFinite(Number(v)) ? "—" : Number(v).toLocaleString("en-IN", { maximumFractionDigits: d }));
const x = (v) => (v == null ? "—" : `${num(v, 1)}x`);
const pct = (v) => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%`);
const crs = (v) => (v == null ? "—" : `₹${num(v, 0)} Cr`);
const rs = (v) => (v == null ? "—" : `₹${num(v, 2)}`);
const tone = (v) => (v == null ? "text-subtle" : v > 0 ? "text-up" : v < 0 ? "text-down" : "text-muted");
const month = (d) => {
  try { return new Date(d + "T00:00:00+05:30").toLocaleDateString("en-IN", { month: "short", year: "numeric" }); } catch { return d; }
};

function Mark({ v }) {
  if (v === true) return <span className="inline-flex w-5 h-5 rounded-full bg-up/15 text-up items-center justify-center"><Check size={12} strokeWidth={3} /></span>;
  if (v === false) return <span className="inline-flex w-5 h-5 rounded-full bg-down/15 text-down items-center justify-center"><X size={12} strokeWidth={3} /></span>;
  return <span className="inline-flex w-5 h-5 rounded-full bg-panel-2 text-subtle ring-1 ring-line items-center justify-center" title="Not known"><Clock size={11} /></span>;
}

const ROWS = [
  { group: "CalmCapital tests" },
  { label: "Score", cur: (c) => `${c.score}/100`, past: (m) => `${m.score}/100`, strong: true },
  { label: "Investor demand", node: (o) => <Mark v={o.tests.demand} /> },
  { label: "Financials & valuation", node: (o) => <Mark v={o.tests.fin} /> },
  { label: "QIB ≥ 50x", node: (o) => <Mark v={o.tests.qib} /> },
  { group: "Subscription" },
  { label: "QIB", cur: (c) => x(c.qib), past: (m) => x(m.qib) },
  { label: "NII", cur: (c) => x(c.nii), past: (m) => x(m.nii) },
  { label: "Retail", cur: (c) => x(c.retail), past: (m) => x(m.retail) },
  { label: "Total", cur: (c) => x(c.total), past: (m) => x(m.total) },
  { group: "Financials" },
  { label: "P/E", cur: (c) => (c.pe ? `${num(c.pe)}x` : "—"), past: (m) => (m.pe ? `${num(m.pe)}x` : "—") },
  { label: "Profit margin", cur: (c) => (c.margin == null ? "—" : `${num(c.margin)}%`), past: (m) => (m.margin == null ? "—" : `${num(m.margin)}%`) },
  { label: "ROE", cur: (c) => (c.roe == null ? "—" : `${num(c.roe)}%`), past: (m) => (m.roe == null ? "—" : `${num(m.roe)}%`) },
  { label: "Revenue", cur: (c) => crs(c.revenue), past: (m) => crs(m.revenue) },
  { label: "Profit", cur: (c) => crs(c.pat), past: (m) => crs(m.pat) },
  { group: "Issue & listing" },
  { label: "Issue size", cur: (c) => crs(c.issueSize), past: (m) => crs(m.issueSize) },
  { label: "Issue price", cur: (c) => rs(c.issuePrice), past: (m) => rs(m.issuePrice) },
  { label: "Listing-day open", cur: () => "—", past: (m) => <span>{rs(m.open)} <span className={tone(m.openPct)}>({pct(m.openPct)})</span></span> },
  { label: "Listing-day close", cur: () => "—", past: (m) => <span className={`font-semibold ${tone(m.closePct)}`}>{pct(m.closePct)}</span>, strong: true },
];

export function SimilarPastIpos({ ipo, full = false }) {
  const { user } = useAuth();
  const { locked } = usePremium();
  const [state, setState] = useState({ loading: true });
  const id = ipo?.id;
  const mainboard = ipo?.type === "Mainboard";

  useEffect(() => {
    if (locked || !mainboard || !id || !user?.email) return;
    let alive = true;
    setState({ loading: true });
    (async () => {
      try {
        const token = await getFirebaseIdToken(user.email);
        const r = await fetch(`/api/subscription?action=similar&id=${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${token}` } });
        const d = await r.json().catch(() => null);
        if (!alive) return;
        setState(r.ok && d ? { data: d } : { error: d?.error || "Could not load similar IPOs." });
      } catch {
        if (alive) setState({ error: "Could not load similar IPOs." });
      }
    })();
    return () => { alive = false; };
  }, [locked, mainboard, id, user?.email]);

  if (!mainboard) return null;
  if (locked) return <div className={full ? "" : "mx-6 my-3"}><ScoreLockPanel title="Similar past IPOs" /></div>;

  const d = state.data;
  return (
    <div className={`${full ? "rounded-3xl" : "mx-6 my-3 rounded-2xl"} border border-line bg-panel overflow-hidden`} data-testid="similar-past">
      <div className="p-4 pb-3 flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-gradient-to-br from-emerald-500 to-teal-500 text-white"><History size={15} /></span>
          <div className="min-w-0">
            <h4 className="text-sm font-semibold text-ink">Similar past IPOs</h4>
            <p className="text-[11px] text-muted mt-0.5 leading-snug">The 5 past IPOs most like this one, side by side, and how they actually listed.</p>
          </div>
        </div>
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full ring-1 ring-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">Premium</span>
      </div>

      {state.loading && <div className="px-4 pb-4 flex items-center gap-2 text-xs text-muted"><Loader2 size={14} className="animate-spin" /> Finding similar IPOs…</div>}
      {state.error && <p className="px-4 pb-4 text-xs text-down">{state.error}</p>}
      {d && d.status !== "ok" && <p className="px-4 pb-4 text-xs text-subtle">{d.reason}</p>}

      {d && d.status === "ok" && (
        <>
          <div className="grid grid-cols-3 gap-2 px-4">
            <div className="rounded-xl bg-panel-2/60 ring-1 ring-line p-2.5">
              <p className="text-[10px] text-muted">Listed above issue price</p>
              <p className="text-lg font-semibold text-ink tabular-nums mt-0.5">{d.summary.listedUp} <span className="text-xs text-muted font-normal">of {d.summary.count}</span></p>
            </div>
            <div className="rounded-xl bg-panel-2/60 ring-1 ring-line p-2.5">
              <p className="text-[10px] text-muted">Median listing-day gain</p>
              <p className={`text-lg font-semibold tabular-nums mt-0.5 ${tone(d.summary.medianClosePct)}`}>{pct(d.summary.medianClosePct)}</p>
            </div>
            <div className="rounded-xl bg-panel-2/60 ring-1 ring-line p-2.5">
              <p className="text-[10px] text-muted">Range</p>
              <p className="text-[13px] font-semibold tabular-nums mt-1"><span className={tone(d.summary.worst)}>{pct(d.summary.worst)}</span> <span className="text-subtle font-normal">to</span> <span className={tone(d.summary.best)}>{pct(d.summary.best)}</span></p>
            </div>
          </div>

          <div className="mt-3 overflow-x-auto border-t border-line">
            <table className="w-full text-[11px] border-collapse min-w-[640px]">
              <thead>
                <tr className="text-left">
                  <th className="sticky left-0 z-10 bg-panel px-3 py-2 font-medium text-muted min-w-[112px]"> </th>
                  <th className="px-3 py-2 font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-500/[0.07] align-bottom min-w-[96px]">
                    This IPO<div className="text-[10px] font-normal text-muted">{d.provisional ? "so far" : "final"}</div>
                  </th>
                  {d.matches.map((m) => (
                    <th key={m.name + m.listed} className="px-3 py-2 font-semibold text-ink align-bottom min-w-[96px]">
                      <span className="line-clamp-2 leading-snug">{m.name}</span>
                      <div className="text-[10px] font-normal text-muted">Listed {month(m.listed)}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ROWS.map((row, i) => row.group ? (
                  <tr key={"g" + i}><td colSpan={2 + d.matches.length} className="sticky left-0 bg-panel-2/40 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-subtle">{row.group}</td></tr>
                ) : (
                  <tr key={row.label} className={`border-t border-line/60 ${row.strong ? "bg-panel-2/30" : ""}`}>
                    <td className="sticky left-0 z-10 bg-panel px-3 py-2 text-muted whitespace-nowrap">{row.label}</td>
                    <td className="px-3 py-2 text-ink tabular-nums bg-emerald-500/[0.05] font-medium">{row.node ? row.node(d.current) : row.cur(d.current)}</td>
                    {d.matches.map((m) => (
                      <td key={m.name + m.listed} className={`px-3 py-2 text-ink tabular-nums ${row.strong ? "font-semibold" : ""}`}>{row.node ? row.node(m) : row.past(m)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-4 py-3 text-[10px] text-subtle leading-relaxed border-t border-line">
            {d.mode === "fundamentals" ? "While bidding is open, IPOs are matched on financials, valuation and issue size; subscription joins the match once bidding closes. " : "Matched on all 3 tests, final subscription and valuation. "}
            Listing-day prices are NSE open and close vs the issue price. Past results, not a prediction. Educational, not investment advice.
          </p>
        </>
      )}
    </div>
  );
}
