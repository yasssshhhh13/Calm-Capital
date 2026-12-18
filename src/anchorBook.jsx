// Anchor book on the IPO detail page (mainboard only).
// Free: the validated summary stored on the IPO (ipo.anchor) — amount, number
// of anchors, price, share of issue and the lock-in end dates.
// Premium: the full anchor investor list from /api/subscription?action=anchors.
// Every figure comes from scripts/sync-anchor-book.mjs, which drops anything
// that doesn't add up; missing figures are simply not shown.
import React, { useEffect, useState } from "react";
import { Landmark, Loader2, LockOpen } from "lucide-react";
import { useAuth } from "./auth.jsx";
import { getFirebaseIdToken } from "./firebase.js";
import { usePremium, ScoreLockPanel } from "./premium.jsx";

const n = (v, d = 2) => Number(v).toLocaleString("en-IN", { maximumFractionDigits: d });
const cr = (v) => `₹${n(v, v >= 100 ? 0 : 2)} Cr`;
const pct = (v) => `${n(v, 2)}%`;
const dateText = (ymd) => {
  try { return new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); } catch { return ymd; }
};
const TYPE_LABEL = { mf: "Mutual fund", insurance: "Insurance" };

function Tile({ label, value }) {
  return (
    <div className="rounded-xl bg-panel-2/60 ring-1 ring-line p-2.5 min-w-0">
      <p className="text-[10px] text-muted">{label}</p>
      <p className="text-[15px] font-semibold text-ink tabular-nums mt-0.5 truncate">{value}</p>
    </div>
  );
}

function AnchorList({ ipo, a }) {
  const { user } = useAuth();
  const { locked } = usePremium();
  const [state, setState] = useState({ loading: true });
  const [all, setAll] = useState(false);
  const id = ipo.id;

  useEffect(() => {
    if (locked || !id || !user?.email) return;
    let alive = true;
    setState({ loading: true });
    (async () => {
      try {
        const token = await getFirebaseIdToken(user.email);
        const r = await fetch(`/api/subscription?action=anchors&id=${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${token}` } });
        const d = await r.json().catch(() => null);
        if (alive) setState(r.ok && d ? { data: d } : { error: d?.error || "Could not load the anchor list." });
      } catch {
        if (alive) setState({ error: "Could not load the anchor list." });
      }
    })();
    return () => { alive = false; };
  }, [locked, id, user?.email]);

  if (locked) {
    return (
      <div className="px-4 pb-4">
        <ScoreLockPanel title={`All ${a.count} anchor investors`} subtitle="Every anchor by name, how much each put in, and how much came from mutual funds and insurers." />
      </div>
    );
  }
  if (state.loading) return <div className="px-4 pb-4 flex items-center gap-2 text-xs text-muted"><Loader2 size={14} className="animate-spin" /> Loading anchor investors…</div>;
  if (state.error) return <p className="px-4 pb-4 text-xs text-down">{state.error}</p>;
  const d = state.data;
  if (!d || d.status !== "ok") return null;

  const mf = d.investors.filter((r) => r.type === "mf").reduce((s, r) => s + r.amountCr, 0);
  const ins = d.investors.filter((r) => r.type === "insurance").reduce((s, r) => s + r.amountCr, 0);
  const share = (v) => Math.round((v / d.amountCr) * 100);
  const rows = all ? d.investors : d.investors.slice(0, 10);

  return (
    <div className="border-t border-line" data-testid="anchor-list">
      <div className="px-4 pt-3 flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-ink flex items-center gap-1.5"><LockOpen size={13} className="text-emerald-500" /> All {d.count} anchor investors</p>
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full ring-1 ring-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">Premium</span>
      </div>
      {(mf > 0 || ins > 0) && (
        <div className="px-4 pt-2.5">
          <div className="h-2 rounded-full bg-panel-2 ring-1 ring-line overflow-hidden flex">
            <div className="h-full bg-emerald-500" style={{ width: `${(mf / d.amountCr) * 100}%` }} />
            <div className="h-full bg-sky-500" style={{ width: `${(ins / d.amountCr) * 100}%` }} />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-[11px] text-muted">
            {mf > 0 && <span><span className="inline-block w-2 h-2 rounded-full bg-emerald-500 mr-1" />Mutual funds {cr(mf)} ({share(mf)}%)</span>}
            {ins > 0 && <span><span className="inline-block w-2 h-2 rounded-full bg-sky-500 mr-1" />Insurers {cr(ins)} ({share(ins)}%)</span>}
            <span><span className="inline-block w-2 h-2 rounded-full bg-panel-2 ring-1 ring-line mr-1" />Others {cr(d.amountCr - mf - ins)}</span>
          </div>
        </div>
      )}
      <div className="mt-2.5 overflow-x-auto">
        <table className="w-full text-[11px] border-collapse min-w-[460px]">
          <thead>
            <tr className="text-left text-muted border-y border-line bg-panel-2/40">
              <th className="px-3 py-2 font-medium">Anchor investor</th>
              <th className="px-3 py-2 font-medium text-right">Amount</th>
              <th className="px-3 py-2 font-medium text-right">Shares</th>
              <th className="px-3 py-2 font-medium text-right">% of anchor</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.name + i} className="border-t border-line/60">
                <td className="px-3 py-2 text-ink">
                  <span className="font-medium">{r.name}</span>
                  <div className="text-[10px] text-muted mt-0.5">{r.group}{TYPE_LABEL[r.type] ? ` · ${TYPE_LABEL[r.type]}` : ""}</div>
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-ink font-semibold whitespace-nowrap">{cr(r.amountCr)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">{n(r.shares, 0)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">{pct(r.pctOfAnchor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {d.investors.length > 10 && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mx-4 mt-2 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline">
          {all ? "Show top 10" : `Show all ${d.investors.length}`}
        </button>
      )}
      <p className="px-4 pt-2 pb-3 text-[10px] text-subtle leading-relaxed">
        Mutual fund and insurer totals count only investors whose name or group says so, so the real figures can be higher.
      </p>
    </div>
  );
}

