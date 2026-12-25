import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Lock, Crown, Check, Send, MessageCircle, Loader2, ShieldCheck, Target, Sparkles, X, Scale, Tag, Rocket, Users, History, Landmark, Mail } from "lucide-react";
import { useAuth } from "./auth.jsx";
import { getFirebaseIdToken } from "./firebase.js";

/**
 * Calm Capital Premium (client).
 * Prices, codes and access are decided by /api/subscription; this file only
 * displays them. The paywall is ON only when the server says payments are set
 * up (Razorpay keys present), so the site never locks users out of a feature
 * they cannot buy.
 */
const CONFIG_CACHE = "cc_premium_config";
const statusCache = (email) => `cc_premium_status_${String(email || "").toLowerCase()}`;
const readCache = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const writeCache = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };

export function formatPrice(minor, cur) {
  if (minor == null) return "—";
  const v = minor / 100;
  const s = Number.isInteger(v) ? String(v) : v.toFixed(2);
  return cur === "INR" ? `₹${Math.round(v).toLocaleString("en-IN")}` : `$${s}`;
}

const PremiumContext = createContext(null);

export function PremiumProvider({ children }) {
  const { user } = useAuth();
  const email = (user?.email || "").toLowerCase();
  const [config, setConfig] = useState(() => readCache(CONFIG_CACHE) || { enabled: false, plans: [], currency: "USD" });
  const [status, setStatus] = useState(() => (email ? readCache(statusCache(email)) : null));
  const [checking, setChecking] = useState(false);
  // Trial links: /premium?trial=CODE. Kept until the visitor is signed in, then redeemed once.
  const [trial, setTrial] = useState(null); // { state: "pending"|"ok"|"error", code, until, days, msg }
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search).get("trial");
      if (q) {
        sessionStorage.setItem("cc_trial_code", q.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20));
        const u = new URL(window.location.href); u.searchParams.delete("trial");
        window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
      }
      const c = sessionStorage.getItem("cc_trial_code");
      if (c) setTrial({ state: "pending", code: c });
    } catch { /* storage blocked */ }
  }, []);
  useEffect(() => {
    if (!email || trial?.state !== "pending") return;
    let alive = true;
    (async () => {
      try {
        const token = await getFirebaseIdToken(email);
        if (!token || !alive) return;
        const r = await fetch("/api/subscription", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ action: "redeem-trial", code: trial.code }) });
        const d = await r.json().catch(() => null);
        try { sessionStorage.removeItem("cc_trial_code"); } catch { /* ignore */ }
        if (!alive) return;
        if (r.ok && d) { setStatus(d); writeCache(statusCache(email), d); setTrial({ state: "ok", until: d.until, days: d.trial?.days, already: d.trial?.already }); }
        else setTrial({ state: "error", msg: d?.error || "Could not start the free trial." });
      } catch { /* network: try again on next visit */ }
    })();
    return () => { alive = false; };
  }, [email, trial?.state, trial?.code]);

  useEffect(() => {
    let alive = true;
    fetch("/api/subscription?action=config")
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => { if (alive && c) { setConfig(c); writeCache(CONFIG_CACHE, c); } })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const refresh = useCallback(async () => {
    if (!email) { setStatus(null); return null; }
    setChecking(true);
    try {
      const token = await getFirebaseIdToken(email);
      if (!token) return null;
      const r = await fetch("/api/subscription?action=status", { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) return null;
      const s = await r.json();
      setStatus(s);
      writeCache(statusCache(email), s);
      return s;
    } catch {
      return null;
    } finally {
      setChecking(false);
    }
  }, [email]);

  useEffect(() => {
    setStatus(email ? readCache(statusCache(email)) : null);
    if (email) refresh();
  }, [email, refresh]);

  const active = !!(status?.active && status?.until && Date.parse(status.until) > Date.now());
  const value = useMemo(() => ({
    config,
    status,
    active,
    checking,
    locked: !active,
    refresh,
    trial,
    clearTrial: () => setTrial(null),
    setStatus: (s) => { setStatus(s); if (email) writeCache(statusCache(email), s); },
  }), [config, status, active, checking, refresh, email, trial]);

  return <PremiumContext.Provider value={value}>{children}</PremiumContext.Provider>;
}

export function usePremium() {
  return useContext(PremiumContext) || { config: { enabled: false, plans: [] }, locked: true, active: false, refresh: () => {} };
}

export function goPremium() {
  try {
    window.history.pushState({}, "", "/premium");
    window.dispatchEvent(new PopStateEvent("popstate"));
  } catch {
    window.location.href = "/premium";
  }
}

/** Top-bar "Unlock Premium" button; hidden for members and owners.
 *  mobile: compact pill for phones/tablets (the full button shows on xl screens). */
export function HeaderPremiumButton({ mobile = false }) {
  const { locked } = usePremium();
  if (!locked) return null;
  if (mobile) {
    return (
      <a href="/premium" data-testid="header-premium-m" aria-label="Unlock Premium"
        onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; e.preventDefault(); goPremium(); }}
        className="hidden min-[340px]:inline-flex md:hidden items-center justify-center gap-1 h-8 min-w-8 px-2 min-[430px]:px-2.5 rounded-xl text-[11px] font-bold no-underline shrink-0 text-white bg-gradient-to-r from-emerald-500 to-teal-500 shadow-[0_4px_12px_rgb(16_185_129/0.3)]">
        <Crown size={13} />
        <span className="hidden min-[430px]:inline">Premium</span>
      </a>
    );
  }
  return (
    <a href="/premium" data-testid="header-premium"
      onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; e.preventDefault(); goPremium(); }}
      className="hidden xl:inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-xs font-bold no-underline shrink-0 text-white bg-gradient-to-r from-emerald-500 to-teal-500 shadow-[0_4px_14px_rgb(16_185_129/0.3)] hover:opacity-95 transition-opacity">
      <Crown size={14} />
      <span>Unlock Premium</span>
    </a>
  );
}

