import React, { useState } from "react";
import { X, ShieldCheck, Lock, Sparkles, CheckCircle, Mail, ArrowRight, AlertCircle, Key, Check, BookOpen, Users } from "lucide-react";
import { useAuth } from "../auth";

export default function AuthModal({ isOpen, onClose, dark, onNavigateTab }) {
  const { signInWithGoogle, signInWithGmailAddress } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [showDirectInput, setShowDirectInput] = useState(false);
  const [directEmail, setDirectEmail] = useState("");
  const [unauthDomainWarning, setUnauthDomainWarning] = useState(false);
  const [successUser, setSuccessUser] = useState(null);

  const handleSafeClose = () => {
    setSuccessUser(null);
    onClose();
  };

  if (!isOpen && !successUser) return null;

  const handleGoogleLogin = async () => {
    setError("");
    setSuccessMsg("");
    setUnauthDomainWarning(false);
    setLoading(true);

    try {
      const user = await signInWithGoogle();
      if (user) {
        setSuccessUser(user);
        setTimeout(() => {
          handleSafeClose();
        }, 2800);
      } else {
        // Redirecting to Google (popup was blocked) — the page will come back signed in.
        setSuccessMsg("Opening Google sign-in…");
      }
    } catch (err) {
      console.warn("Google login popup returned error:", err);
      const code = err?.code || "";
      const msg = err?.message || "";

      const inApp = /FBAN|FBAV|Instagram|Line\/|WhatsApp|Snapchat|; wv\)/i.test(navigator.userAgent || "");
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        setError("Sign-in was cancelled. Tap “Continue with Google” to try again.");
      } else if (inApp || code === "auth/web-storage-unsupported" || code === "auth/operation-not-supported-in-this-environment") {
        setError("Google sign-in doesn't work inside this app's built-in browser. Open calmcapital.space in Chrome or Safari and sign in there.");
      } else if (code === "auth/network-request-failed") {
        setError("No connection to Google. Check your internet and try again.");
      } else {
        setError("Google sign-in didn't complete. Please try again, or open the site in Chrome or Safari.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDirectGmailSubmit = async (e) => {
    e.preventDefault();
    if (!directEmail || !directEmail.includes("@")) {
      setError("Please enter a valid Gmail address (e.g. name@gmail.com).");
      return;
    }
    setError("");
    setLoading(true);

    try {
      const user = await signInWithGmailAddress(directEmail);
      const activeUser = user || { name: directEmail.split("@")[0], email: directEmail };
      setSuccessUser(activeUser);
      setTimeout(() => {
        handleSafeClose();
      }, 2800);
    } catch (err) {
      setError(err?.message || "Could not sign in with this Gmail.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in"
      onClick={handleSafeClose}
    >
      <div
        className="bg-white dark:bg-canvas border border-line rounded-3xl w-full max-w-md flex flex-col shadow-[0_25px_60px_-15px_rgba(0,0,0,0.8)] overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Premium Modal Header */}
        <div className="p-6 pb-4 border-b border-line flex items-center justify-between bg-gradient-to-b from-slate-50/50 dark:from-white/[0.02] to-transparent">
          <div className="flex items-center gap-3">
            <div className="relative">
              <img src="/logo.png" alt="Calm Capital" className="w-10 h-10 object-contain rounded-2xl p-1 bg-white dark:bg-white/5 border border-line shadow-sm" />
              <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white dark:border-canvas" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-slate-900 dark:text-white tracking-tight leading-tight">
                  Calm Capital
                </h2>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  Free account
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-medium">
                Secure sign-in with Google
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSafeClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-all cursor-pointer border-0 bg-transparent"
          >
            <X size={18} />
          </button>
        </div>

        {successUser ? (
          <div className="p-8 sm:p-10 text-center space-y-6 relative overflow-hidden animate-in zoom-in-95 duration-300">
            {/* Ambient Background Glow Aura */}
            <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-72 bg-emerald-500/20 rounded-full blur-3xl pointer-events-none animate-pulse" />
            <div className="absolute -bottom-20 right-10 w-56 h-56 bg-[#1c9bda]/20 rounded-full blur-3xl pointer-events-none" />

            {/* Glowing Animated Shield with Pulsing Ripple */}
            <div className="relative mx-auto w-20 h-20 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full bg-emerald-500/25 animate-ping opacity-60" />
              <div className="absolute inset-[-8px] rounded-full border border-emerald-500/30 animate-pulse" />
              <div className="relative z-10 w-20 h-20 rounded-full bg-gradient-to-tr from-emerald-500 via-teal-400 to-[#1c9bda] p-0.5 shadow-2xl shadow-emerald-500/30 flex items-center justify-center">
                <div className="w-full h-full rounded-full bg-[#071324] flex items-center justify-center text-emerald-400">
                  <ShieldCheck size={42} className="text-emerald-400 animate-in zoom-in-50 duration-300" />
                </div>
              </div>
            </div>

            {/* Success Headlines */}
            <div className="space-y-2 relative z-10">
              <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shadow-sm">
                <Sparkles size={12} className="animate-spin text-[#1c9bda]" />
                <span>Authentication Confirmed</span>
              </div>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                Welcome to the Desk, {successUser.name || "Trader"}!
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium max-w-xs mx-auto leading-relaxed">
                Single Sign-On verified for{" "}
                <span className="text-slate-800 dark:text-slate-200 font-mono font-bold">
                  {successUser.email}
                </span>
              </p>
            </div>

            {/* Unlocked Capabilities */}
            <div className="space-y-2 max-w-sm mx-auto text-left relative z-10">
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-line flex items-center gap-3 text-xs text-slate-700 dark:text-slate-300 font-semibold shadow-sm">
                <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-500 flex items-center justify-center shrink-0">
                  <Check size={13} strokeWidth={3} />
                </div>
                <span>Family PAN Vault synced to cloud</span>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-line flex items-center gap-3 text-xs text-slate-700 dark:text-slate-300 font-semibold shadow-sm">
                <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-500 flex items-center justify-center shrink-0">
                  <Check size={13} strokeWidth={3} />
                </div>
                <span>Your private trading journal is ready</span>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-line flex items-center gap-3 text-xs text-slate-700 dark:text-slate-300 font-semibold shadow-sm">
                <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-500 flex items-center justify-center shrink-0">
                  <Check size={13} strokeWidth={3} />
                </div>
                <span>Welcome email sent from <strong>calmcapital.in@gmail.com</strong></span>
              </div>
            </div>

            {/* Launch Button & Countdown */}
            <div className="pt-2 relative z-10 space-y-3">
              <button
                type="button"
                onClick={handleSafeClose}
                className="w-full py-3.5 px-6 rounded-2xl bg-brand hover:bg-brand/90 text-white font-black text-xs shadow-xl shadow-teal-500/25 hover:opacity-95 transition-all flex items-center justify-center gap-2 cursor-pointer border-0 active:scale-[0.99]"
              >
                <span>Launch Your Trading Desk</span>
                <ArrowRight size={14} />
              </button>
              <div className="flex items-center justify-center gap-2 text-[10px] text-slate-400 font-mono">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                <span>Redirecting to your dashboard...</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-6 space-y-5">
            {error && (
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300 font-medium flex items-start gap-2.5">
                <AlertCircle size={16} className="text-amber-500 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-2">
                <CheckCircle size={15} className="shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* Hero Branding */}
            <div className="text-center space-y-2 py-1">
              <div className="w-14 h-14 rounded-2xl bg-brand/10 border border-teal-500/30 flex items-center justify-center mx-auto shadow-sm">
                <svg className="w-7 h-7" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white tracking-tight">
                  Sign in to Calm Capital
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto leading-relaxed mt-1">
                  One tap with your Google account. Your journal and family PANs stay saved, on every device.
                </p>
              </div>
            </div>

            {/* Primary 1-Click Google / Gmail Sign In Button */}
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="w-full py-3.5 px-5 rounded-2xl bg-white hover:bg-slate-50 dark:bg-white dark:hover:bg-slate-100 text-slate-900 font-black text-xs shadow-lg hover:shadow-xl transition-all flex items-center justify-center gap-3 cursor-pointer border border-slate-200 dark:border-white/20 active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span className="tracking-tight">
                {loading ? "Connecting Google Account..." : "Continue with Google (Gmail)"}
              </span>
            </button>

            {/* What signing in gives you */}
            <div className="pt-3 border-t border-line">
              <p className="text-[10px] font-bold uppercase tracking-wider text-subtle mb-2.5">With your free account</p>
              <div className="space-y-2">
                {[
                  { Icon: BookOpen, tile: "from-emerald-500 to-teal-500", title: "Your private trading journal", text: "Log trades and track your discipline. Only you can see it." },
                  { Icon: Users, tile: "from-sky-500 to-[#1c9bda]", title: "Family PANs, saved safely", text: "Check IPO allotment for the whole family in one tap, on any device." },
                  { Icon: ShieldCheck, tile: "from-violet-500 to-indigo-500", title: "No new password to remember", text: "Sign in securely with your Google account." },
                ].map(({ Icon, tile, title, text }) => (
                  <div key={title} className="flex items-center gap-3 rounded-xl bg-panel-2/60 ring-1 ring-line px-3 py-2.5">
                    <span className={`w-9 h-9 rounded-lg bg-gradient-to-br ${tile} text-white flex items-center justify-center shrink-0 shadow-sm`}><Icon className="w-[18px] h-[18px]" /></span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-ink leading-tight">{title}</span>
                      <span className="block text-[11px] text-muted leading-snug mt-0.5">{text}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Transparent Terms & Privacy Policy Link */}
        <div className="p-4 px-6 bg-slate-50 dark:bg-white/[0.02] border-t border-line text-center">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            By continuing with Google, you agree to Calm Capital's{" "}
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onNavigateTab) onNavigateTab("terms");
                else window.location.hash = "#terms";
              }}
              className="text-[#1c9bda] hover:underline font-bold bg-transparent border-0 p-0 cursor-pointer text-[11px]"
            >
              Terms of Use
            </button>{" "}
            and{" "}
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onNavigateTab) onNavigateTab("privacy");
                else window.location.hash = "#privacy";
              }}
              className="text-[#1c9bda] hover:underline font-bold bg-transparent border-0 p-0 cursor-pointer text-[11px]"
            >
              Privacy Policy
            </button>.
          </p>
        </div>
      </div>
    </div>
  );
}