export function AnchorBook({ ipo, full = false }) {
  const a = ipo?.anchor;
  if (ipo?.type !== "Mainboard" || !a || !(a.amountCr > 0) || !(a.count > 0)) return null;

  return (
    <div className={`${full ? "rounded-3xl" : "mx-6 my-3 rounded-2xl"} border border-line bg-panel overflow-hidden`} data-testid="anchor-book">
      <div className="p-4 pb-3 flex items-start gap-2.5">
        <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-gradient-to-br from-indigo-500 to-sky-500 text-white"><Landmark size={15} /></span>
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-ink">Anchor investors</h4>
          <p className="text-[11px] text-muted mt-0.5 leading-snug">Large institutions that bought shares on {dateText(a.bidDate)}, before bidding opened, at ₹{n(a.price)} a share.</p>
        </div>
      </div>

      <div className={`grid gap-2 px-4 ${a.pctIssue != null ? "grid-cols-3" : "grid-cols-2"}`}>
        <Tile label="Raised from anchors" value={cr(a.amountCr)} />
        <Tile label="Anchor investors" value={n(a.count, 0)} />
        {a.pctIssue != null && <Tile label="Share of the IPO" value={pct(a.pctIssue)} />}
      </div>

      <div className="px-4 pt-3 pb-4">
        <p className="text-[11px] font-semibold text-ink mb-1.5">When anchors can sell</p>
        {a.lockEnd30 ? (
          <div className="rounded-xl ring-1 ring-line divide-y divide-line">
            {[[a.lockEnd30, 30, a.locked30], [a.lockEnd90, 90, a.locked90]].map(([date, days, shares]) => (
              <div key={days} className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
                <span className="text-muted">Half of anchor shares{shares ? <span className="text-subtle"> ({n(shares, 0)})</span> : null} · {days}-day lock-in ends</span>
                <span className="font-semibold text-ink tabular-nums whitespace-nowrap">{dateText(date)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-muted">Lock-in dates will appear once the allotment date is confirmed.</p>
        )}
        <p className="text-[10px] text-subtle mt-2 leading-relaxed">
          {a.lockEnd30 && !a.allotmentDone ? `Counted from the allotment date (${dateText(a.allotment)}), so these move if allotment moves. ` : ""}
          Anchors can sell after the lock-in ends; that doesn't mean they will. Anchor interest doesn't guarantee listing gains.
          {a.source ? <> Source: <a href={a.source} target="_blank" rel="noopener noreferrer" className="underline">Chittorgarh</a> (anchor allocation).</> : null}
        </p>
      </div>

      <AnchorList ipo={ipo} a={a} />
    </div>
  );
}
