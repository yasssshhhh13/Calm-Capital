import React, { useCallback, useEffect, useState } from "react";
import { Users, Copy, Check, Loader2, Plus, Wallet, TrendingUp, BadgePercent, PauseCircle, PlayCircle, ShieldCheck, LogIn } from "lucide-react";
import { useAuth } from "./auth.jsx";
import { getFirebaseIdToken } from "./firebase.js";
import { formatPrice } from "./premium.jsx";

/**
 * /creator: Calm Capital creator (affiliate) dashboard.
 *  - Creators (Google email the owner registered) see their code(s), sales,
 *    revenue, commission earned, paid and owed.
 *  - Admins (ADMIN_EMAILS on the server) also create codes, pause them,
 *    change commission and record payouts.
 */
async function api(email, method, body, action) {
  const token = await getFirebaseIdToken(email);
  if (!token) throw new Error("Please sign in with Google again.");
  const r = await fetch(method === "GET" ? `/api/subscription?action=${action}` : "/api/subscription", {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.error || "Something went wrong.");
  return d;
}

const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

function Totals({ totals, admin = false }) {
  const list = totals?.length ? totals : [{ currency: "USD", sales: 0, revenue: 0, commission: 0, paid: 0, owed: 0 }];
  return list.map((t) => (
    <div key={t.currency} className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {[
        { icon: TrendingUp, label: "Sales", value: t.sales, tone: "bg-brand/10 text-brand" },
        { icon: Wallet, label: "Revenue", value: formatPrice(t.revenue, t.currency), tone: "bg-violet-500/10 text-violet-500" },
        { icon: BadgePercent, label: "Commission earned", value: formatPrice(t.commission, t.currency), tone: "bg-up/10 text-up" },
        { icon: Wallet, label: admin ? "Owed to creator" : "Owed to you", value: formatPrice(t.owed, t.currency), sub: `Paid ${formatPrice(t.paid, t.currency)}`, tone: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
      ].map(({ icon: I, label, value, sub, tone }) => (
        <div key={label} className="rounded-xl bg-panel-2/60 ring-1 ring-line p-3.5 flex items-center gap-3">
          <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tone}`}><I size={18} /></span>
          <span className="min-w-0">
            <span className="block text-[11px] text-muted">{label}</span>
            <span className="block font-display text-xl font-semibold text-ink tabular-nums leading-tight">{value}</span>
            {sub && <span className="block text-[10px] text-subtle">{sub}</span>}
          </span>
        </div>
      ))}
    </div>
  ));
}

function CodeCard({ report, admin, onChanged, email }) {
  const { creator, totals, sales, payouts } = report;
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [payAmt, setPayAmt] = useState("");
  const [payNote, setPayNote] = useState("");
  const [pct, setPct] = useState(String(creator.commissionPct));
  const link = `https://calmcapital.space/premium?code=${creator.code}`;
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  };
  const run = async (body) => {
    setBusy(true); setErr("");
    try { await api(email, "POST", body); await onChanged(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const cur = totals?.[0]?.currency || "USD";

  return (
    <div className="rounded-2xl border border-line bg-panel p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-lg font-bold text-ink tracking-wide">{creator.code}</span>
            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${creator.active ? "bg-up/10 text-up" : "bg-panel-2 text-muted"}`}>{creator.active ? "Active" : "Paused"}</span>
            <span className="text-[11px] text-muted">{creator.commissionPct}% commission</span>
          </div>
          <p className="text-xs text-muted mt-0.5 truncate">{creator.name}{admin ? ` · ${creator.email}` : ""} · since {fmtDate(creator.createdAt)}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => copy(link)} className="h-9 px-3 rounded-xl border border-line bg-panel hover:bg-panel-2 text-xs font-semibold text-ink flex items-center gap-1.5 cursor-pointer">
            {copied ? <Check size={14} className="text-up" /> : <Copy size={14} />} {copied ? "Copied" : "Copy link"}
          </button>
          {admin && (
            <button type="button" disabled={busy} onClick={() => run({ action: "admin-update", code: creator.code, active: !creator.active })}
              className="h-9 px-3 rounded-xl border border-line bg-panel hover:bg-panel-2 text-xs font-semibold text-ink flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
              {creator.active ? <PauseCircle size={14} /> : <PlayCircle size={14} />} {creator.active ? "Pause" : "Resume"}
            </button>
          )}
        </div>
      </div>

      <Totals totals={totals} admin={admin} />

      {admin && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl ring-1 ring-line p-3 flex items-end gap-2">
            <label className="flex-1 text-[11px] text-muted">Commission %
              <input value={pct} onChange={(e) => setPct(e.target.value)} inputMode="decimal" className="mt-1 w-full px-3 py-2 rounded-lg text-sm bg-panel-2 border border-line text-ink" />
            </label>
            <button type="button" disabled={busy} onClick={() => run({ action: "admin-update", code: creator.code, commissionPct: pct })} className="h-9 px-3 rounded-lg bg-ink text-panel text-xs font-semibold cursor-pointer disabled:opacity-60">Save</button>
          </div>
          <div className="rounded-xl ring-1 ring-line p-3 flex items-end gap-2">
            <label className="w-24 text-[11px] text-muted">Paid ({cur})
              <input value={payAmt} onChange={(e) => setPayAmt(e.target.value)} inputMode="decimal" placeholder="0.00" className="mt-1 w-full px-3 py-2 rounded-lg text-sm bg-panel-2 border border-line text-ink" />
            </label>
            <label className="flex-1 text-[11px] text-muted">Note
              <input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="e.g. UPI 18 Dec" className="mt-1 w-full px-3 py-2 rounded-lg text-sm bg-panel-2 border border-line text-ink" />
            </label>
            <button type="button" disabled={busy || !payAmt} onClick={async () => { await run({ action: "admin-payout", code: creator.code, amount: payAmt, currency: cur, note: payNote }); setPayAmt(""); setPayNote(""); }}
              className="h-9 px-3 rounded-lg bg-ink text-panel text-xs font-semibold cursor-pointer disabled:opacity-60">Record</button>
          </div>
        </div>
      )}
      {err && <p className="text-xs text-down">{err}</p>}

      <div>
        <p className="text-xs font-semibold text-ink mb-2">Recent sales</p>
        {sales.length === 0 ? (
          <p className="text-xs text-muted">No sales yet. Share your link or code: buyers get the same discount as our launch codes.</p>
        ) : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-xs min-w-[460px]">
              <thead><tr className="text-left text-muted border-b border-line">
                <th className="py-2 px-1 font-medium">Date</th><th className="py-2 px-1 font-medium">Plan</th><th className="py-2 px-1 font-medium">Buyer</th>
                <th className="py-2 px-1 font-medium text-right">Paid</th><th className="py-2 px-1 font-medium text-right">Your commission</th>
              </tr></thead>
              <tbody>
                {sales.map((s) => (
                  <tr key={s.paymentId} className="border-b border-line last:border-0">
                    <td className="py-2 px-1 text-muted whitespace-nowrap">{fmtDate(s.at)}</td>
                    <td className="py-2 px-1 text-ink capitalize">{s.plan}</td>
                    <td className="py-2 px-1 text-muted font-mono">{s.buyer}</td>
                    <td className="py-2 px-1 text-right text-ink tabular-nums">{formatPrice(s.amount, s.currency)}</td>
                    <td className="py-2 px-1 text-right text-up font-semibold tabular-nums">{formatPrice(Math.round((s.amount * (s.commissionPct || 0)) / 100), s.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {payouts?.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-ink mb-1.5">Payouts</p>
          <ul className="space-y-1 text-xs">
            {payouts.map((p, i) => (
              <li key={i} className="flex justify-between gap-3"><span className="text-muted">{fmtDate(p.at)}{p.note ? ` · ${p.note}` : ""}</span><span className="text-ink font-semibold tabular-nums">{formatPrice(p.amount, p.currency)}</span></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function suggestCode(name) {
  const base = String(name || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) || "CREATOR";
  return base + String(Math.floor(10 + Math.random() * 90));
}

function AdminCreate({ email, onCreated }) {
  const [name, setName] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [code, setCode] = useState("");
  const [pct, setPct] = useState("20");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    try {
      const d = await api(email, "POST", { action: "admin-create", name, email: cEmail, code: code || suggestCode(name), commissionPct: pct });
      setMsg(`Created ${d.creator.code}. Send it to ${d.creator.name}.`);
      setName(""); setCEmail(""); setCode("");
      await onCreated();
    } catch (er) { setMsg(er.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="rounded-2xl border border-brand/30 bg-brand/[0.04] p-4 sm:p-5 space-y-3">
      <p className="text-sm font-semibold text-ink flex items-center gap-2"><Plus size={16} className="text-brand" /> New creator code</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <label className="text-[11px] text-muted">Creator name
          <input required value={name} onChange={(e) => { setName(e.target.value); if (!code) setCode(""); }} placeholder="e.g. Rahul Trades" className="mt-1 w-full px-3 py-2 rounded-lg text-sm bg-panel border border-line text-ink" />
        </label>
        <label className="text-[11px] text-muted">Creator's Google email
          <input required type="email" value={cEmail} onChange={(e) => setCEmail(e.target.value)} placeholder="they sign in with this" className="mt-1 w-full px-3 py-2 rounded-lg text-sm bg-panel border border-line text-ink" />
        </label>
        <label className="text-[11px] text-muted">Code
          <div className="mt-1 flex gap-1.5">
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} placeholder="auto" maxLength={20} className="flex-1 min-w-0 px-3 py-2 rounded-lg text-sm font-mono bg-panel border border-line text-ink" />
            <button type="button" onClick={() => setCode(suggestCode(name))} className="px-2.5 rounded-lg border border-line bg-panel text-[11px] font-semibold text-ink cursor-pointer">Generate</button>
          </div>
        </label>
        <label className="text-[11px] text-muted">Commission %
          <input value={pct} onChange={(e) => setPct(e.target.value)} inputMode="decimal" className="mt-1 w-full px-3 py-2 rounded-lg text-sm bg-panel border border-line text-ink" />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className="h-10 px-4 rounded-xl bg-brand text-white text-sm font-semibold cursor-pointer disabled:opacity-60 flex items-center gap-1.5">{busy && <Loader2 size={14} className="animate-spin" />} Create code</button>
        {msg && <p className={`text-xs ${msg.startsWith("Created") ? "text-up" : "text-down"}`}>{msg}</p>}
      </div>
      <p className="text-[11px] text-subtle">Buyers using a creator code get the plan's code discount (monthly 55% off, yearly 75% off). Commission is on the amount actually paid. Payouts are made by you and recorded here.</p>
    </form>
  );
}

export function CreatorPage() {
  const { user, openAuthModal } = useAuth();
  const email = user?.email || "";
  const [mine, setMine] = useState(null);
  const [all, setAll] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!email) return;
    setLoading(true); setError("");
    try {
      const d = await api(email, "GET", null, "creator");
      setMine(d);
      if (d.isAdmin) setAll((await api(email, "GET", null, "admin")).reports || []);
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, [email]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-2xl border border-line bg-panel p-5 sm:p-7">
        <div aria-hidden="true" className="pointer-events-none absolute -top-32 -right-24 w-[26rem] h-[26rem] rounded-full" style={{ background: "radial-gradient(closest-side, rgb(139 92 246 / 0.14), transparent)" }} />
        <div className="relative flex items-start gap-4">
          <span className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 text-white bg-gradient-to-br from-violet-500 to-brand shadow-[0_8px_20px_rgb(139_92_246/0.35)]"><Users size={22} /></span>
          <div className="min-w-0">
            <h1 className="font-display text-2xl md:text-[28px] font-semibold text-ink tracking-tight">Creator dashboard</h1>
            <p className="text-sm text-muted mt-1 max-w-2xl leading-relaxed">Your Calm Capital Premium code, every sale made with it and the commission you've earned.</p>
          </div>
        </div>
      </div>

      {!email ? (
        <div className="rounded-2xl border border-dashed border-line bg-panel p-8 text-center space-y-3">
          <p className="text-sm text-muted">Sign in with the Google account you gave us to see your dashboard.</p>
          <button type="button" onClick={() => openAuthModal?.("signin")} className="h-10 px-4 rounded-xl bg-brand text-white text-sm font-semibold cursor-pointer inline-flex items-center gap-1.5"><LogIn size={15} /> Sign in with Google</button>
        </div>
      ) : loading && !mine ? (
        <div className="py-12 flex justify-center"><Loader2 className="animate-spin text-brand" /></div>
      ) : error ? (
        <p className="text-sm text-down">{error}</p>
      ) : (
        <>
          {mine?.isAdmin && (
            <div className="space-y-4">
              <p className="text-xs font-semibold text-muted uppercase tracking-wide flex items-center gap-1.5"><ShieldCheck size={14} /> Admin · all creators</p>
              <AdminCreate email={email} onCreated={load} />
              {(all || []).length === 0 ? <p className="text-sm text-muted">No creator codes yet.</p> : (all || []).map((r) => (
                <CodeCard key={r.creator.code} report={r} admin email={email} onChanged={load} />
              ))}
            </div>
          )}
          {!mine?.isAdmin && (mine?.reports || []).length === 0 && (
            <div className="rounded-2xl border border-dashed border-line bg-panel p-8 text-center">
              <p className="text-sm font-semibold text-ink">No creator code on this account</p>
              <p className="text-xs text-muted mt-1">Signed in as {email}. If you're a Calm Capital creator, ask us to link your code to this Google account.</p>
            </div>
          )}
          {!mine?.isAdmin && (mine?.reports || []).map((r) => (
            <CodeCard key={r.creator.code} report={r} email={email} onChanged={load} />
          ))}
        </>
      )}
    </div>
  );
}