// ── Lock UI ────────────────────────────────────────────────────────────────
export function ScoreLockBadge({ className = "" }) {
  return (
    <span role="button" tabIndex={0} onClick={(e) => { e.preventDefault(); e.stopPropagation(); goPremium(); }} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); goPremium(); } }}
      className={`relative z-10 inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ring-1 ring-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 cursor-pointer ${className}`}
      title="CalmCapital Score is a Premium feature">
      <Lock size={10} strokeWidth={2.4} /> Premium
    </span>
  );
}

export function ScoreLockPanel({ compact = false, title = "CalmCapital Score", subtitle = "" }) {
  return (
    <div className={`relative overflow-hidden rounded-2xl ring-1 ring-emerald-500/25 bg-gradient-to-br from-emerald-500/[0.07] via-panel to-teal-500/[0.05] ${compact ? "p-3" : "p-4"}`}>
      <div className="flex items-center gap-3">
        <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-[0_6px_16px_rgb(16_185_129/0.35)]"><Lock size={17} strokeWidth={2.3} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">{title} <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">· Premium</span></p>
          {!compact && <p className="text-[11px] text-muted mt-0.5">{subtitle || "Score, 3-test breakdown, Listing Strength % and score comparison for every IPO."}</p>}
        </div>
        <span role="button" tabIndex={0} onClick={(e) => { e.preventDefault(); e.stopPropagation(); goPremium(); }} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); goPremium(); } }}
          className="relative z-10 shrink-0 inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl text-white bg-gradient-to-r from-emerald-500 to-teal-500 hover:opacity-95 cursor-pointer border-0 shadow-[0_6px_16px_rgb(16_185_129/0.3)]">
          <Crown size={13} /> Unlock
        </span>
      </div>
    </div>
  );
}

// ── Razorpay checkout ──────────────────────────────────────────────────────
function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

