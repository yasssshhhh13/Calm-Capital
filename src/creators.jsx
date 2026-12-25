import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Users, Copy, Check, Loader2, Plus, Wallet, TrendingUp, BadgePercent, PauseCircle, PlayCircle, ShieldCheck, LogIn,
  Crown, Sparkles, Share2, MessageCircle, Send, Trophy, Gift, Link2, Award, ChevronDown, Rocket, Mail, BarChart3,
  CircleDollarSign, Clock, Star, Zap, ArrowUpRight, Receipt, Medal, Instagram, X,
} from "lucide-react";

const CREATOR_INSTAGRAM = "calmcapital_space";
const CREATOR_EMAIL = "calmcapital.in@gmail.com";
import { useAuth } from "./auth.jsx";
import { getFirebaseIdToken } from "./firebase.js";
import { formatPrice, usePremium } from "./premium.jsx";

/**
 * /creator: Calm Capital creator (affiliate) dashboard.
 *  - Creators (Google email the owner registered) see their code, how many
 *    people used it, how many bought, and first name + partly hidden email of
 *    people who were told so at checkout. No money figures: the server never
 *    sends them (commission is agreed with each creator personally).
 *  - Admins (ADMIN_EMAILS on the server) also see every creator, create codes,
 *    rename or pause them, change commission and record payouts.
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
const commissionOf = (s) => Math.round(((s.amount || 0) * (s.commissionPct || 0)) / 100);
const shareLink = (code) => `https://calmcapital.space/premium?code=${code}`;

function useCopy() {
  const [copied, setCopied] = useState("");
  const copy = async (text, key) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(""), 1600); } catch { /* ignore */ }
  };
  return [copied, copy];
}

// Purely cosmetic milestones by number of sales.
const MILESTONES = [
  { at: 1, label: "First sale", icon: Star },
  { at: 10, label: "Rising", icon: Zap },
  { at: 25, label: "Pro", icon: Award },
  { at: 50, label: "Elite", icon: Medal },
  { at: 100, label: "Legend", icon: Trophy },
];
function tierFor(sales) {
  let cur = null;
  for (const m of MILESTONES) if (sales >= m.at) cur = m;
  const next = MILESTONES.find((m) => sales < m.at) || null;
  return { cur, next };
}

function totalFor(totals, fallbackCur) {
  return totals?.[0] || { currency: fallbackCur, sales: 0, revenue: 0, commission: 0, paid: 0, owed: 0 };
}

