import React, { useState } from "react";
import { Link2, Copy, Check, Download, RefreshCw, Loader2, AlertTriangle, MonitorSmartphone } from "lucide-react";
import ResponsiveModal from "../ui/ResponsiveModal.jsx";

/**
 * "Connect MT4 / MT5" modal for the Forex journal.
 * Free: the user runs our EA in their own MetaTrader; it posts closed trades
 * with their personal sync key. No passwords, no paid services.
 */
const SITE = "https://calmcapital.space";

function ago(ms) {
  if (!ms) return "never";
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 90) return "just now";
  const m = Math.round(s / 60);
  if (m < 90) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export default function MtSyncModal({ open, onClose, isLoggedIn, onSignIn, syncKey, keyBusy, keyError, onGetKey, onRotateKey, mtAccounts, onSyncNow, syncing, lastResult }) {
  const [copied, setCopied] = useState(false);
  const [platform, setPlatform] = useState("MT5");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(syncKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch { /* clipboard blocked: key is still selectable */ }
  };

  const accounts = Object.values(mtAccounts || {}).sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
  const file = platform === "MT4" ? "CalmCapitalSync.ex4" : "CalmCapitalSync.ex5";
  const source = platform === "MT4" ? "CalmCapitalSync.mq4" : "CalmCapitalSync.mq5";
  const folder = platform === "MT4" ? "MQL4\\Experts" : "MQL5\\Experts";

  const Step = ({ n, title, children }) => (
    <li className="flex gap-3">
      <span className="w-6 h-6 rounded-full bg-brand/10 text-brand text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5">{n}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink">{title}</p>
        <div className="text-xs text-muted mt-1 leading-relaxed space-y-1.5">{children}</div>
      </div>
    </li>
  );

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      labelledBy="cc-mtsync-title"
      maxWidth="sm:max-w-xl"
      icon={<Link2 className="w-5 h-5 text-brand" />}
      title="Connect MT4 / MT5"
      subtitle="Closed trades from your real, prop and funded accounts arrive in this journal on their own."
    >
      {!isLoggedIn ? (
        <div className="text-center py-6 space-y-3">
          <p className="text-sm text-muted">Sign in with Google so synced trades go to your journal.</p>
          <button type="button" onClick={onSignIn} className="h-10 px-4 rounded-xl bg-brand text-white text-sm font-semibold cursor-pointer">Sign in with Google</button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Connected accounts */}
          {accounts.length > 0 && (
            <div className="rounded-xl border border-line bg-panel-2/50 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-ink">Connected accounts</p>
                <button type="button" onClick={onSyncNow} disabled={syncing} className="h-8 px-3 rounded-lg text-xs font-medium border border-line bg-panel hover:bg-panel-2 text-ink flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
                  {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />} Sync now
                </button>
              </div>
              {accounts.map((a) => (
                <div key={a.login} className="flex items-center justify-between gap-3 text-xs">
                  <span className="min-w-0 truncate">
                    <span className="font-semibold text-ink">{a.platform} · {a.login}</span>
                    <span className="text-muted"> · {a.company || a.server}{a.mode === "demo" ? " · demo" : ""}</span>
                  </span>
                  <span className="text-subtle shrink-0">seen {ago(a.lastSeen)}</span>
                </div>
              ))}
              {lastResult && <p className="text-[11px] text-up">{lastResult}</p>}
            </div>
          )}

          {/* Platform switch */}
          <div className="inline-flex p-1 rounded-xl bg-panel-2 border border-line">
            {["MT5", "MT4"].map((p) => (
              <button key={p} type="button" onClick={() => setPlatform(p)}
                className={`px-4 py-1.5 text-xs font-semibold rounded-lg cursor-pointer border-0 ${platform === p ? "bg-panel text-ink shadow-card ring-1 ring-line" : "text-muted hover:text-ink"}`}>
                MetaTrader {p.slice(2)}
              </button>
            ))}
          </div>

          <ol className="space-y-4">
            <Step n={1} title="Copy your sync key">
              {syncKey ? (
                <div className="flex items-center gap-2">
                  <code className="flex-1 min-w-0 truncate px-3 py-2 rounded-lg bg-panel-2 border border-line font-mono text-[12px] text-ink select-all">{syncKey}</code>
                  <button type="button" onClick={copy} className="h-9 px-3 rounded-lg bg-ink text-panel text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0">
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}{copied ? "Copied" : "Copy"}
                  </button>
                </div>
              ) : (
                <button type="button" onClick={onGetKey} disabled={keyBusy} className="h-9 px-3 rounded-lg bg-brand text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
                  {keyBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Show my sync key
                </button>
              )}
              {keyError && <p className="text-down">{keyError}</p>}
              <p>Keep it private: anyone with this key can add trades to your journal.{syncKey && (
                <> <button type="button" onClick={onRotateKey} disabled={keyBusy} className="text-brand hover:underline cursor-pointer">Replace key</button> (the old one stops working).</>
              )}</p>
            </Step>

            <Step n={2} title={`Download the Calm Capital Sync EA for ${platform}`}>
              <a href={`/ea/${file}`} download className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-line bg-panel hover:bg-panel-2 text-ink text-xs font-semibold no-underline">
                <Download className="w-3.5 h-3.5" /> {file}
              </a>
              <p>In MetaTrader: <b>File → Open Data Folder</b>, put the file in <code>{folder}</code>, then right-click <b>Expert Advisors</b> in the Navigator and choose <b>Refresh</b>.</p>
              <p className="text-subtle">Prefer to check the code first? <a href={`/ea/${source}`} download className="text-brand hover:underline">Download the source ({source})</a> and compile it in MetaEditor.</p>
            </Step>

            <Step n={3} title="Allow it to reach Calm Capital">
              <p><b>Tools → Options → Expert Advisors</b>: tick <b>Allow WebRequest for listed URL</b> and add <code className="select-all">{SITE}</code></p>
            </Step>

            <Step n={4} title="Attach it to any chart">
              <p>Drag <b>CalmCapitalSync</b> from the Navigator onto one chart, paste your sync key, and turn on <b>Algo Trading</b>{platform === "MT4" ? " (AutoTrading)" : ""}. It only reads your history; it never places or closes trades.</p>
              <p>It sends your last 30 days, then every trade as it closes. One EA per account; prop and funded accounts work the same way.</p>
            </Step>
          </ol>

          <div className="rounded-xl bg-warn/[0.07] border border-warn/25 p-3 flex gap-2 text-[11px] text-muted leading-relaxed">
            <MonitorSmartphone className="w-4 h-4 text-warn shrink-0 mt-0.5" />
            <span>Trades sync while MetaTrader is running with the EA attached (PC or VPS). Anything closed while it was off is sent the next time it starts. Phone apps can't run EAs.</span>
          </div>
          <p className="text-[11px] text-subtle flex gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0" />Synced P&amp;L is your broker's net result (profit + commission + swap). You can still add your setup, notes and mindset to each trade.</p>
        </div>
      )}
    </ResponsiveModal>
  );
}