// ── Cashfree checkout (JS SDK v3) ──────────────────────────────────────────
function loadCashfree() {
  if (window.Cashfree) return Promise.resolve(true);
  return new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    s.onload = () => resolve(!!window.Cashfree);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

// ── Premium page (/premium) ────────────────────────────────────────────────
export function PremiumPage() {
  const { user, openAuthModal } = useAuth();
  const premium = usePremium();
  const { config, active, status } = premium;
  const cur = config.currency || "USD";
  // Creator links: /premium?code=CREATOR10 (kept for this visit)
  const [code, setCode] = useState(() => {
    try {
      const q = new URLSearchParams(window.location.search).get("code");
      if (q) { sessionStorage.setItem("cc_ref_code", q.toUpperCase()); return q.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20); }
      return sessionStorage.getItem("cc_ref_code") || "";
    } catch { return ""; }
  });
  const [quotes, setQuotes] = useState({}); // plan -> {codeValid, amount}
  const [codeMsg, setCodeMsg] = useState("");
  const [applied, setApplied] = useState(""); // the code the quotes are for
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const [justPaid, setJustPaid] = useState(false);
  const [welcome, setWelcome] = useState(false); // "Join our Telegram" popup right after payment
  useEffect(() => { if (justPaid) setWelcome(true); }, [justPaid]);
  useEffect(() => {
    if (!welcome) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setWelcome(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [welcome]);

  const applyCode = async (given) => {
    setCodeMsg(""); setError("");
    const c = String(typeof given === "string" ? given : code).trim();
    if (!c) { setQuotes({}); return; }
    try {
      const out = {};
      for (const p of config.plans || []) {
        const r = await fetch("/api/subscription", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "quote", plan: p.id, code: c }) });
        const d = await r.json().catch(() => null);
        if (!r.ok) { setCodeMsg(d?.error || "Could not check the code."); return; }
        out[p.id] = d;
      }
      setQuotes(out);
      setApplied(c.toUpperCase());
      const any = Object.values(out).some((q) => q.codeValid);
      const via = Object.values(out).find((q) => q.creator)?.creator;
      const offs = Object.values(out).filter((q) => q.codeValid).map((q) => q.pctOff).filter((v) => v > 0);
      const off = offs.length ? (new Set(offs).size > 1 ? `up to ${Math.max(...offs)}` : offs[0]) : null;
      setCodeMsg(any ? (via ? `Code applied · via ${via}.` : `Code ${c.toUpperCase()} applied${off ? ` · ${off}% off` : ""}.`) : "That code is not valid.");
    } catch {
      setCodeMsg("Could not check the code. Try again.");
    }
  };

  // Creator code applied: buyers are told what the creator sees, and only then does the server save it.
  const creatorVia = applied === code.trim().toUpperCase() ? Object.values(quotes).find((q) => q.creator)?.creator || "" : "";

  const cashfreeOn = config.provider === "cashfree";
  const [phone, setPhone] = useState(() => { try { return localStorage.getItem("cc_pay_phone") || ""; } catch { return ""; } });
  const phoneOk = /^[6-9]\d{9}$/.test(phone);

  /** Ask our server whether a Cashfree order is paid; unlock Premium if so. */
  const verifyCashfree = async (orderId) => {
    try {
      const t2 = await getFirebaseIdToken(user.email);
      const v = await fetch("/api/subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${t2}` },
        body: JSON.stringify({ action: "verify", cf_order_id: orderId }),
      });
      const d = await v.json().catch(() => null);
      if (!v.ok) { setError(d?.error || "Payment received; activation is pending. Refresh in a few minutes."); return; }
      premium.setStatus(d);
      setJustPaid(true);
    } catch {
      setError("Payment received; activation is pending. Refresh in a few minutes.");
    }
  };

  // Back from Cashfree's payment page (when the popup couldn't open, e.g. in-app browsers).
  const returned = React.useRef(false);
  useEffect(() => {
    if (returned.current || !user?.email) return;
    let id = null;
    try { id = new URLSearchParams(window.location.search).get("cf_order"); } catch { /* no URL */ }
    if (!id) return;
    returned.current = true;
    try { const u = new URL(window.location.href); u.searchParams.delete("cf_order"); window.history.replaceState({}, "", u.pathname + u.search); } catch { /* keep URL */ }
    verifyCashfree(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.email]);

  const buyCashfree = async (planId, token) => {
    if (!phoneOk) { setError("Enter your 10-digit mobile number above to pay."); return; }
    try { localStorage.setItem("cc_pay_phone", phone); } catch { /* optional */ }
    const r = await fetch("/api/subscription", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: "order", plan: planId, code: code.trim(), phone, creatorNotice: !!creatorVia }),
    });
    const order = await r.json().catch(() => null);
    if (!r.ok) { setError(order?.error || "Could not start the payment."); return; }
    if (!(await loadCashfree())) { setError("Payment window could not load. Check your connection or ad blocker."); return; }
    const cashfree = window.Cashfree({ mode: order.mode === "sandbox" ? "sandbox" : "production" });
    const result = await cashfree.checkout({ paymentSessionId: order.paymentSessionId, redirectTarget: "_modal" });
    if (result?.error) {
      // Closed the window or the payment failed: check anyway, in case it went through.
      const t3 = await getFirebaseIdToken(user.email);
      const v = await fetch("/api/subscription", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${t3}` }, body: JSON.stringify({ action: "verify", cf_order_id: order.orderId }) });
      const d = await v.json().catch(() => null);
      if (v.ok) { premium.setStatus(d); setJustPaid(true); }
      else if (v.status !== 402) setError(d?.error || "Payment could not be verified.");
      return;
    }
    if (result?.paymentDetails) await verifyCashfree(order.orderId);
  };

  const buy = async (planId) => {
    setError("");
    if (!user?.email) { openAuthModal?.("signin"); return; }
    if (cashfreeOn) {
      setBusy(planId);
      try {
        const token = await getFirebaseIdToken(user.email);
        if (!token) { setError("Please sign in with Google again to continue."); return; }
        await buyCashfree(planId, token);
      } catch {
        setError("Could not start the payment. Try again.");
      } finally {
        setBusy(null);
      }
      return;
    }
    setBusy(planId);
    try {
      const token = await getFirebaseIdToken(user.email);
      if (!token) { setError("Please sign in with Google again to continue."); return; }
      const r = await fetch("/api/subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "order", plan: planId, code: code.trim(), creatorNotice: !!creatorVia }),
      });
      const order = await r.json().catch(() => null);
      if (!r.ok) { setError(order?.error || "Could not start the payment."); return; }
      if (!(await loadRazorpay())) { setError("Payment window could not load. Check your connection or ad blocker."); return; }
      const rzp = new window.Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: order.currency,
        name: "Calm Capital",
        description: `Premium · ${planId === "yearly" ? "1 year" : "1 month"}`,
        prefill: { email: order.email, name: order.name },
        theme: { color: "#1c9bda" },
        handler: async (resp) => {
          try {
            const t2 = await getFirebaseIdToken(user.email);
            const v = await fetch("/api/subscription", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${t2}` },
              body: JSON.stringify({ action: "verify", ...resp }),
            });
            const d = await v.json().catch(() => null);
            if (!v.ok) { setError(d?.error || "Payment received; activation is pending. Refresh in a few minutes."); return; }
            premium.setStatus(d);
            setJustPaid(true);
          } catch {
            setError("Payment received; activation is pending. Refresh in a few minutes.");
          }
        },
        modal: { ondismiss: () => setBusy(null) },
      });
      rzp.on("payment.failed", (e) => setError(e?.error?.description || "Payment failed. No money was taken, or it will be refunded by your bank."));
      rzp.open();
    } catch {
      setError("Could not start the payment. Try again.");
    } finally {
      setBusy(null);
    }
  };

  // Auto-apply a creator code that came in the link, once plans are known.
  const autoApplied = React.useRef(false);
  useEffect(() => {
    // No creator code in the link: the public code is applied for everyone.
    const c = code || config.publicCode?.code || "";
    if (autoApplied.current || !(config.plans || []).length || !c) return;
    autoApplied.current = true;
    if (!code) setCode(c);
    applyCode(c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.enabled, config.plans, config.publicCode]);

  const untilText = status?.until ? new Date(status.until).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
  const telegram = status?.telegram;
  // Members' group: WhatsApp Community (preferred, owner 23 Dec 2026) or Telegram.
  const invite = status?.whatsapp
    ? { url: status.whatsapp, name: "WhatsApp group", color: "#25D366", Icon: MessageCircle, note: "Tap below and send a join request. We approve paid members, and other members can't see your phone number." }
    : telegram ? { url: telegram, name: "Telegram", color: "#229ED9", Icon: Send, note: "Tap below and send a join request. Requests from members are approved by our team." } : null;

  const trial = premium.trial;
  return (
    <div className="space-y-5">
      {trial && (
        <div data-testid="trial-banner" className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${trial.state === "error" ? "border-down/30 bg-down/[0.06]" : "border-amber-400/40 bg-amber-400/[0.08]"}`}>
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white bg-gradient-to-br from-amber-400 to-orange-500"><Sparkles size={18} /></span>
            <div>
              {trial.state === "pending" && <><p className="text-sm font-semibold text-ink">You're invited to try Calm Capital Premium free</p><p className="text-xs text-muted mt-0.5">{user?.email ? "Starting your free trial…" : "Sign in with Google to start your free trial. No payment needed."}</p></>}
              {trial.state === "ok" && <><p className="text-sm font-semibold text-ink">{trial.already ? "Your free trial is active" : "Free trial started. Enjoy Premium!"}</p><p className="text-xs text-muted mt-0.5">Full Premium{trial.until ? ` until ${new Date(trial.until).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : ""}: CalmCapital Score, similar past IPOs, anchor investor list and the 3 PM brief.</p></>}
              {trial.state === "error" && <><p className="text-sm font-semibold text-ink">Free trial couldn't start</p><p className="text-xs text-muted mt-0.5">{trial.msg}</p></>}
            </div>
          </div>
          {trial.state === "pending" && !user?.email ? (
            <button type="button" onClick={() => openAuthModal?.("signin")} className="h-10 px-4 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-amber-500 to-orange-500 shrink-0 cursor-pointer">Sign in to start</button>
          ) : trial.state !== "pending" ? (
            <button type="button" onClick={premium.clearTrial} aria-label="Close" className="w-9 h-9 rounded-full flex items-center justify-center text-muted hover:text-ink hover:bg-panel-2 shrink-0"><X size={16} /></button>
          ) : <Loader2 size={18} className="animate-spin text-amber-500 shrink-0" />}
        </div>
      )}
      {/* Hero */}
      <div className="relative overflow-hidden rounded-2xl border border-line bg-panel p-5 sm:p-7">
        <div aria-hidden="true" className="pointer-events-none absolute -top-32 -right-24 w-[26rem] h-[26rem] rounded-full" style={{ background: "radial-gradient(closest-side, rgb(245 158 11 / 0.16), transparent)" }} />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-36 left-10 w-80 h-80 rounded-full" style={{ background: "radial-gradient(closest-side, rgb(139 92 246 / 0.10), transparent)" }} />
        <div className="relative flex items-start gap-4">
          <span className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 text-white bg-gradient-to-br from-amber-400 to-orange-500 shadow-[0_8px_20px_rgb(245_158_11/0.35)]"><Crown size={22} /></span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-600 dark:text-amber-400">Calm Capital Premium</p>
            <h1 className="font-display text-2xl md:text-[30px] font-semibold text-ink tracking-tight mt-1">Every IPO, decoded in seconds.</h1>
            <p className="text-sm text-muted mt-2 max-w-2xl leading-relaxed">Stop guessing from noisy chats and tips. Premium turns official exchange data and company financials into one clear score, shows how IPOs like this one have listed in the past, and lets you compare any two IPOs score for score.</p>
          </div>
        </div>
        <div className="relative grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
          {[
            { icon: ShieldCheck, t: "CalmCapital Score", d: "One clear rating out of 100 for every IPO, updated live while bidding is open" },
            { icon: Check, t: "Know exactly why", d: "See whether it passes investor demand, financial health & valuation, and institutional (QIB) demand" },
            { icon: Target, t: "Listing Strength %", d: "How often IPOs like this one listed 5%+ above the issue price, from years of NSE listing data" },
            { icon: History, t: "Similar past IPOs", d: "The 5 past IPOs most like this one, side by side, and how each actually listed" },
            { icon: Landmark, t: "Full anchor investor list", d: "Every anchor by name and amount, mutual fund and insurer share, and when they can sell" },
            { icon: Mail, t: "3 PM IPO brief", d: "An email on bidding days before the 5 PM close: live QIB, NII and retail subscription, scores, demand and anchor unlocks" },
            { icon: Scale, t: "Score comparison", d: "Put any two IPOs side by side: score, every test and Listing Strength, with a clear winner" },
            { icon: Users, t: "Private members community", d: "A direct invite to our members-only community, unlocked right after payment" },
          ].map(({ icon: I, t, d }) => (
            <div key={t} className="rounded-xl bg-panel-2/70 ring-1 ring-line p-3.5 flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-amber-500/10 text-amber-600 dark:text-amber-400"><I size={17} /></span>
              <span className="min-w-0"><span className="block text-sm font-semibold text-ink">{t}</span><span className="block text-[11px] text-muted leading-snug">{d}</span></span>
            </div>
          ))}
        </div>
        <div className="relative mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-muted">
          {["Live subscription data", "Financials from the company's offer document", "Verified NSE listing prices", "No grey-market tips"].map((x) => (
            <span key={x} className="inline-flex items-center gap-1.5"><Check size={12} className="text-up" />{x}</span>
          ))}
        </div>
      </div>

      {/* Right after payment: welcome + members' group invite (WhatsApp or Telegram) */}
      {welcome && active && (
        <div data-testid="paid-welcome" role="dialog" aria-modal="true" aria-labelledby="paid-welcome-title"
          className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setWelcome(false)}>
          <div className="relative w-full max-w-md rounded-3xl bg-panel border border-line shadow-2xl p-6 sm:p-7 text-center" onClick={(e) => e.stopPropagation()}>
            <button type="button" aria-label="Close" onClick={() => setWelcome(false)}
              className="absolute top-3 right-3 w-9 h-9 rounded-full flex items-center justify-center text-muted hover:text-ink hover:bg-panel-2"><X size={18} /></button>
            <span className="mx-auto w-14 h-14 rounded-2xl flex items-center justify-center text-white bg-gradient-to-br from-emerald-500 to-teal-500 shadow-[0_10px_24px_rgb(16_185_129/0.35)]"><Check size={28} strokeWidth={2.8} /></span>
            <h2 id="paid-welcome-title" className="font-display text-xl sm:text-2xl font-semibold text-ink mt-4">Payment successful. Welcome to Premium!</h2>
            <p className="text-sm text-muted mt-2">
              {status?.plan === "yearly" ? "Yearly" : "Monthly"} plan{untilText ? ` · access until ${untilText}` : ""}. CalmCapital Score is now unlocked across the site.
            </p>
            {invite ? (
              <>
                <div className="mt-5 rounded-2xl p-4 text-left ring-1" style={{ background: `${invite.color}14`, "--tw-ring-color": `${invite.color}40` }}>
                  <p className="text-sm font-semibold text-ink flex items-center gap-2"><invite.Icon size={15} style={{ color: invite.color }} /> Join the members-only {invite.name}</p>
                  <p className="text-xs text-muted mt-1 leading-relaxed">{invite.note}</p>
                </div>
                <a href={invite.url} target="_blank" rel="noopener noreferrer" data-testid="paid-welcome-telegram"
                  className="mt-4 w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold text-white hover:opacity-95 no-underline" style={{ background: invite.color }}>
                  <invite.Icon size={16} /> Join our {invite.name}
                </a>
                <button type="button" onClick={() => setWelcome(false)} className="mt-2 w-full py-2.5 text-sm font-medium text-muted hover:text-ink">Later</button>
              </>
            ) : (
              <button type="button" onClick={() => setWelcome(false)} className="mt-5 w-full px-5 py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-emerald-500 to-teal-500">Continue</button>
            )}
            <p className="text-[11px] text-subtle mt-3">A receipt has been emailed to {user?.email}. The invite is also on this page anytime.</p>
          </div>
        </div>
      )}

      {/* Member state */}
      {active && (
        <div className="rounded-2xl border border-up/30 bg-up/[0.06] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl flex items-center justify-center bg-up/15 text-up"><Check size={18} strokeWidth={2.6} /></span>
            <div>
              <p className="text-sm font-semibold text-ink">{justPaid ? "Payment successful. Premium is active!" : "Premium is active"}</p>
              <p className="text-xs text-muted mt-0.5">{status?.plan === "admin" ? "Owner access" : `${status?.plan === "yearly" ? "Yearly" : "Monthly"} plan · access until ${untilText}`}. CalmCapital Score is unlocked across the site.</p>
            </div>
          </div>
          {invite ? (
            <div className="flex flex-col items-stretch sm:items-end gap-1.5 shrink-0">
              <a href={invite.url} target="_blank" rel="noopener noreferrer" data-testid="member-invite"
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-95 no-underline" style={{ background: invite.color }}>
                <invite.Icon size={15} /> Join our {invite.name}
              </a>
              {status?.whatsapp && telegram ? <a href={telegram} target="_blank" rel="noopener noreferrer" className="text-[11px] text-muted hover:text-ink text-center">Also on Telegram</a> : null}
            </div>
          ) : (
            <p className="text-xs text-muted">Members' group invite coming soon.</p>
          )}
        </div>
      )}

      {!(config.plans || []).length ? (
        <div className="rounded-2xl border border-dashed border-line bg-panel p-8 text-center">
          <Sparkles size={26} className="mx-auto text-amber-500 mb-2" />
          <p className="text-sm font-semibold text-ink">Premium is launching soon</p>
          <p className="text-xs text-muted mt-1">Payments are being set up. The CalmCapital Score, Listing Strength %, similar past IPOs, the anchor investor list, the 3 PM brief and score comparison unlock for members as soon as plans open.</p>
        </div>
      ) : (
        <>
          {!config.enabled && (
            <div className="rounded-2xl px-4 py-3 bg-amber-500/[0.08] ring-1 ring-amber-500/30 flex items-center gap-2.5 text-sm text-ink" data-testid="payments-soon">
              <Sparkles size={16} className="text-amber-500 shrink-0" />
              <span><span className="font-semibold">Payments open in a few days.</span> <span className="text-muted">These are the final prices; you'll be able to subscribe here.</span></span>
            </div>
          )}
          {/* Public code: shown to everyone and applied by default */}
          {config.publicCode && (
            <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-r from-emerald-500/[0.12] to-teal-500/[0.08] ring-1 ring-emerald-500/35 flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white flex items-center justify-center shrink-0"><Tag size={18} /></span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">{config.publicCode.pcts && config.publicCode.pcts.monthly !== config.publicCode.pcts.yearly
                    ? `Up to ${config.publicCode.pct}% off: ${config.publicCode.pcts.yearly}% on Yearly, ${config.publicCode.pcts.monthly}% on Monthly`
                    : `${config.publicCode.pct}% off both plans`}</p>
                  <p className="text-xs text-muted">Use code <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 tracking-wide">{config.publicCode.code}</span> at checkout</p>
                </div>
              </div>
              {code === config.publicCode.code && Object.values(quotes).some((q) => q.codeValid) ? (
                <span className="inline-flex items-center gap-1.5 self-start sm:self-auto text-xs font-semibold px-3 py-2 rounded-xl bg-emerald-500 text-white"><Check size={14} /> Applied</span>
              ) : (
                <button type="button" onClick={() => { setCode(config.publicCode.code); applyCode(config.publicCode.code); }}
                  className="self-start sm:self-auto px-4 py-2 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-emerald-500 to-teal-500 hover:opacity-95 cursor-pointer border-0">Apply code</button>
              )}
            </div>
          )}

          {/* Code */}
          <div className="rounded-2xl border border-line bg-panel p-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-ink">Have a different code?</p>
              <p className="text-[11px] text-muted">Creator and partner codes go here.</p>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === "Enter" && applyCode()} placeholder="ENTER CODE"
                className="flex-1 sm:w-48 px-3 py-2 rounded-xl text-sm font-mono bg-panel-2 border border-line text-ink placeholder:text-subtle focus:outline-none focus:border-brand" />
              <button type="button" onClick={() => applyCode()} className="px-4 py-2 rounded-xl text-sm font-semibold bg-ink text-panel hover:opacity-90 cursor-pointer border-0">Apply</button>
            </div>
          </div>
            {codeMsg && <p className={`text-xs mt-2 ${/applied/.test(codeMsg) ? "text-up" : "text-down"}`}>{codeMsg}</p>}
            {creatorVia && (
              <p data-testid="creator-notice" className="text-xs mt-1.5 text-muted">If you continue to payment with this code, {creatorVia} will see your first name, partly hidden email (like ra••••@gmail.com) and plan. <a href="/privacy" className="text-brand hover:underline">Privacy Policy</a></p>
            )}
          </div>

          {/* Cashfree needs a mobile number for every payment */}
          {cashfreeOn && user?.email && (
            <div className="rounded-2xl border border-line bg-panel p-4 flex flex-col sm:flex-row sm:items-center gap-3" data-testid="pay-phone">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-ink">Mobile number</p>
                <p className="text-[11px] text-muted">Needed by our payment partner for your payment. We don't use it for anything else.</p>
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <span className="px-3 py-2 rounded-xl text-sm bg-panel-2 border border-line text-muted">+91</span>
                <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} inputMode="numeric" autoComplete="tel-national" placeholder="10-digit mobile"
                  className={`flex-1 sm:w-44 px-3 py-2 rounded-xl text-sm bg-panel-2 border text-ink placeholder:text-subtle focus:outline-none ${phone && !phoneOk ? "border-down" : "border-line focus:border-brand"}`} />
              </div>
            </div>
          )}

          {/* Plans */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(config.plans || []).map((p) => {
              const q = quotes[p.id];
              const discounted = q?.codeValid;
              const yearly = p.id === "yearly";
              // Yearly vs paying monthly for 12 months, compared like for like (both with code, or both without).
              const mPlan = (config.plans || []).find((x) => x.id === "monthly");
              const shown = discounted ? q.amount : p.full;
              const mq = quotes.monthly;
              const mCmp = mPlan ? (discounted && mq?.codeValid ? mq.amount : mPlan.full) : 0;
              const savePct = yearly && mCmp ? Math.round((1 - shown / (12 * mCmp)) * 100) : 0;
              return (
                <div key={p.id} className={`relative overflow-hidden rounded-2xl border bg-panel p-5 sm:p-6 flex flex-col ${yearly ? "order-first md:order-none border-emerald-500/50 ring-1 ring-emerald-500/20 shadow-[0_10px_30px_rgb(16_185_129/0.14)]" : "border-line"}`}>
                  {yearly && <span className="absolute top-4 right-4 text-[10px] font-bold px-2 py-0.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 text-white">BEST VALUE</span>}
                  <p className="text-sm font-semibold text-muted">{p.label}</p>
                  <div className="mt-2 flex items-baseline gap-2">
                    {discounted ? (
                      <>
                        <span className="font-display text-4xl font-semibold text-ink tabular-nums">{formatPrice(q.amount, cur)}</span>
                        <span className="text-lg text-subtle line-through tabular-nums">{formatPrice(p.full, cur)}</span>
                      </>
                    ) : (
                      <span className="font-display text-4xl font-semibold text-ink tabular-nums">{formatPrice(p.full, cur)}</span>
                    )}
                    <span className="text-sm text-muted">/ {yearly ? "year" : "month"}</span>
                  </div>
                  <p className={`text-xs mt-1.5 ${discounted ? "text-up font-semibold" : "text-muted"}`}>
                    {discounted ? `${q.pctOff ?? p.discountPct}% off applied` : p.pub && config.publicCode ? `${formatPrice(p.pub, cur)} with code ${config.publicCode.code}` : `${formatPrice(p.withCode, cur)} with a ${p.discountPct}% off code`}
                  </p>
                  {yearly && savePct > 0 && (
                    <p className="mt-2 inline-flex self-start items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                      Just {formatPrice(shown / 12, cur)}/month · save {savePct}% vs monthly
                    </p>
                  )}
                  <ul className="mt-4 space-y-2 text-sm text-ink flex-1">
                    {["CalmCapital Score on every IPO", "Why each IPO passes or fails all 3 tests", "Listing Strength % from years of listing data", "Score comparison of any two IPOs", "Live updates while bidding is open"].map((f) => (
                      <li key={f} className="flex items-start gap-2"><Check size={15} className="text-up shrink-0 mt-0.5" />{f}</li>
                    ))}
                  </ul>
                  <button type="button" disabled={!!busy || !config.enabled} onClick={() => buy(p.id)}
                    className={`mt-5 w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-semibold cursor-pointer border-0 disabled:opacity-60 ${yearly ? "text-white bg-gradient-to-r from-emerald-500 to-teal-500 shadow-[0_8px_20px_rgb(16_185_129/0.3)] hover:opacity-95" : "text-ink bg-panel-2 ring-1 ring-line hover:bg-panel-2/70"}`}>
                    {busy === p.id ? <Loader2 size={15} className="animate-spin" /> : <Crown size={15} />}
                    {!config.enabled ? "Opening soon" : !user?.email ? "Sign in to subscribe" : active ? `Extend by 1 ${yearly ? "year" : "month"}` : `Get ${p.label}`}
                  </button>
                  <p className="text-[10px] text-subtle mt-2 text-center">One-time payment for {yearly ? "365" : "30"} days · no auto-renewal</p>
                </div>
              );
            })}
          </div>

          {error && (
            <div className="rounded-xl border border-down/30 bg-down/[0.06] px-4 py-3 flex items-start gap-2 text-sm text-down">
              <X size={16} className="shrink-0 mt-0.5" /> {error}
            </div>
          )}
        </>
      )}

      {/* Creator program */}
      <a href="/creator" onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; e.preventDefault(); try { window.history.pushState({}, "", "/creator"); window.dispatchEvent(new PopStateEvent("popstate")); } catch { window.location.href = "/creator"; } }}
        data-testid="premium-creator"
        className="relative overflow-hidden flex flex-col sm:flex-row sm:items-center gap-4 rounded-2xl p-5 sm:p-6 no-underline text-white bg-[#0b0f1a] ring-1 ring-amber-400/30 shadow-[0_10px_30px_rgb(0_0_0/0.18)] hover:ring-amber-400/60 transition-all">
        <span aria-hidden="true" className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full" style={{ background: "radial-gradient(closest-side, rgb(245 158 11 / 0.25), transparent)" }} />
        <span className="relative w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-[#1a1203] flex items-center justify-center shrink-0 shadow-[0_8px_20px_rgb(245_158_11/0.35)]"><Rocket size={22} /></span>
        <span className="relative flex-1 min-w-0">
          <span className="block text-lg sm:text-xl font-bold tracking-tight">Are you a creator? Earn with Calm Capital</span>
          <span className="block text-sm text-white/65 mt-1">Get your own code that gives your audience a big discount on Premium, and track every use and purchase live.</span>
        </span>
        <span className="relative inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl text-sm font-bold text-[#1a1203] bg-gradient-to-r from-amber-300 to-amber-500 shrink-0 self-start sm:self-auto">Become a creator <span aria-hidden="true">&rarr;</span></span>
      </a>

      <p className="text-[11px] text-subtle leading-relaxed px-1">
        Payments are processed securely by our RBI-authorised payment partner. Access is linked to your Google account and lasts for the period you buy; plans don't auto-renew. See our <a href="/refund-policy" className="text-brand hover:underline">Refund &amp; Cancellation Policy</a> or <a href="/contact" className="text-brand hover:underline">contact us</a>. Calm Capital is not registered with SEBI as an investment adviser or research analyst. The CalmCapital Score, Listing Strength % and score comparison are educational, data-based summaries of public data and past results, not a recommendation to apply for, buy or sell any security. Past results don't guarantee future listings.
      </p>
    </div>
  );
}