// ── Hero: the creator's code, link and headline earnings ──────────────────
function CreatorHero({ creator, total, admin, counts }) {
  const [copied, copy] = useCopy();
  const link = shareLink(creator.code);
  const msg = `Get Calm Capital Premium with my code ${creator.code}: ${link}`;
  const { cur: tier } = tierFor(counts ? counts.purchased : total.sales);
  const TierIcon = tier?.icon || Sparkles;
  const nativeShare = async () => {
    try { if (navigator.share) await navigator.share({ title: "Calm Capital Premium", text: msg, url: link }); else copy(link, "link"); } catch { /* cancelled */ }
  };

  return (
    <div className="relative overflow-hidden rounded-3xl p-5 sm:p-7 text-white bg-[#0b0f1a] ring-1 ring-white/10 shadow-[0_20px_60px_-20px_rgb(15_23_42/0.6)]">
      <div aria-hidden="true" className="pointer-events-none absolute -top-40 -right-32 w-[30rem] h-[30rem] rounded-full" style={{ background: "radial-gradient(closest-side, rgb(245 158 11 / 0.22), transparent)" }} />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-48 -left-24 w-[28rem] h-[28rem] rounded-full" style={{ background: "radial-gradient(closest-side, rgb(139 92 246 / 0.22), transparent)" }} />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "linear-gradient(rgb(255 255 255) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255) 1px, transparent 1px)", backgroundSize: "32px 32px" }} />

      <div className="relative grid gap-6 lg:grid-cols-[1.4fr_1fr] lg:items-center">
        <div className="min-w-0 space-y-4">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-300"><Crown size={13} /> Calm Capital Creator</span>
            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ring-1 ${creator.active ? "bg-emerald-400/10 text-emerald-300 ring-emerald-400/30" : "bg-white/5 text-white/60 ring-white/15"}`}>{creator.active ? "● Active" : "Paused"}</span>
            {tier && <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-400/10 text-amber-200 ring-1 ring-amber-400/30"><TierIcon size={11} /> {tier.label}</span>}
          </div>
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight truncate">{creator.name}</h2>
            <p className="text-xs text-white/55 mt-1">{admin ? `${creator.email} · ` : ""}Creator since {fmtDate(creator.createdAt)}{admin ? ` · ${creator.commissionPct}% commission` : ""}</p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button type="button" onClick={() => copy(creator.code, "code")}
              className="group relative flex-1 min-w-0 rounded-2xl p-[1px] bg-gradient-to-r from-amber-300/70 via-amber-500/40 to-violet-400/60 cursor-pointer border-0 text-left">
              <span className="flex items-center justify-between gap-3 rounded-[15px] bg-[#0f1424] px-4 py-3">
                <span className="min-w-0">
                  <span className="block text-[10px] uppercase tracking-[0.16em] text-white/50">Your code</span>
                  <span className="block font-mono text-2xl sm:text-[28px] font-bold tracking-[0.12em] bg-gradient-to-r from-amber-200 to-amber-400 bg-clip-text text-transparent truncate">{creator.code}</span>
                </span>
                <span className="shrink-0 inline-flex items-center gap-1.5 text-xs font-semibold text-white/80 group-hover:text-white">
                  {copied === "code" ? <><Check size={15} className="text-emerald-300" /> Copied</> : <><Copy size={15} /> Copy</>}
                </span>
              </span>
            </button>
          </div>

          <div className="rounded-xl bg-white/[0.04] ring-1 ring-white/10 px-3 py-2.5 flex items-center gap-2">
            <Link2 size={15} className="text-white/50 shrink-0" />
            <span className="text-xs text-white/75 font-mono truncate flex-1 min-w-0">{link.replace("https://", "")}</span>
            <button type="button" onClick={() => copy(link, "link")} className="shrink-0 h-8 px-3 rounded-lg bg-white text-[#0b0f1a] text-xs font-semibold cursor-pointer border-0 inline-flex items-center gap-1.5">
              {copied === "link" ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy link</>}
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] text-white/45 mr-1">Share</span>
            <a href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer" className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] ring-1 ring-white/10 text-xs font-medium text-white inline-flex items-center gap-1.5 no-underline"><MessageCircle size={13} /> WhatsApp</a>
            <a href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(`Get Calm Capital Premium with my code ${creator.code}`)}`} target="_blank" rel="noopener noreferrer" className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] ring-1 ring-white/10 text-xs font-medium text-white inline-flex items-center gap-1.5 no-underline"><Send size={13} /> Telegram</a>
            <a href={`https://x.com/intent/post?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer" className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] ring-1 ring-white/10 text-xs font-medium text-white inline-flex items-center gap-1.5 no-underline"><span className="font-bold">𝕏</span> Post</a>
            <button type="button" onClick={nativeShare} className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] ring-1 ring-white/10 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer border-0"><Share2 size={13} /> More</button>
          </div>
        </div>

        {counts ? (
        <div className="rounded-2xl bg-white/[0.04] ring-1 ring-white/10 p-5 backdrop-blur-sm">
          <p className="text-[11px] uppercase tracking-[0.14em] text-white/50">Purchased with your code</p>
          <p className="font-display text-5xl font-semibold tabular-nums mt-1 bg-gradient-to-br from-white to-amber-200 bg-clip-text text-transparent">{counts.purchased.toLocaleString("en-IN")}</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-sky-400/10 ring-1 ring-sky-400/25 p-3">
              <p className="text-[10px] uppercase tracking-wide text-sky-200/80">Used your code</p>
              <p className="text-lg font-semibold tabular-nums text-sky-100">{counts.used.toLocaleString("en-IN")}</p>
            </div>
            <div className="rounded-xl bg-emerald-400/10 ring-1 ring-emerald-400/25 p-3">
              <p className="text-[10px] uppercase tracking-wide text-emerald-200/80">Conversion</p>
              <p className="text-lg font-semibold tabular-nums text-emerald-100">{counts.used ? `${Math.round((Math.min(counts.purchased, counts.used) / counts.used) * 100)}%` : "—"}</p>
            </div>
          </div>
          <p className="text-[10px] text-white/40 mt-3">“Used” counts each signed-in person who started checkout with your code, once. “Purchased” counts completed payments.</p>
        </div>
        ) : (
        <div className="rounded-2xl bg-white/[0.04] ring-1 ring-white/10 p-5 backdrop-blur-sm">
          <p className="text-[11px] uppercase tracking-[0.14em] text-white/50">Total commission earned</p>
          <p className="font-display text-4xl sm:text-[44px] font-semibold tabular-nums mt-1 bg-gradient-to-br from-white to-amber-200 bg-clip-text text-transparent">{formatPrice(total.commission, total.currency)}</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-amber-400/10 ring-1 ring-amber-400/25 p-3">
              <p className="text-[10px] uppercase tracking-wide text-amber-200/80">{admin ? "Owed to creator" : "Pending payout"}</p>
              <p className="text-lg font-semibold tabular-nums text-amber-100">{formatPrice(total.owed, total.currency)}</p>
            </div>
            <div className="rounded-xl bg-emerald-400/10 ring-1 ring-emerald-400/25 p-3">
              <p className="text-[10px] uppercase tracking-wide text-emerald-200/80">Paid out</p>
              <p className="text-lg font-semibold tabular-nums text-emerald-100">{formatPrice(total.paid, total.currency)}</p>
            </div>
          </div>
          <p className="text-[10px] text-white/40 mt-3">Commission is on the amount the buyer actually paid. Payouts are sent manually by Calm Capital.</p>
        </div>
        )}
      </div>
    </div>
  );
}

// ── KPI cards ──────────────────────────────────────────────────────────────
function Kpis({ total, sales, used }) {
  const avg = total.sales ? Math.round(total.commission / total.sales) : 0;
  const last30 = sales.filter((s) => Date.now() - Date.parse(s.at) < 30 * 86400000);
  const items = [
    { icon: TrendingUp, label: "Total sales", value: total.sales.toLocaleString("en-IN"), sub: used != null ? `${used} used the code · ${last30.length} sold in 30 days` : `${last30.length} in the last 30 days`, grad: "from-sky-500 to-brand", glow: "28 155 218" },
    { icon: CircleDollarSign, label: "Revenue driven", value: formatPrice(total.revenue, total.currency), sub: "Paid by your buyers", grad: "from-violet-500 to-fuchsia-500", glow: "139 92 246" },
    { icon: BadgePercent, label: "Avg. per sale", value: formatPrice(avg, total.currency), sub: "Your commission", grad: "from-emerald-500 to-teal-500", glow: "16 185 129" },
    { icon: Wallet, label: "Last 30 days", value: formatPrice(last30.reduce((a, s) => a + commissionOf(s), 0), total.currency), sub: "Commission earned", grad: "from-amber-400 to-orange-500", glow: "245 158 11" },
  ];
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {items.map(({ icon: I, label, value, sub, grad, glow }) => (
        <div key={label} className="relative overflow-hidden rounded-2xl border border-line bg-panel p-4">
          <div aria-hidden="true" className="pointer-events-none absolute -top-14 -right-10 w-36 h-36 rounded-full" style={{ background: `radial-gradient(closest-side, rgb(${glow} / 0.13), transparent)` }} />
          <span className={`relative w-9 h-9 rounded-xl flex items-center justify-center text-white bg-gradient-to-br ${grad}`} style={{ boxShadow: `0 6px 16px rgb(${glow} / 0.30)` }}><I size={17} /></span>
          <p className="relative text-[11px] text-muted mt-3">{label}</p>
          <p className="relative font-display text-xl sm:text-2xl font-semibold text-ink tabular-nums leading-tight">{value}</p>
          <p className="relative text-[10px] text-subtle mt-0.5">{sub}</p>
        </div>
      ))}
    </div>
  );
}

// ── 6-month earnings chart + plan mix ─────────────────────────────────────
function Performance({ sales, currency, count = false }) {
  const val = (s) => (count ? 1 : commissionOf(s));
  const fmt = (v) => (count ? String(v) : formatPrice(v, currency));
  const months = useMemo(() => {
    const now = new Date();
    const arr = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      arr.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleDateString("en-IN", { month: "short" }), value: 0, count: 0 });
    }
    for (const s of sales) {
      const d = new Date(s.at);
      const m = arr.find((x) => x.key === `${d.getFullYear()}-${d.getMonth()}`);
      if (m) { m.value += val(s); m.count += 1; }
    }
    return arr;
  }, [sales, count]);
  const max = Math.max(1, ...months.map((m) => m.value));
  const monthly = sales.filter((s) => s.plan === "monthly").length;
  const yearly = sales.filter((s) => s.plan === "yearly").length;
  const n = monthly + yearly;

  return (
    <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
      <div className="rounded-2xl border border-line bg-panel p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-ink flex items-center gap-2"><BarChart3 size={16} className="text-brand" /> {count ? "Purchases" : "Commission"}, last 6 months</p>
          <span className="text-[11px] text-muted">{count ? "count" : currency}</span>
        </div>
        <div className="mt-5 h-40 flex items-end gap-2 sm:gap-4">
          {months.map((m, i) => {
            const h = m.value ? Math.max(6, (m.value / max) * 100) : 3;
            const isLast = i === months.length - 1;
            return (
              <div key={m.key} className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 group" title={`${m.label}: ${count ? "" : `${fmt(m.value)} · `}${m.count} sale${m.count === 1 ? "" : "s"}`}>
                <span className="text-[10px] font-semibold text-ink tabular-nums opacity-0 group-hover:opacity-100 transition-opacity">{m.value ? fmt(m.value) : ""}</span>
                <div className={`w-full max-w-[44px] rounded-t-lg transition-all duration-700 ${m.value ? (isLast ? "bg-gradient-to-t from-amber-500 to-amber-300" : "bg-gradient-to-t from-brand to-sky-400") : "bg-line"}`} style={{ height: `${h}%` }} />
                <span className={`text-[11px] ${isLast ? "text-ink font-semibold" : "text-muted"}`}>{m.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-panel p-4 sm:p-5 flex flex-col">
        <p className="text-sm font-semibold text-ink flex items-center gap-2"><Receipt size={16} className="text-violet-500" /> Plan mix</p>
        {n === 0 ? (
          <p className="text-xs text-muted mt-3 flex-1">Your first purchase will show here.</p>
        ) : (
          <div className="mt-4 space-y-4 flex-1">
            <div className="h-3 rounded-full overflow-hidden flex bg-line">
              <div className="bg-gradient-to-r from-brand to-sky-400" style={{ width: `${(monthly / n) * 100}%` }} />
              <div className="bg-gradient-to-r from-violet-500 to-fuchsia-500" style={{ width: `${(yearly / n) * 100}%` }} />
            </div>
            {[["Monthly", monthly, "bg-brand"], ["Yearly", yearly, "bg-violet-500"]].map(([l, c, dot]) => (
              <div key={l} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-muted"><span className={`w-2 h-2 rounded-full ${dot}`} /> {l}</span>
                <span className="text-ink font-semibold tabular-nums">{c} <span className="text-subtle font-normal">· {Math.round((c / n) * 100)}%</span></span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Milestones + buyer offer ──────────────────────────────────────────────
function Milestones({ count }) {
  const { next } = tierFor(count);
  const prevAt = [...MILESTONES].reverse().find((m) => count >= m.at)?.at || 0;
  const pct = next ? Math.min(100, ((count - prevAt) / (next.at - prevAt)) * 100) : 100;
  return (
    <div className="rounded-2xl border border-line bg-panel p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-ink flex items-center gap-2"><Trophy size={16} className="text-amber-500" /> Milestones</p>
        <span className="text-[11px] text-muted">{next ? `${next.at - count} more sale${next.at - count === 1 ? "" : "s"} to ${next.label}` : "All milestones reached"}</span>
      </div>
      <div className="mt-3 h-2 rounded-full bg-line overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all duration-700" style={{ width: `${pct}%` }} /></div>
      <div className="mt-4 grid grid-cols-5 gap-2">
        {MILESTONES.map((m) => {
          const done = count >= m.at;
          const I = m.icon;
          return (
            <div key={m.at} className="flex flex-col items-center text-center gap-1">
              <span className={`w-9 h-9 rounded-full flex items-center justify-center ring-1 ${done ? "bg-gradient-to-br from-amber-300 to-orange-500 text-white ring-amber-400/50 shadow-[0_4px_12px_rgb(245_158_11/0.35)]" : "bg-panel-2 text-subtle ring-line"}`}><I size={15} /></span>
              <span className={`text-[10px] font-semibold ${done ? "text-ink" : "text-muted"}`}>{m.label}</span>
              <span className="text-[9px] text-subtle">{m.at} sale{m.at === 1 ? "" : "s"}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function BuyerOffer({ commissionPct, showEarn = true }) {
  const { config } = usePremium();
  const plans = config?.plans || [];
  return (
    <div className="rounded-2xl border border-amber-500/25 bg-gradient-to-br from-amber-500/[0.07] via-panel to-violet-500/[0.05] p-4 sm:p-5">
      <p className="text-sm font-semibold text-ink flex items-center gap-2"><Gift size={16} className="text-amber-500" /> What your audience gets</p>
      <div className="mt-3 space-y-2.5">
        {(plans.length ? plans : [{ id: "monthly", label: "Monthly", discountPct: 55 }, { id: "yearly", label: "Yearly", discountPct: 75 }]).map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-3 rounded-xl bg-panel/70 ring-1 ring-line px-3 py-2.5">
            <span className="text-xs text-ink font-semibold">{p.label} <span className="ml-1 text-[10px] font-semibold text-up bg-up/10 px-1.5 py-0.5 rounded">{p.discountPct}% off</span></span>
            {p.full ? (
              <span className="text-xs tabular-nums"><span className="text-subtle line-through mr-1.5">{formatPrice(p.full, config.currency)}</span><span className="text-ink font-semibold">{formatPrice(p.withCode, config.currency)}</span></span>
            ) : <span className="text-xs text-muted">with your code</span>}
          </div>
        ))}
      </div>
      {!showEarn ? (
        <p className="text-[11px] text-muted mt-3">Share your code: buyers get these prices instantly at checkout.</p>
      ) : plans[0]?.withCode ? (
        <p className="text-[11px] text-muted mt-3">You earn about <span className="text-ink font-semibold">{formatPrice(Math.round((plans[0].withCode * commissionPct) / 100), config.currency)}</span> per monthly and <span className="text-ink font-semibold">{formatPrice(Math.round(((plans[1]?.withCode || 0) * commissionPct) / 100), config.currency)}</span> per yearly sale.</p>
      ) : (
        <p className="text-[11px] text-muted mt-3">You earn {commissionPct}% of every payment made with your code.</p>
      )}
    </div>
  );
}

// ── Sales + payouts ───────────────────────────────────────────────────────
function SalesTable({ sales }) {
  const [all, setAll] = useState(false);
  const rows = all ? sales : sales.slice(0, 8);
  return (
    <div className="rounded-2xl border border-line bg-panel p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-ink flex items-center gap-2"><Clock size={16} className="text-brand" /> Recent sales</p>
        <span className="text-[11px] text-muted">Buyer emails are partly hidden for privacy</span>
      </div>
      {sales.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-line p-6 text-center">
          <Rocket size={22} className="mx-auto text-brand mb-2" />
          <p className="text-sm font-semibold text-ink">No sales yet</p>
          <p className="text-xs text-muted mt-1">Share your link in your videos, posts and groups. Every purchase with your code appears here instantly.</p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto -mx-1 mt-3">
            <table className="w-full text-xs min-w-[480px]">
              <thead><tr className="text-left text-muted border-b border-line">
                <th className="py-2 px-1 font-medium">Date</th><th className="py-2 px-1 font-medium">Plan</th><th className="py-2 px-1 font-medium">Buyer</th>
                <th className="py-2 px-1 font-medium text-right">Paid</th><th className="py-2 px-1 font-medium text-right">Commission</th>
              </tr></thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.paymentId} className="border-b border-line last:border-0 hover:bg-panel-2/50">
                    <td className="py-2.5 px-1 text-muted whitespace-nowrap">{fmtDate(s.at)}</td>
                    <td className="py-2.5 px-1"><span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full capitalize ${s.plan === "yearly" ? "bg-violet-500/10 text-violet-500" : "bg-brand/10 text-brand"}`}>{s.plan}</span></td>
                    <td className="py-2.5 px-1 text-muted">{s.name && <span className="block text-ink font-medium">{s.name}</span>}<span className="font-mono">{s.buyer}</span></td>
                    <td className="py-2.5 px-1 text-right text-ink tabular-nums">{formatPrice(s.amount, s.currency)}</td>
                    <td className="py-2.5 px-1 text-right text-up font-semibold tabular-nums">+{formatPrice(commissionOf(s), s.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {sales.length > 8 && (
            <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 text-xs font-semibold text-brand bg-transparent border-0 cursor-pointer">{all ? "Show less" : `Show all ${sales.length}`}</button>
          )}
        </>
      )}
    </div>
  );
}

function Payouts({ payouts }) {
  return (
    <div className="rounded-2xl border border-line bg-panel p-4 sm:p-5">
      <p className="text-sm font-semibold text-ink flex items-center gap-2"><Wallet size={16} className="text-up" /> Payout history</p>
      {!payouts?.length ? (
        <p className="text-xs text-muted mt-3">No payouts yet. Calm Capital pays out what you're owed and records it here.</p>
      ) : (
        <ol className="mt-3 space-y-3 relative before:absolute before:left-[7px] before:top-1 before:bottom-1 before:w-px before:bg-line">
          {payouts.map((p, i) => (
            <li key={i} className="relative pl-6 flex items-start justify-between gap-3">
              <span className="absolute left-0 top-1 w-[15px] h-[15px] rounded-full bg-up/15 ring-2 ring-up/40" />
              <span className="min-w-0"><span className="block text-xs text-ink">{fmtDate(p.at)}</span>{p.note && <span className="block text-[11px] text-muted truncate">{p.note}</span>}</span>
              <span className="text-sm text-ink font-semibold tabular-nums">{formatPrice(p.amount, p.currency)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ── Admin controls for one creator ────────────────────────────────────────
function AdminControls({ creator, cur, email, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [payAmt, setPayAmt] = useState("");
  const [payNote, setPayNote] = useState("");
  const [pct, setPct] = useState(String(creator.commissionPct));
  const [newCode, setNewCode] = useState(creator.code);
  const [keepOld, setKeepOld] = useState(true);
  const [renamed, setRenamed] = useState("");
  const rename = async () => {
    const from = creator.code;
    setRenamed("");
    if (await run({ action: "admin-rename", code: from, newCode, keepOld })) setRenamed(`Code changed from ${from} to ${newCode}. ${keepOld ? `${from} still works too.` : `${from} no longer works.`}`);
  };
  const oldOn = (creator.old || []).filter((o) => o.active).map((o) => o.code);
  const run = async (body) => {
    setBusy(true); setErr("");
    try { await api(email, "POST", body); await onChanged(); return true; } catch (e) { setErr(e.message); return false; } finally { setBusy(false); }
  };
  return (
    <div className="rounded-2xl border border-brand/25 bg-brand/[0.03] p-4 space-y-3">
      <p className="text-xs font-semibold text-ink flex items-center gap-1.5"><ShieldCheck size={14} className="text-brand" /> Admin controls</p>
      <div className="grid grid-cols-1 md:grid-cols-[auto_1fr_1.6fr] gap-3">
        <button type="button" disabled={busy} onClick={() => run({ action: "admin-update", code: creator.code, active: !creator.active })}
          className="h-10 px-3 rounded-xl border border-line bg-panel hover:bg-panel-2 text-xs font-semibold text-ink flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 self-end">
          {creator.active ? <PauseCircle size={14} /> : <PlayCircle size={14} />} {creator.active ? "Pause code" : "Resume code"}
        </button>
        <div className="flex items-end gap-2">
          <label className="flex-1 text-[11px] text-muted">Commission %
            <input value={pct} onChange={(e) => setPct(e.target.value)} inputMode="decimal" className="mt-1 w-full px-3 py-2 rounded-lg text-sm bg-panel border border-line text-ink" />
          </label>
          <button type="button" disabled={busy} onClick={() => run({ action: "admin-update", code: creator.code, commissionPct: pct })} className="h-9 px-3 rounded-lg bg-ink text-panel text-xs font-semibold cursor-pointer disabled:opacity-60">Save</button>
        </div>
        <div className="flex items-end gap-2">
          <label className="w-24 text-[11px] text-muted">Paid ({cur})
            <input value={payAmt} onChange={(e) => setPayAmt(e.target.value)} inputMode="decimal" placeholder="0" className="mt-1 w-full px-3 py-2 rounded-lg text-sm bg-panel border border-line text-ink" />
          </label>
          <label className="flex-1 text-[11px] text-muted">Note
            <input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="e.g. UPI 18 Dec" className="mt-1 w-full px-3 py-2 rounded-lg text-sm bg-panel border border-line text-ink" />
          </label>
          <button type="button" disabled={busy || !payAmt} onClick={async () => { if (await run({ action: "admin-payout", code: creator.code, amount: payAmt, currency: cur, note: payNote })) { setPayAmt(""); setPayNote(""); } }}
            className="h-9 px-3 rounded-lg bg-ink text-panel text-xs font-semibold cursor-pointer disabled:opacity-60">Record payout</button>
        </div>
      </div>
      <div className="border-t border-line pt-3 flex flex-col sm:flex-row sm:items-end gap-2 sm:gap-3">
        <label className="text-[11px] text-muted sm:w-56">Edit code
          <input data-testid="rename-code" value={newCode} onChange={(e) => { setNewCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")); setRenamed(""); }} maxLength={20} className="mt-1 w-full px-3 py-2 rounded-lg text-sm font-mono bg-panel border border-line text-ink" />
        </label>
        <button type="button" disabled={busy || newCode === creator.code || newCode.length < 4} onClick={rename} className="h-9 px-3 rounded-lg bg-ink text-panel text-xs font-semibold cursor-pointer disabled:opacity-50">Change code</button>
        <label className="text-xs text-ink flex items-center gap-2 sm:h-9 cursor-pointer">
          <input type="checkbox" checked={keepOld} onChange={(e) => setKeepOld(e.target.checked)} /> Keep the old code working too
        </label>
      </div>
      <p className="text-[11px] text-subtle">Sales and history stay with the creator.{oldOn.length ? ` Old codes that still work: ${oldOn.join(", ")}.` : " Keep the old code on if it is already in videos or posts."}</p>
      {renamed && <p className="text-xs text-up">{renamed}</p>}
      {err && <p className="text-xs text-down">{err}</p>}
    </div>
  );
}

// ── Full dashboard for one code ───────────────────────────────────────────
function CreatorDashboard({ report, admin = false, email, onChanged, defaultCur }) {
  const { creator, totals, sales = [], payouts = [] } = report;
  const total = totalFor(totals, defaultCur);
  return (
    <div className="space-y-4">
      <CreatorHero creator={creator} total={total} admin={admin} />
      {admin && <AdminControls creator={creator} cur={total.currency} email={email} onChanged={onChanged} />}
      <Kpis total={total} sales={sales} used={report.used} />
      <Performance sales={sales} currency={total.currency} />
      <div className="grid gap-3 lg:grid-cols-2">
        <Milestones count={total.sales} />
        <BuyerOffer commissionPct={creator.commissionPct} />
      </div>
      <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
        <SalesTable sales={sales} />
        <Payouts payouts={payouts} />
      </div>
      <PeopleList people={report.people || []} title="What the creator sees" />
    </div>
  );
}

// ── Creator's own dashboard: counts and people, no money ──────────────────────────────────
function PeopleList({ people, title = "People who used your code" }) {
  const [all, setAll] = useState(false);
  const rows = all ? people : people.slice(0, 8);
  return (
    <div className="rounded-2xl border border-line bg-panel p-4 sm:p-5">
      <p className="text-sm font-semibold text-ink flex items-center gap-2"><Clock size={16} className="text-brand" /> {title}</p>
      <p className="text-[11px] text-muted mt-1">First name and partly hidden email, for people told about this at checkout. Earlier buyers show without a name.</p>
      {people.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-line p-6 text-center">
          <Rocket size={22} className="mx-auto text-brand mb-2" />
          <p className="text-sm font-semibold text-ink">No one yet</p>
          <p className="text-xs text-muted mt-1">Share your link in your videos, posts and groups. People who use your code appear here.</p>
        </div>
      ) : (
        <>
          <ul className="mt-3 divide-y divide-line">
            {rows.map((p, i) => (
              <li key={i} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <span className="min-w-0">
                  <span className={`block truncate ${p.contact ? "text-sm font-medium text-ink" : "text-muted"}`}>{p.name || (p.contact ? "Name not available" : "Name not shared")}</span>
                  {p.contact && <span className="block font-mono text-muted truncate">{p.contact}</span>}
                </span>
                <span className="shrink-0 text-right">
                  <span className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full ${p.status === "bought" ? "bg-up/10 text-up" : "bg-amber-500/10 text-amber-600 dark:text-amber-400"}`}>{p.status === "bought" ? `Bought · ${p.plan === "yearly" ? "Yearly" : "Monthly"}` : "Not bought yet"}</span>
                  <span className="block text-[11px] text-muted mt-1">{fmtDate(p.at)}</span>
                </span>
              </li>
            ))}
          </ul>
          {people.length > 8 && (
            <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 text-xs font-semibold text-brand bg-transparent border-0 cursor-pointer">{all ? "Show less" : `Show all ${people.length}`}</button>
          )}
        </>
      )}
    </div>
  );
}

function CreatorCountsDashboard({ report }) {
  const { creator, used = 0, purchased = 0, purchases = [] } = report;
  const last30 = purchases.filter((p) => Date.now() - Date.parse(p.at) < 30 * 86400000).length;
  const items = [
    { icon: Users, label: "Used your code", value: used, sub: "Started checkout with it", grad: "from-sky-500 to-brand", glow: "28 155 218" },
    { icon: TrendingUp, label: "Purchased", value: purchased, sub: "Completed payments", grad: "from-emerald-500 to-teal-500", glow: "16 185 129" },
    { icon: BadgePercent, label: "Conversion", value: used ? `${Math.round((Math.min(purchased, used) / used) * 100)}%` : "—", sub: "Purchased ÷ used", grad: "from-violet-500 to-fuchsia-500", glow: "139 92 246" },
    { icon: Clock, label: "Last 30 days", value: last30, sub: "Purchases", grad: "from-amber-400 to-orange-500", glow: "245 158 11" },
  ];
  return (
    <div className="space-y-4">
      <CreatorHero creator={creator} total={{ sales: purchased }} counts={{ used, purchased }} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {items.map(({ icon: I, label, value, sub, grad, glow }) => (
          <div key={label} className="relative overflow-hidden rounded-2xl border border-line bg-panel p-4">
            <div aria-hidden="true" className="pointer-events-none absolute -top-14 -right-10 w-36 h-36 rounded-full" style={{ background: `radial-gradient(closest-side, rgb(${glow} / 0.13), transparent)` }} />
            <span className={`relative w-9 h-9 rounded-xl flex items-center justify-center text-white bg-gradient-to-br ${grad}`} style={{ boxShadow: `0 6px 16px rgb(${glow} / 0.30)` }}><I size={17} /></span>
            <p className="relative text-[11px] text-muted mt-3">{label}</p>
            <p className="relative font-display text-xl sm:text-2xl font-semibold text-ink tabular-nums leading-tight">{typeof value === "number" ? value.toLocaleString("en-IN") : value}</p>
            <p className="relative text-[10px] text-subtle mt-0.5">{sub}</p>
          </div>
        ))}
      </div>
      <Performance sales={purchases} count />
      <div className="grid gap-3 lg:grid-cols-2">
        <Milestones count={purchased} />
        <BuyerOffer showEarn={false} />
      </div>
      <PeopleList people={report.people || []} />
    </div>
  );
}

// ── Admin: program overview, leaderboard, create, per-creator drawers ────
function suggestCode(name) {
  const base = String(name || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) || "CREATOR";
  return base + String(Math.floor(10 + Math.random() * 90));
}

function AdminCreate({ email, onCreated }) {
  const [name, setName] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [code, setCode] = useState("");
  const [pct, setPct] = useState("50");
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
    <form onSubmit={submit} className="relative overflow-hidden rounded-2xl border border-line bg-panel p-4 sm:p-5 space-y-3">
      <div aria-hidden="true" className="pointer-events-none absolute -top-20 -right-16 w-56 h-56 rounded-full" style={{ background: "radial-gradient(closest-side, rgb(28 155 218 / 0.10), transparent)" }} />
      <p className="relative text-sm font-semibold text-ink flex items-center gap-2"><span className="w-7 h-7 rounded-lg flex items-center justify-center text-white bg-gradient-to-br from-sky-500 to-brand"><Plus size={15} /></span> New creator code</p>
      <div className="relative grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <label className="text-[11px] text-muted">Creator name
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Rahul Trades" className="mt-1 w-full px-3 py-2 rounded-lg text-sm bg-panel-2 border border-line text-ink" />
        </label>
        <label className="text-[11px] text-muted">Creator's Google email
          <input required type="email" value={cEmail} onChange={(e) => setCEmail(e.target.value)} placeholder="they sign in with this" className="mt-1 w-full px-3 py-2 rounded-lg text-sm bg-panel-2 border border-line text-ink" />
        </label>
        <label className="text-[11px] text-muted">Code
          <div className="mt-1 flex gap-1.5">
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} placeholder="auto" maxLength={20} className="flex-1 min-w-0 px-3 py-2 rounded-lg text-sm font-mono bg-panel-2 border border-line text-ink" />
            <button type="button" onClick={() => setCode(suggestCode(name))} className="px-2.5 rounded-lg border border-line bg-panel text-[11px] font-semibold text-ink cursor-pointer">Generate</button>
          </div>
        </label>
        <label className="text-[11px] text-muted">Commission %
          <input value={pct} onChange={(e) => setPct(e.target.value)} inputMode="decimal" className="mt-1 w-full px-3 py-2 rounded-lg text-sm bg-panel-2 border border-line text-ink" />
        </label>
      </div>
      <div className="relative flex items-center gap-3 flex-wrap">
        <button type="submit" disabled={busy} className="h-10 px-4 rounded-xl bg-gradient-to-r from-sky-500 to-brand text-white text-sm font-semibold cursor-pointer disabled:opacity-60 flex items-center gap-1.5 border-0">{busy && <Loader2 size={14} className="animate-spin" />} Create code</button>
        {msg && <p className={`text-xs ${msg.startsWith("Created") ? "text-up" : "text-down"}`}>{msg}</p>}
      </div>
      <p className="relative text-[11px] text-subtle">Buyers using a creator code get the plan's code discount. Commission is on the amount actually paid. Payouts are made by you and recorded on each creator's dashboard.</p>
    </form>
  );
}

const trialLink = (code) => `https://calmcapital.space/premium?trial=${code}`;

/** Owner: free Premium without touching Vercel. Trial links for creators + access by email. */
function FreeAccess({ email }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [copied, copy] = useCopy();
  const [label, setLabel] = useState("");
  const [days, setDays] = useState("7");
  const [uses, setUses] = useState("1");
  const [valid, setValid] = useState("30");
  const [gEmail, setGEmail] = useState("");
  const [gDays, setGDays] = useState("30");
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    try { setData(await api(email, "GET", null, "admin-gifts")); setErr(""); } catch (e) { setErr(e.message); }
  }, [email]);
  useEffect(() => { load(); }, [load]);
  const run = async (key, body, done) => {
    setBusy(key); setMsg("");
    try { const d = await api(email, "POST", body); if (done) done(d); await load(); } catch (e) { setMsg(e.message); } finally { setBusy(""); }
  };
  const fmt = (iso) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
  const inp = "mt-1 w-full px-3 py-2 rounded-lg text-sm bg-panel-2 border border-line text-ink";
  const trials = data?.trials || [];
  const gifts = (data?.gifts || []).filter((g) => g.active);
  return (
    <div data-testid="free-access" className="relative overflow-hidden rounded-2xl border border-line bg-panel p-4 sm:p-5 space-y-5">
      <div aria-hidden="true" className="pointer-events-none absolute -top-20 -right-16 w-56 h-56 rounded-full" style={{ background: "radial-gradient(closest-side, rgb(245 158 11 / 0.12), transparent)" }} />
      <div className="relative">
        <p className="text-sm font-semibold text-ink flex items-center gap-2"><span className="w-7 h-7 rounded-lg flex items-center justify-center text-white bg-gradient-to-br from-amber-400 to-orange-500"><Gift size={15} /></span> Free Premium</p>
        <p className="text-[11px] text-subtle mt-1">Let creators try Premium before collaborating. Send a trial link: they open it, sign in with Google and get Premium for the days you choose. Nothing to set in Vercel.</p>
      </div>

      {/* Trial link */}
      <form className="relative space-y-3" onSubmit={(e) => { e.preventDefault(); run("create", { action: "admin-trial-create", label, days, maxUses: uses, validDays: valid }, (d) => { setLabel(""); copy(trialLink(d.trial.code), d.trial.code); setMsg("Link created and copied. Send it to the creator."); }); }}>
        <p className="text-xs font-semibold text-ink flex items-center gap-1.5"><Link2 size={13} /> New trial link</p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="text-[11px] text-muted col-span-2 lg:col-span-1">Who it's for (only you see this)
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Rahul Trades" maxLength={60} className={inp} />
          </label>
          <label className="text-[11px] text-muted">Premium for (days)
            <input value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={inp} />
          </label>
          <label className="text-[11px] text-muted">How many people can use it
            <input value={uses} onChange={(e) => setUses(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={inp} />
          </label>
          <label className="text-[11px] text-muted">Link works for (days)
            <input value={valid} onChange={(e) => setValid(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={inp} />
          </label>
        </div>
        <button type="submit" disabled={busy === "create"} className="h-10 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-sm font-semibold cursor-pointer disabled:opacity-60 flex items-center gap-1.5 border-0">{busy === "create" ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Create trial link</button>
      </form>

      {trials.length > 0 && (
        <div className="relative rounded-xl border border-line divide-y divide-line">
          {trials.map((t) => (
            <div key={t.code} data-testid="trial-row" className="p-3 flex flex-col sm:flex-row sm:items-center gap-2 justify-between">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-ink truncate">{t.label} <span className={`ml-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full ring-1 ${t.live ? "text-up ring-up/30" : "text-muted ring-line"}`}>{t.off ? "Switched off" : t.live ? "Active" : t.uses >= t.maxUses ? "Used up" : "Expired"}</span></p>
                <p className="text-[11px] text-muted mt-0.5">{t.days} days of Premium · used {t.uses}/{t.maxUses} · link works until {fmt(t.expiresAt)}{t.redeemed?.length ? ` · ${t.redeemed.map((r) => r.email).join(", ")}` : ""}</p>
              </div>
              <div className="flex gap-1.5 shrink-0">
                {t.live && <button type="button" onClick={() => copy(trialLink(t.code), t.code)} className="h-8 px-3 rounded-lg border border-line bg-panel text-[11px] font-semibold text-ink cursor-pointer inline-flex items-center gap-1">{copied === t.code ? <Check size={12} /> : <Copy size={12} />} {copied === t.code ? "Copied" : "Copy link"}</button>}
                {!t.off && t.live && <button type="button" disabled={busy === t.code} onClick={() => run(t.code, { action: "admin-trial-off", code: t.code })} className="h-8 px-3 rounded-lg border border-line bg-panel text-[11px] font-semibold text-down cursor-pointer disabled:opacity-60">Switch off</button>}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* By email */}
      <form className="relative space-y-3" onSubmit={(e) => { e.preventDefault(); run("gift", { action: "admin-gift", email: gEmail, days: gDays }, (d) => { setGEmail(""); setMsg(`${d.gift.email} has Premium until ${fmt(d.gift.until)}.`); }); }}>
        <p className="text-xs font-semibold text-ink flex items-center gap-1.5"><Mail size={13} /> Give Premium to an email</p>
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px_auto] gap-3 items-end">
          <label className="text-[11px] text-muted">Their Google email
            <input required type="email" value={gEmail} onChange={(e) => setGEmail(e.target.value)} placeholder="name@gmail.com" className={inp} />
          </label>
          <label className="text-[11px] text-muted">Days
            <input value={gDays} onChange={(e) => setGDays(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={inp} />
          </label>
          <button type="submit" disabled={busy === "gift"} className="h-10 px-4 rounded-xl bg-ink text-panel text-sm font-semibold cursor-pointer disabled:opacity-60 flex items-center gap-1.5 border-0">{busy === "gift" && <Loader2 size={14} className="animate-spin" />} Give access</button>
        </div>
      </form>

      {msg && <p className={`relative text-xs ${/until|copied/i.test(msg) ? "text-up" : "text-down"}`}>{msg}</p>}
      {err && <p className="relative text-xs text-down">{err}</p>}

      <div className="relative">
        <p className="text-xs font-semibold text-ink">People with free Premium ({gifts.length})</p>
        {gifts.length === 0 ? <p className="text-[11px] text-muted mt-1">Nobody yet.</p> : (
          <div className="mt-2 rounded-xl border border-line divide-y divide-line">
            {gifts.map((g) => (
              <div key={g.email} data-testid="gift-row" className="p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-ink truncate">{g.email}</p>
                  <p className="text-[11px] text-muted">until {fmt(g.until)} · {String(g.source || "").startsWith("trial:") ? `trial link${g.label ? ` (${g.label})` : ""}` : "given by you"}</p>
                </div>
                <button type="button" disabled={busy === g.email} onClick={() => run(g.email, { action: "admin-gift-remove", email: g.email })} className="h-8 px-3 rounded-lg border border-line bg-panel text-[11px] font-semibold text-down cursor-pointer disabled:opacity-60 shrink-0">Remove</button>
              </div>
            ))}
          </div>
        )}
        <p className="text-[11px] text-subtle mt-2">Emails in PREMIUM_EMAILS on Vercel keep working too.</p>
      </div>
    </div>
  );
}

function AdminOverview({ reports, defaultCur }) {
  const cur = reports.find((r) => r.totals?.[0])?.totals[0].currency || defaultCur;
  const sum = (k) => reports.reduce((a, r) => a + (r.totals?.find((t) => t.currency === cur)?.[k] || 0), 0);
  const items = [
    { icon: Users, label: "Creators", value: reports.length, sub: `${reports.filter((r) => r.creator.active).length} active` },
    { icon: TrendingUp, label: "Sales via creators", value: sum("sales") },
    { icon: CircleDollarSign, label: "Revenue via creators", value: formatPrice(sum("revenue"), cur) },
    { icon: Wallet, label: "Commission owed", value: formatPrice(sum("owed"), cur), sub: `Paid ${formatPrice(sum("paid"), cur)}` },
  ];
  return (
    <div className="relative overflow-hidden rounded-3xl p-5 sm:p-6 text-white bg-[#0b0f1a] ring-1 ring-white/10">
      <div aria-hidden="true" className="pointer-events-none absolute -top-40 -right-32 w-[28rem] h-[28rem] rounded-full" style={{ background: "radial-gradient(closest-side, rgb(28 155 218 / 0.22), transparent)" }} />
      <p className="relative text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-300 flex items-center gap-1.5"><ShieldCheck size={13} /> Owner view · creator program</p>
      <div className="relative mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3">
        {items.map(({ icon: I, label, value, sub }) => (
          <div key={label} className="rounded-2xl bg-white/[0.04] ring-1 ring-white/10 p-4">
            <I size={16} className="text-white/60" />
            <p className="text-[11px] text-white/55 mt-2">{label}</p>
            <p className="font-display text-xl sm:text-2xl font-semibold tabular-nums">{value}</p>
            {sub && <p className="text-[10px] text-white/45">{sub}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Leaderboard({ reports, defaultCur, onOpen }) {
  const rows = [...reports].sort((a, b) => (b.totals?.[0]?.revenue || 0) - (a.totals?.[0]?.revenue || 0));
  const medal = ["from-amber-300 to-amber-500", "from-slate-200 to-slate-400", "from-orange-300 to-orange-600"];
  return (
    <div className="rounded-2xl border border-line bg-panel p-4 sm:p-5">
      <p className="text-sm font-semibold text-ink flex items-center gap-2"><Trophy size={16} className="text-amber-500" /> Leaderboard</p>
      <div className="overflow-x-auto -mx-1 mt-3">
        <table className="w-full text-xs min-w-[560px]">
          <thead><tr className="text-left text-muted border-b border-line">
            <th className="py-2 px-1 font-medium w-10">#</th><th className="py-2 px-1 font-medium">Creator</th><th className="py-2 px-1 font-medium">Code</th>
            <th className="py-2 px-1 font-medium text-right">Used</th><th className="py-2 px-1 font-medium text-right">Sales</th><th className="py-2 px-1 font-medium text-right">Revenue</th><th className="py-2 px-1 font-medium text-right">Owed</th><th />
          </tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const t = totalFor(r.totals, defaultCur);
              return (
                <tr key={r.creator.code} className="border-b border-line last:border-0 hover:bg-panel-2/50">
                  <td className="py-2.5 px-1">{i < 3 && t.sales > 0 ? <span className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-[10px] font-bold text-white bg-gradient-to-br ${medal[i]}`}>{i + 1}</span> : <span className="text-muted pl-2">{i + 1}</span>}</td>
                  <td className="py-2.5 px-1 text-ink font-semibold">{r.creator.name}{!r.creator.active && <span className="ml-1.5 text-[10px] text-muted font-normal">(paused)</span>}</td>
                  <td className="py-2.5 px-1 font-mono text-muted">{r.creator.code}</td>
                  <td className="py-2.5 px-1 text-right tabular-nums text-muted">{r.used ?? 0}</td>
                  <td className="py-2.5 px-1 text-right tabular-nums text-ink">{t.sales}</td>
                  <td className="py-2.5 px-1 text-right tabular-nums text-ink">{formatPrice(t.revenue, t.currency)}</td>
                  <td className="py-2.5 px-1 text-right tabular-nums text-amber-600 dark:text-amber-400 font-semibold">{formatPrice(t.owed, t.currency)}</td>
                  <td className="py-2.5 px-1 text-right"><button type="button" onClick={() => onOpen(r.creator.id || r.creator.code)} className="text-[11px] font-semibold text-brand bg-transparent border-0 cursor-pointer inline-flex items-center gap-0.5">Open <ArrowUpRight size={12} /></button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AdminCreatorDrawer({ report, open, onToggle, ...rest }) {
  const t = totalFor(report.totals, rest.defaultCur);
  return (
    <div id={`creator-${report.creator.id || report.creator.code}`} className="rounded-2xl border border-line bg-panel overflow-hidden scroll-mt-24">
      <button type="button" onClick={onToggle} className="w-full flex items-center justify-between gap-3 px-4 py-3.5 bg-transparent border-0 cursor-pointer text-left hover:bg-panel-2/50">
        <span className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-xl flex items-center justify-center text-white bg-gradient-to-br from-amber-400 to-orange-500 text-sm font-bold shrink-0">{(report.creator.name || "?").slice(0, 1).toUpperCase()}</span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-ink truncate">{report.creator.name} <span className="font-mono text-xs text-muted ml-1">{report.creator.code}</span></span>
            <span className="block text-[11px] text-muted">{t.sales} sales · {formatPrice(t.commission, t.currency)} earned · {formatPrice(t.owed, t.currency)} owed</span>
          </span>
        </span>
        <ChevronDown size={18} className={`text-muted shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="p-3 sm:p-4 pt-0 sm:pt-0"><CreatorDashboard report={report} admin {...rest} /></div>}
    </div>
  );
}

// ── Empty states ──────────────────────────────────────────────────────────
function BecomeCreator({ email, onSignIn }) {
  const [applyOpen, setApplyOpen] = useState(false);
  return (
    <div className="relative overflow-hidden rounded-3xl p-6 sm:p-8 text-white bg-[#0b0f1a] ring-1 ring-white/10">
      <div aria-hidden="true" className="pointer-events-none absolute -top-40 -right-32 w-[30rem] h-[30rem] rounded-full" style={{ background: "radial-gradient(closest-side, rgb(245 158 11 / 0.2), transparent)" }} />
      <div className="relative max-w-2xl">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-300"><Crown size={13} /> Creator program</span>
        <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mt-2">Earn with Calm Capital</h2>
        <p className="text-sm text-white/65 mt-2 leading-relaxed">Creators get a personal code that gives their audience a big discount on Premium, and see every use and purchase of it live on this dashboard. Rewards are agreed with each creator personally.</p>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            { icon: Gift, t: "Big discount", d: "Your audience saves with your code" },
            { icon: BadgePercent, t: "Rewards", d: "Agreed with you personally" },
            { icon: BarChart3, t: "Live dashboard", d: "Uses and purchases of your code" },
          ].map(({ icon: I, t, d }) => (
            <div key={t} className="rounded-2xl bg-white/[0.04] ring-1 ring-white/10 p-4">
              <I size={17} className="text-amber-300" />
              <p className="text-sm font-semibold mt-2">{t}</p>
              <p className="text-[11px] text-white/55">{d}</p>
            </div>
          ))}
        </div>
        {!applyOpen ? (
          <button type="button" onClick={() => setApplyOpen(true)} className="mt-6 inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-gradient-to-r from-amber-300 to-amber-500 text-[#1a1203] text-sm font-semibold border-0 cursor-pointer shadow-[0_8px_24px_rgb(245_158_11/0.35)] hover:opacity-95"><Rocket size={16} /> Apply to become a creator</button>
        ) : (
          <div className="mt-6 rounded-2xl bg-white/[0.05] ring-1 ring-white/15 p-4 sm:p-5 max-w-xl" data-testid="creator-apply">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">How would you like to apply?</p>
                <p className="text-[11px] text-white/55 mt-0.5">Tell us your name, your channel or page, and how many followers you have.</p>
              </div>
              <button type="button" onClick={() => setApplyOpen(false)} aria-label="Close" className="w-7 h-7 rounded-lg flex items-center justify-center bg-white/5 hover:bg-white/10 text-white/70 border-0 cursor-pointer shrink-0"><X size={14} /></button>
            </div>
            <a href={`https://www.instagram.com/${CREATOR_INSTAGRAM}/`} target="_blank" rel="noopener noreferrer"
              className="mt-4 flex items-center gap-3 rounded-xl px-4 py-3 no-underline text-white bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] shadow-[0_8px_24px_rgb(221_42_123/0.35)] hover:opacity-95">
              <span className="w-9 h-9 rounded-lg bg-white/20 flex items-center justify-center shrink-0"><Instagram size={18} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">Message us on Instagram</span>
                <span className="block text-[11px] text-white/85">@{CREATOR_INSTAGRAM} · fastest reply</span>
              </span>
              <span className="hidden sm:inline text-[10px] font-bold uppercase tracking-wide bg-white/20 rounded-full px-2 py-0.5 shrink-0">Recommended</span>
            </a>
            <a href={`mailto:${CREATOR_EMAIL}?subject=${encodeURIComponent("Calm Capital creator program")}`}
              className="mt-2.5 flex items-center gap-3 rounded-xl px-4 py-3 no-underline text-white bg-white/[0.06] ring-1 ring-white/15 hover:bg-white/10">
              <span className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0"><Mail size={17} /></span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">Email us</span>
                <span className="block text-[11px] text-white/60 break-all">{CREATOR_EMAIL}</span>
              </span>
            </a>
          </div>
        )}
        {email ? (
          <p className="text-[11px] text-white/45 mt-3">Signed in as {email}. Already a creator? Ask us to link your code to this Google account.</p>
        ) : (
          <p className="text-[12px] text-white/55 mt-4">Already a creator?{" "}
            <button type="button" onClick={onSignIn} className="inline-flex items-center gap-1 font-semibold text-amber-300 hover:text-amber-200 bg-transparent border-0 p-0 cursor-pointer"><LogIn size={13} /> Sign in to open your dashboard</button>
          </p>
        )}
      </div>
    </div>
  );
}

export function CreatorPage() {
  const { user, openAuthModal } = useAuth();
  const { config } = usePremium();
  const defaultCur = config?.currency || "USD";
  const email = user?.email || "";
  const [mine, setMine] = useState(null);
  const [all, setAll] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [openCode, setOpenCode] = useState("");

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

  const openCreator = (code) => {
    setOpenCode(code);
    setTimeout(() => document.getElementById(`creator-${code}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-600 dark:text-amber-400 flex items-center gap-1.5"><Crown size={13} /> Calm Capital Premium</p>
          <h1 className="font-display text-2xl md:text-[30px] font-semibold text-ink tracking-tight mt-1">Creator dashboard</h1>
          <p className="text-sm text-muted mt-1 max-w-2xl">Your code, who used it and who bought with it.</p>
        </div>
        {email && mine && (
          <button type="button" onClick={load} disabled={loading} className="h-9 px-3 rounded-xl border border-line bg-panel hover:bg-panel-2 text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
            {loading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} Refresh
          </button>
        )}
      </div>

      {!email ? (
        <BecomeCreator email="" onSignIn={() => openAuthModal?.("signin")} />
      ) : loading && !mine ? (
        <div className="py-16 flex justify-center"><Loader2 className="animate-spin text-brand" /></div>
      ) : error ? (
        <p className="text-sm text-down">{error}</p>
      ) : (
        <>
          {mine?.isAdmin && (
            <div className="space-y-4">
              <AdminOverview reports={all || []} defaultCur={defaultCur} />
              <AdminCreate email={email} onCreated={load} />
              <FreeAccess email={email} />
              {(all || []).length > 0 && <Leaderboard reports={all} defaultCur={defaultCur} onOpen={openCreator} />}
              {(all || []).length === 0 ? (
                <p className="text-sm text-muted">No creator codes yet. Create the first one above.</p>
              ) : (all || []).map((r) => (
                <AdminCreatorDrawer key={r.creator.id || r.creator.code} report={r} open={openCode === (r.creator.id || r.creator.code)}
                  onToggle={() => setOpenCode((c) => (c === (r.creator.id || r.creator.code) ? "" : r.creator.id || r.creator.code))}
                  email={email} onChanged={load} defaultCur={defaultCur} />
              ))}
            </div>
          )}
          {!mine?.isAdmin && (mine?.reports || []).length === 0 && <BecomeCreator email={email} />}
          {!mine?.isAdmin && (mine?.reports || []).map((r) => (
            <CreatorCountsDashboard key={r.creator.code} report={r} />
          ))}
        </>
      )}
    </div>
  );
}
