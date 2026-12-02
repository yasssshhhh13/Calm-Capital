import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  TrendingUp, TrendingDown, PlusCircle, Trash2, Edit2, Download,
  Upload, Search, Filter, CheckCircle2, XCircle, Clock, AlertTriangle,
  ArrowUpRight, ArrowDownRight, DollarSign, BarChart2, PieChart,
  ShieldCheck, Award, Calendar as CalendarIcon, FileText, ChevronRight,
  Check, X, Zap, Target, Flame, Brain, Shield, Lock, ChevronLeft, Cloud, RefreshCw
} from "lucide-react";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip,
  CartesianGrid, AreaChart, Area
} from "recharts";
import PropFirmRiskCalculator from "./PropFirmRiskCalculator";
import { mergeJournals, sameJournal } from "./journalSync.js";
import ResponsiveModal from "../ui/ResponsiveModal.jsx";
import { useAuth } from "../../auth.jsx";
import {
  saveUserForexJournal,
  loadUserForexJournal,
  subscribeUserForexJournal
} from "../../firebase.js";
import { fetchLiveForexRates } from "../../services/forexLiveRates.js";

const LOCAL_STORAGE_KEY = "calm_capital_forex_journal_v7_clean";

// Instrument specs for institutional pip step & pip value per 1.0 standard lot
export const JOURNAL_INSTRUMENT_METRICS = {
  // Majors
  "EUR/USD": { pipStep: 0.0001, pipValuePerLot: 10, contractSize: 100000 },
  "GBP/USD": { pipStep: 0.0001, pipValuePerLot: 10, contractSize: 100000 },
  "USD/JPY": { pipStep: 0.01, pipValuePerLot: 6.5, contractSize: 100000 },
  "USD/CHF": { pipStep: 0.0001, pipValuePerLot: 11.3, contractSize: 100000 },
  "USD/CAD": { pipStep: 0.0001, pipValuePerLot: 7.2, contractSize: 100000 },
  "AUD/USD": { pipStep: 0.0001, pipValuePerLot: 10, contractSize: 100000 },
  "NZD/USD": { pipStep: 0.0001, pipValuePerLot: 10, contractSize: 100000 },
  // Crosses
  "EUR/GBP": { pipStep: 0.0001, pipValuePerLot: 12.7, contractSize: 100000 },
  "EUR/JPY": { pipStep: 0.01, pipValuePerLot: 6.5, contractSize: 100000 },
  "GBP/JPY": { pipStep: 0.01, pipValuePerLot: 6.5, contractSize: 100000 },
  // Metals & Energy (Standard 100 oz gold contract: 1 pip = $0.10 move = $10 per lot)
  "XAU/USD": { pipStep: 0.1, pipValuePerLot: 10, contractSize: 100 },
  "XAG/USD": { pipStep: 0.01, pipValuePerLot: 50, contractSize: 5000 },
  "WTI/USD": { pipStep: 0.01, pipValuePerLot: 10, contractSize: 1000 },
  "BRENT/USD": { pipStep: 0.01, pipValuePerLot: 10, contractSize: 1000 },
  // Indices
  "US30": { pipStep: 1.0, pipValuePerLot: 1.0, contractSize: 1 },
  "NAS100": { pipStep: 0.1, pipValuePerLot: 1.0, contractSize: 1 },
  "SPX500": { pipStep: 0.1, pipValuePerLot: 10, contractSize: 10 },
  "GER40": { pipStep: 1.0, pipValuePerLot: 1.08, contractSize: 1 },
  // Crypto
  "BTC/USD": { pipStep: 1.0, pipValuePerLot: 1.0, contractSize: 1 },
  "ETH/USD": { pipStep: 0.1, pipValuePerLot: 1.0, contractSize: 1 },
  "SOL/USD": { pipStep: 0.01, pipValuePerLot: 1.0, contractSize: 1 },
  // Emerging
  "USD/INR": { pipStep: 0.01, pipValuePerLot: 1.18, contractSize: 100000 },
  "USD/AED": { pipStep: 0.0001, pipValuePerLot: 2.72, contractSize: 100000 }
};

/**
 * Universal institutional trade metrics calculator
 * Computes exact net pips, realized dollar P&L, and risk-reward ratio from execution parameters
 */
export function calculateJournalTradeMetrics({
  pair = "EUR/USD",
  type = "LONG",
  entryPrice,
  stopLoss,
  takeProfit,
  exitPrice = null,
  status = "WIN",
  lotSize = 1.0
}) {
  const entry = parseFloat(entryPrice);
  const sl = parseFloat(stopLoss);
  const tp = parseFloat(takeProfit);
  const exit = parseFloat(exitPrice);
  const lots = Math.max(0.001, parseFloat(lotSize) || 1.0);
  const isLong = (type || "LONG").toUpperCase() === "LONG" || (type || "LONG").toUpperCase() === "BUY";

  const normPair = (pair || "EUR/USD").toUpperCase().trim();
  const spec = JOURNAL_INSTRUMENT_METRICS[normPair] || (
    normPair.includes("JPY")
      ? { pipStep: 0.01, pipValuePerLot: 6.5 }
      : normPair.includes("XAU") || normPair.includes("GOLD")
      ? { pipStep: 0.1, pipValuePerLot: 10 }
      : normPair.includes("BTC")
      ? { pipStep: 1.0, pipValuePerLot: 1.0 }
      : normPair.includes("ETH")
      ? { pipStep: 0.1, pipValuePerLot: 1.0 }
      : normPair.includes("30") || normPair.includes("40")
      ? { pipStep: 1.0, pipValuePerLot: 1.0 }
      : { pipStep: 0.0001, pipValuePerLot: 10 }
  );

  if (isNaN(entry) || entry <= 0) {
    return { pips: 0, pnl: 0, riskReward: null, effectiveExit: 0 };
  }

  // Determine effective exit price based on outcome or manual exit
  let effectiveExit = null;
  if (!isNaN(exit) && exit > 0) {
    effectiveExit = exit;
  } else if (status === "WIN") {
    effectiveExit = !isNaN(tp) && tp > 0 ? tp : (isLong ? entry + spec.pipStep * 50 : entry - spec.pipStep * 50);
  } else if (status === "LOSS") {
    effectiveExit = !isNaN(sl) && sl > 0 ? sl : (isLong ? entry - spec.pipStep * 25 : entry + spec.pipStep * 25);
  } else if (status === "BREAKEVEN") {
    effectiveExit = entry;
  } else {
    // OPEN trade
    effectiveExit = entry;
  }

  // Price difference from entry
  const priceDiff = isLong ? (effectiveExit - entry) : (entry - effectiveExit);
  const rawPips = priceDiff / spec.pipStep;
  const pips = Math.round(rawPips * 10) / 10;
  const rawPnl = pips * spec.pipValuePerLot * lots;
  const pnl = Math.round(rawPnl * 100) / 100;

  // Planned Risk:Reward ratio
  let riskReward = null;
  if (!isNaN(sl) && !isNaN(tp) && sl > 0 && tp > 0) {
    const riskDistance = Math.abs(entry - sl);
    const rewardDistance = Math.abs(tp - entry);
    if (riskDistance > 0) {
      riskReward = (rewardDistance / riskDistance).toFixed(2);
    }
  }

  return {
    pips,
    pnl,
    riskReward,
    effectiveExit
  };
}

// Clean default user customizable trading account
const DEFAULT_USER_ACCOUNTS = [
  { id: "REAL_MAIN", name: "Personal Real Account", startingBalance: 2500, type: "Real / Live" }
];

// One-time removal of PRE-v7 sample/dummy journal data.
//
// This used to run on every page load and matched every journal key except
// "v7_clean" — which deleted each user's real saved trades
// (calm_capital_forex_trades_v7_<gmail>) and their cloud cache on every
// refresh. Now it runs once per browser and never touches current-format keys.
const LEGACY_PURGE_FLAG = "calm_capital_forex_legacy_purged_v8";
function isCurrentJournalKey(k) {
  return (
    k.includes("_v7_") ||                         // trades/accounts v7 (per user + local)
    k.startsWith("calm_capital_forex_meta_") ||   // sync metadata
    /^calm_capital_forex_journal_[a-z0-9_-]+_[a-z]{2,}$/.test(k) // per-user cloud cache (alice_gmail_com)
  );
}
function purgeLegacyDummyTrades() {
  try {
    if (localStorage.getItem(LEGACY_PURGE_FLAG)) return;
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || isCurrentJournalKey(k)) continue;
      if (
        k.includes("calm_capital_forex_journal") ||
        k.includes("calm_capital_forex_trades") ||
        k.includes("calm_capital_forex_accounts") ||
        k.includes("forex_trades") ||
        k.includes("forex_accounts")
      ) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
    localStorage.setItem(LEGACY_PURGE_FLAG, "1");
  } catch { /* ignore */ }
}

purgeLegacyDummyTrades();

// Ensure no dummy trades or auto numbers from old sample presets ever leak into the journal
// And automatically backfill pips and P&L for closed trades where entry and SL/TP are present
function sanitizeLoadedTrades(raw) {
  if (!Array.isArray(raw)) return [];
  const dummyIds = new Set(["trade-1", "trade-2", "trade-3", "trade-4", "trade-5", "trade-6", "trade-7", "trade-8"]);
  return raw
    .filter((t) => {
      if (!t || !t.id) return false;
      if (dummyIds.has(t.id)) return false;
      if (t.isDummy || t.isDemo) return false;
      if (t.notes === "Clean 15M FVG displacement" || t.notes === "Asian high sweep rejection") return false;
      return true;
    })
    .map((t) => {
      const pnlNum = parseFloat(t.pnl);
      const pipsNum = parseFloat(t.pips);
      const entryNum = parseFloat(t.entryPrice);
      // If pnl or pips are missing or 0 but entry and SL/TP exist, auto-calculate
      if ((isNaN(pnlNum) || pnlNum === 0 || isNaN(pipsNum) || pipsNum === 0) && entryNum > 0 && (t.takeProfit || t.stopLoss)) {
        const auto = calculateJournalTradeMetrics({
          pair: t.pair,
          type: t.type,
          entryPrice: t.entryPrice,
          stopLoss: t.stopLoss,
          takeProfit: t.takeProfit,
          exitPrice: t.exitPrice,
          status: t.status,
          lotSize: t.lotSize
        });
        return {
          ...t,
          pnl: isNaN(pnlNum) || pnlNum === 0 ? auto.pnl : pnlNum,
          pips: isNaN(pipsNum) || pipsNum === 0 ? auto.pips : pipsNum,
          rrRatio: t.rrRatio || auto.riskReward || 2.0
        };
      }
      return t;
    });
}

// Ensure no dummy tiers from old prop presets leak into the user's real account list
function sanitizeLoadedAccounts(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return DEFAULT_USER_ACCOUNTS;
  const isDummy = (a) => {
    if (!a) return true;
    const name = (a.name || "").toLowerCase();
    const id = (a.id || "").toLowerCase();
    return id.includes("funded") || name.includes("funded") || name.includes("tier ") || name.includes("executive tier") || name.includes("master tier");
  };
  const filtered = raw.filter((a) => !isDummy(a));
  return filtered.length > 0 ? filtered : DEFAULT_USER_ACCOUNTS;
}

const MAJOR_PAIRS = [
  // G10 USD Majors
  "EUR/USD", "GBP/USD", "USD/JPY", "USD/CHF", "USD/CAD", "AUD/USD", "NZD/USD",
  // Commodities & Metals
  "XAU/USD", "XAG/USD", "WTI/USD", "BRENT/USD",
  // Emerging & Cross USD Pairs
  "USD/INR", "USD/AED", "USD/SGD", "USD/HKD", "USD/CNH", "USD/MXN", "USD/ZAR", "USD/TRY", "USD/SEK", "USD/NOK", "USD/BRL",
  // Crypto USD Majors
  "BTC/USD", "ETH/USD", "SOL/USD",
  // Cross Majors
  "EUR/JPY", "GBP/JPY", "EUR/GBP"
];

const STRATEGIES = [
  "Fair Value Gap (FVG)", "Order Block / POI", "Liquidity Sweep",
  "Break & Retest", "Silver Bullet Setup", "Breaker Block Retest",
  "Trend Continuation", "Range Expansion", "London Open Breakout"
];

const SESSIONS = ["London", "New York", "Asian", "London/NY Overlap"];

const PSYCHOLOGY_TAGS = [
  "Disciplined ✅", "Followed Rules 📜", "Calm Execution 🧘",
  "Early Exit 🏃", "FOMO Entry 😬", "Revenge Trade ⚠️", "Overleveraged 💣"
];

const DEFAULT_PRE_TRADE_RULES = [
  "Higher-Timeframe market structure & trend bias confirmed (4H / 1H)",
  "Clear Liquidity Sweep or Fair Value Gap displacement identified",
  "Strict minimum 1:2.0 Planned Risk:Reward ratio before entry",
  "Zero high-impact macroeconomic releases scheduled within next 20 minutes",
  "Emotionally grounded — zero revenge bias, adhering strictly to max lot size"
];
const PRE_TRADE_CHECKLIST_RULES = DEFAULT_PRE_TRADE_RULES;

export default function ForexJournalTab({ dark }) {
  const { user, isLoggedIn, openAuthModal, signInWithGoogle } = useAuth();
  const userGmailKey = user ? (user.email || user.uid) : null;
  const storageKey = userGmailKey ? `calm_capital_forex_trades_v7_${userGmailKey}` : LOCAL_STORAGE_KEY;
  const accountStorageKey = userGmailKey ? `calm_capital_forex_accounts_v7_${userGmailKey}` : "calm_capital_forex_accounts_v7_clean";

  // Trades state: Starts completely EMPTY (0 auto numbers, 0 fake trades)
  const [trades, setTrades] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) return sanitizeLoadedTrades(JSON.parse(saved));
    } catch { /* ignore */ }
    return [];
  });

  // Accounts state: Sanitized real user accounts (no hardcoded prop tiers)
  const [accounts, setAccounts] = useState(() => {
    try {
      const saved = localStorage.getItem(accountStorageKey);
      if (saved) return sanitizeLoadedAccounts(JSON.parse(saved));
    } catch { /* ignore */ }
    return DEFAULT_USER_ACCOUNTS;
  });

  // Pre-Trade Checklist State (User Customizable with LocalStorage persistence)
  const [checklistRules, setChecklistRules] = useState(() => {
    try {
      const saved = localStorage.getItem("calmcapital_forex_checklist_rules");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch { /* ignore */ }
    return DEFAULT_PRE_TRADE_RULES;
  });
  const [isEditingRules, setIsEditingRules] = useState(false);
  const [checklistChecks, setChecklistChecks] = useState(() => new Array(DEFAULT_PRE_TRADE_RULES.length).fill(true));
  const [showChecklistModal, setShowChecklistModal] = useState(false);
  const closeChecklistModal = useCallback(() => {
    setIsEditingRules(false);
    setShowChecklistModal(false);
  }, []);

  // Cloud sync status across devices ("synced" | "saving" | "offline")
  const [cloudSyncStatus, setCloudSyncStatus] = useState("synced");
  const isInitialCloudLoadDone = useRef(false);

  // ── Loss-free sync (see journalSync.js) ─────────────────────────────────
  // metaRef: when this copy last changed + deletion tombstones, per user.
  const metaKey = userGmailKey ? `calm_capital_forex_meta_v1_${userGmailKey}` : "calm_capital_forex_meta_v1_local";
  const readMeta = (key) => {
    try {
      const m = JSON.parse(localStorage.getItem(key) || "null");
      if (m && typeof m === "object") return { updatedAt: m.updatedAt || 0, deletedTradeIds: m.deletedTradeIds || [], deletedAccountIds: m.deletedAccountIds || [] };
    } catch { /* ignore */ }
    return { updatedAt: 0, deletedTradeIds: [], deletedAccountIds: [] };
  };
  const metaRef = useRef(readMeta(metaKey));
  const saveMeta = () => {
    try { localStorage.setItem(metaKey, JSON.stringify(metaRef.current)); } catch { /* ignore */ }
  };
  // Mark a local edit (only user actions call this, never remote merges).
  const touchJournal = (extra = {}) => {
    const m = metaRef.current;
    metaRef.current = {
      ...m,
      updatedAt: Date.now(),
      deletedTradeIds: [...m.deletedTradeIds, ...(extra.deletedTradeIds || [])].slice(-1000),
      deletedAccountIds: [...m.deletedAccountIds, ...(extra.deletedAccountIds || [])].slice(-1000),
    };
    saveMeta();
  };

  // Always-current copies for async callbacks (load / poll / push).
  const tradesRef = useRef(trades);
  const accountsRef = useRef(accounts);
  const rulesRef = useRef(checklistRules);
  tradesRef.current = trades;
  accountsRef.current = accounts;
  rulesRef.current = checklistRules;

  // Which user's storage the in-memory state belongs to. If the signed-in
  // account changes, load that account's journal instead of writing the
  // current one into it.
  // stateKey lives in React state so it changes in the SAME render as the
  // trades/accounts it describes — persistence can never pair one account's
  // storage key with another account's (or an empty) list.
  const [stateKey, setStateKey] = useState(storageKey);
  const loadedKeyRef = useRef(storageKey);
  loadedKeyRef.current = stateKey;
  useEffect(() => {
    if (stateKey === storageKey) return;
    isInitialCloudLoadDone.current = false;
    let nextTrades = [];
    let nextAccounts = DEFAULT_USER_ACCOUNTS;
    try {
      const t = localStorage.getItem(storageKey);
      if (t) nextTrades = sanitizeLoadedTrades(JSON.parse(t));
      const a = localStorage.getItem(accountStorageKey);
      if (a) nextAccounts = sanitizeLoadedAccounts(JSON.parse(a));
    } catch { /* ignore */ }
    metaRef.current = readMeta(metaKey);
    setTrades(nextTrades);
    setAccounts(nextAccounts);
    setStateKey(storageKey); // batched with the two updates above
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey, accountStorageKey, metaKey, stateKey]);

  const currentJournal = () => ({
    trades: tradesRef.current,
    accounts: accountsRef.current,
    checklistRules: rulesRef.current,
    ...metaRef.current,
  });

  // Merge a remote copy into what's on screen; never drops local work.
  const applyRemote = (remote) => {
    if (!remote) return false;
    const local = currentJournal();
    const merged = mergeJournals(local, {
      ...remote,
      trades: Array.isArray(remote.trades) ? sanitizeLoadedTrades(remote.trades) : [],
      accounts: Array.isArray(remote.accounts) ? sanitizeLoadedAccounts(remote.accounts) : [],
    });
    metaRef.current = {
      updatedAt: merged.updatedAt,
      deletedTradeIds: merged.deletedTradeIds,
      deletedAccountIds: merged.deletedAccountIds,
    };
    saveMeta();
    if (sameJournal(merged, local)) return false;
    setTrades(merged.trades);
    if (merged.accounts?.length) setAccounts(merged.accounts);
    if (Array.isArray(merged.checklistRules) && merged.checklistRules.length) setChecklistRules(merged.checklistRules);
    return true;
  };

  const pushToCloud = () => {
    if (!userGmailKey) return Promise.resolve(false);
    setCloudSyncStatus("saving");
    return saveUserForexJournal(userGmailKey, {
      email: user?.email || userGmailKey,
      ...currentJournal(),
    }).then((ok) => {
      setCloudSyncStatus(ok ? "synced" : "offline");
      return ok;
    });
  };

  // 1. Initial cloud fetch (merge, never overwrite) + cross-device polling
  useEffect(() => {
    if (!userGmailKey) {
      isInitialCloudLoadDone.current = false;
      return;
    }
    // Wait until this account's own journal is on screen before merging.
    if (stateKey !== storageKey) return;

    let isMounted = true;
    let unsubscribe = null;

    loadUserForexJournal(userGmailKey).then((cloudData) => {
      if (!isMounted) return;
      applyRemote(cloudData);
      isInitialCloudLoadDone.current = true;
      // Push the merged result so the cloud also has anything that was
      // only local (e.g. a trade logged just before a refresh).
      pushToCloud();
    });

    subscribeUserForexJournal(userGmailKey, (liveData) => {
      if (!isMounted || !liveData || !isInitialCloudLoadDone.current) return;
      applyRemote(liveData);
    }).then((unsub) => {
      unsubscribe = unsub;
    });

    return () => {
      isMounted = false;
      if (typeof unsubscribe === "function") unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userGmailKey, storageKey, accountStorageKey, stateKey]);

  // 2. Persist locally right away; push to the cloud shortly after (debounced).
  useEffect(() => {
    if (stateKey !== storageKey) return; // state belongs to another account
    try {
      localStorage.setItem(storageKey, JSON.stringify(trades));
      localStorage.setItem(accountStorageKey, JSON.stringify(accounts));
    } catch { /* ignore */ }
    saveMeta();

    // Until the first cloud load has been merged, don't push (it could carry
    // stale data); the load handler pushes the merged result itself.
    if (!userGmailKey || !isInitialCloudLoadDone.current) return;

    setCloudSyncStatus("saving");
    const timer = setTimeout(pushToCloud, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trades, accounts, checklistRules, userGmailKey, storageKey, stateKey]);

  // Last-chance local save if the tab is closed/refreshed mid-debounce.
  useEffect(() => {
    const flush = () => {
      if (loadedKeyRef.current !== storageKey) return;
      try {
        localStorage.setItem(storageKey, JSON.stringify(tradesRef.current));
        localStorage.setItem(accountStorageKey, JSON.stringify(accountsRef.current));
      } catch { /* ignore */ }
      saveMeta();
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey, accountStorageKey, metaKey]);

  // Account Setup & Capital Management Modal State
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState(null);
  const [accFormName, setAccFormName] = useState("");
  const [accFormBalance, setAccFormBalance] = useState("2500");
  const [accFormType, setAccFormType] = useState("Real / Live");
  const closeAccountModal = useCallback(() => setAccountModalOpen(false), []);

  const handleSaveAccount = (e) => {
    e.preventDefault();
    const bal = Math.max(1, parseFloat(accFormBalance) || 1000);
    const cleanName = accFormName.trim() || "My Trading Account";

    if (editingAccount) {
      setAccounts(prev => prev.map(a => a.id === editingAccount.id ? { ...a, name: cleanName, startingBalance: bal, type: accFormType, updatedAt: Date.now() } : a));
    } else {
      const newAcc = {
        id: "acc_" + Date.now(),
        name: cleanName,
        startingBalance: bal,
        type: accFormType,
        updatedAt: Date.now()
      };
      setAccounts(prev => [newAcc, ...prev]);
      setSelectedAccount(newAcc.id);
    }
    touchJournal();
    setAccountModalOpen(false);
  };

  const handleDeleteAccount = (accId) => {
    if (accounts.length <= 1) return;
    touchJournal({ deletedAccountIds: [accId] });
    setAccounts(prev => prev.filter(a => a.id !== accId));
    if (selectedAccount === accId) setSelectedAccount("ALL");
  };

  const [selectedAccount, setSelectedAccount] = useState("ALL");
  const [activeViewMode, setActiveViewMode] = useState("TABLE"); // "TABLE" | "CALENDAR"
  const [showCalculator, setShowCalculator] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const closeTradeModal = useCallback(() => setModalOpen(false), []);
  const [editingTradeId, setEditingTradeId] = useState(null);
  const [filterPair, setFilterPair] = useState("ALL");
  const [filterStatus, setFilterStatus] = useState("ALL");
  const [filterSession, setFilterSession] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Sync checklist checks whenever rules length changes
  useEffect(() => {
    setChecklistChecks(prev => {
      const next = new Array(checklistRules.length).fill(true);
      for (let i = 0; i < checklistRules.length; i++) {
        if (prev[i] !== undefined) next[i] = prev[i];
      }
      return next;
    });
  }, [checklistRules.length]);

  const saveCustomRules = (newRules) => {
    touchJournal();
    setChecklistRules(newRules);
    try {
      localStorage.setItem("calmcapital_forex_checklist_rules", JSON.stringify(newRules));
    } catch { /* ignore */ }
  };

  const handleUpdateRule = (index, newText) => {
    const updated = [...checklistRules];
    updated[index] = newText;
    saveCustomRules(updated);
  };

  const handleAddRule = () => {
    const updated = [...checklistRules, "New custom execution rule"];
    saveCustomRules(updated);
  };

  const handleDeleteRule = (index) => {
    if (checklistRules.length <= 1) return;
    const updated = checklistRules.filter((_, i) => i !== index);
    saveCustomRules(updated);
  };

  const handleResetDefaultRules = () => {
    saveCustomRules(DEFAULT_PRE_TRADE_RULES);
  };

  // Form State
  const defaultForm = {
    account: "REAL_MAIN",
    pair: "EUR/USD",
    type: "LONG",
    date: new Date().toISOString().slice(0, 16),
    session: "London",
    strategy: "Fair Value Gap (FVG)",
    entryPrice: "",
    stopLoss: "",
    takeProfit: "",
    exitPrice: "",
    lotSize: "1.0",
    riskAmount: "",
    rewardAmount: "",
    status: "WIN",
    pnl: "",
    pips: "",
    psychology: "Disciplined ✅",
    notes: "",
    chartUrl: ""
  };
  const [form, setForm] = useState(defaultForm);
  const [journalLiveRates, setJournalLiveRates] = useState({});

  useEffect(() => {
    let isMounted = true;
    fetchLiveForexRates()
      .then((rates) => {
        if (isMounted && rates) setJournalLiveRates(rates);
      })
      .catch(() => { });
    return () => {
      isMounted = false;
    };
  }, []);


  // Account-Filtered Trades
  const accountTrades = useMemo(() => {
    if (selectedAccount === "ALL") return trades;
    return trades.filter((t) => t.account === selectedAccount || !t.account);
  }, [trades, selectedAccount]);

  // Dynamic Risk-Reward Ratio Calculation
  const computedRR = useMemo(() => {
    const entry = parseFloat(form.entryPrice);
    const sl = parseFloat(form.stopLoss);
    const tp = parseFloat(form.takeProfit);

    if (!isNaN(entry) && !isNaN(sl) && !isNaN(tp)) {
      const risk = Math.abs(entry - sl);
      const reward = Math.abs(tp - entry);
      if (risk > 0) {
        return (reward / risk).toFixed(2);
      }
    }
    return null;
  }, [form.entryPrice, form.stopLoss, form.takeProfit]);

  // Live Auto-Calculation for Modal Form: Pips, Dollar P&L, RR Ratio
  const liveFormMetrics = useMemo(() => {
    return calculateJournalTradeMetrics({
      pair: form.pair,
      type: form.type,
      entryPrice: form.entryPrice,
      stopLoss: form.stopLoss,
      takeProfit: form.takeProfit,
      exitPrice: form.exitPrice,
      status: form.status,
      lotSize: form.lotSize
    });
  }, [form.pair, form.type, form.entryPrice, form.stopLoss, form.takeProfit, form.exitPrice, form.status, form.lotSize]);

  // Flag to know whether user explicitly manually altered pnl/pips
  const [manualPnlOverride, setManualPnlOverride] = useState(false);

  // Automatically sync calculated pips and pnl into form when user inputs price parameters
  useEffect(() => {
    if (!modalOpen) {
      setManualPnlOverride(false);
      return;
    }
    const hasPrices = parseFloat(form.entryPrice) > 0 && (parseFloat(form.takeProfit) > 0 || parseFloat(form.stopLoss) > 0);
    if (hasPrices && !manualPnlOverride) {
      setForm((prev) => ({
        ...prev,
        pips: String(liveFormMetrics.pips),
        pnl: String(liveFormMetrics.pnl)
      }));
    }
  }, [liveFormMetrics.pips, liveFormMetrics.pnl, modalOpen, manualPnlOverride, form.entryPrice, form.takeProfit, form.stopLoss]);

  // Executive Journal Statistics (for active account)
  const stats = useMemo(() => {
    const closed = accountTrades.filter((t) => t.status !== "OPEN");
    const wins = accountTrades.filter((t) => t.status === "WIN");
    const losses = accountTrades.filter((t) => t.status === "LOSS");
    const breakevens = accountTrades.filter((t) => t.status === "BREAKEVEN");

    const totalPnl = accountTrades.reduce((acc, t) => acc + (parseFloat(t.pnl) || 0), 0);
    const totalPips = accountTrades.reduce((acc, t) => acc + (parseFloat(t.pips) || 0), 0);

    const winRate = closed.length > 0 ? ((wins.length / closed.length) * 100).toFixed(1) : 0;

    const grossProfit = wins.reduce((acc, t) => acc + (parseFloat(t.pnl) || 0), 0);
    const grossLoss = Math.abs(losses.reduce((acc, t) => acc + (parseFloat(t.pnl) || 0), 0));
    const profitFactor = grossLoss > 0 ? (grossProfit / grossLoss).toFixed(2) : grossProfit > 0 ? "MAX" : "0.00";

    const avgRR =
      closed.length > 0
        ? (closed.reduce((acc, t) => acc + (parseFloat(t.rrRatio) || 1), 0) / closed.length).toFixed(2)
        : "0.00";

    const avgWin = wins.length > 0 ? (grossProfit / wins.length).toFixed(0) : 0;
    const avgLoss = losses.length > 0 ? (grossLoss / losses.length).toFixed(0) : 0;

    // Check if recent trades have consecutive losses (Circuit Breaker)
    const recentTrades = [...accountTrades].slice(0, 3);
    const isTiltRisk = recentTrades.length >= 2 && recentTrades.every((t) => t.status === "LOSS");

    return {
      total: accountTrades.length,
      closedCount: closed.length,
      winCount: wins.length,
      lossCount: losses.length,
      beCount: breakevens.length,
      totalPnl,
      totalPips,
      winRate,
      profitFactor,
      avgRR,
      avgWin,
      avgLoss,
      isTiltRisk
    };
  }, [accountTrades]);

  const activeAccountObj = useMemo(() => {
    if (selectedAccount === "ALL") {
      const totalInitial = accounts.reduce((sum, a) => sum + (parseFloat(a.startingBalance) || 0), 0);
      return { id: "ALL", name: "All Accounts Portfolio", startingBalance: totalInitial, type: "Portfolio" };
    }
    return accounts.find((a) => a.id === selectedAccount) || accounts[0] || { id: "REAL_MAIN", name: "Real Live Account", startingBalance: 2500, type: "Real / Live" };
  }, [accounts, selectedAccount]);

  const liveEquity = (activeAccountObj?.startingBalance || 0) + stats.totalPnl;
  const growthRoiPct = (activeAccountObj?.startingBalance || 0) > 0
    ? ((stats.totalPnl / activeAccountObj.startingBalance) * 100).toFixed(1)
    : "0.0";

  // Equity Curve Data (Anchored to Real Deposited Capital)
  const equityCurveData = useMemo(() => {
    const baseBalance = activeAccountObj?.startingBalance || 0;
    let runningEquity = baseBalance;
    const sorted = [...accountTrades].sort((a, b) => new Date(a.date) - new Date(b.date));
    return [
      { trade: "Deposit", pnl: baseBalance, date: "" },
      ...sorted.map((t, idx) => {
        runningEquity += parseFloat(t.pnl) || 0;
        return {
          trade: `#${idx + 1} ${t.pair}`,
          pnl: runningEquity,
          date: t.date?.split("T")[0] || ""
        };
      })
    ];
  }, [accountTrades, activeAccountObj]);

  // Monthly Calendar Heatmap Grid Generation (November 2026)
  const calendarData = useMemo(() => {
    const days = [];
    for (let day = 1; day <= 30; day++) {
      const dateStr = `2026-11-${String(day).padStart(2, "0")}`;
      const dayTrades = accountTrades.filter((t) => t.date && t.date.startsWith(dateStr));
      const dayPnl = dayTrades.reduce((acc, t) => acc + (parseFloat(t.pnl) || 0), 0);
      days.push({
        day,
        dateStr,
        trades: dayTrades,
        count: dayTrades.length,
        pnl: dayPnl,
        status: dayTrades.length === 0 ? "NONE" : dayPnl > 0 ? "PROFIT" : dayPnl < 0 ? "LOSS" : "BREAKEVEN"
      });
    }
    return days;
  }, [accountTrades]);

  // Session Breakdown
  const sessionStats = useMemo(() => {
    return SESSIONS.map((sess) => {
      const sessTrades = accountTrades.filter((t) => t.session === sess);
      const wins = sessTrades.filter((t) => t.status === "WIN").length;
      const winRate = sessTrades.length > 0 ? Math.round((wins / sessTrades.length) * 100) : 0;
      const pnl = sessTrades.reduce((acc, t) => acc + (parseFloat(t.pnl) || 0), 0);
      return { session: sess, count: sessTrades.length, winRate, pnl };
    });
  }, [accountTrades]);

  // Filtered Trades for Table
  const filteredTrades = useMemo(() => {
    return accountTrades.filter((t) => {
      if (filterPair !== "ALL" && t.pair !== filterPair) return false;
      if (filterStatus !== "ALL" && t.status !== filterStatus) return false;
      if (filterSession !== "ALL" && t.session !== filterSession) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const mPair = t.pair?.toLowerCase().includes(q);
        const mStrat = t.strategy?.toLowerCase().includes(q);
        const mNotes = t.notes?.toLowerCase().includes(q);
        if (!mPair && !mStrat && !mNotes) return false;
      }
      return true;
    });
  }, [accountTrades, filterPair, filterStatus, filterSession, searchQuery]);

  // Handlers
  const handleOpenAddModal = () => {
    if (!isLoggedIn) {
      openAuthModal("signin");
      return;
    }
    setEditingTradeId(null);
    setManualPnlOverride(false);
    setForm({
      ...defaultForm,
      account: selectedAccount !== "ALL" ? selectedAccount : (accounts[0]?.id || "REAL_MAIN")
    });
    setModalOpen(true);
  };

  const handleOpenEditModal = (t) => {
    setEditingTradeId(t.id);
    const targetAcc = t.account || (selectedAccount !== "ALL" ? selectedAccount : (accounts[0]?.id || "REAL_MAIN"));
    
    // Auto calculate if pnl or pips are empty or 0
    const auto = calculateJournalTradeMetrics({
      pair: t.pair,
      type: t.type,
      entryPrice: t.entryPrice,
      stopLoss: t.stopLoss,
      takeProfit: t.takeProfit,
      exitPrice: t.exitPrice,
      status: t.status,
      lotSize: t.lotSize
    });

    const hasStoredPnl = t.pnl !== undefined && t.pnl !== "" && !isNaN(parseFloat(t.pnl)) && parseFloat(t.pnl) !== 0;
    const hasStoredPips = t.pips !== undefined && t.pips !== "" && !isNaN(parseFloat(t.pips)) && parseFloat(t.pips) !== 0;

    const initialPnl = hasStoredPnl ? t.pnl : (auto.pnl !== 0 ? String(auto.pnl) : (t.pnl || ""));
    const initialPips = hasStoredPips ? t.pips : (auto.pips !== 0 ? String(auto.pips) : (t.pips || ""));

    setForm({
      account: targetAcc,
      pair: t.pair || "EUR/USD",
      type: t.type || "LONG",
      date: t.date || new Date().toISOString().slice(0, 16),
      session: t.session || "London",
      strategy: t.strategy || "Fair Value Gap (FVG)",
      entryPrice: t.entryPrice || "",
      stopLoss: t.stopLoss || "",
      takeProfit: t.takeProfit || "",
      exitPrice: t.exitPrice || "",
      lotSize: t.lotSize || "1.0",
      riskAmount: t.riskAmount || "",
      rewardAmount: t.rewardAmount || "",
      status: t.status || "WIN",
      pnl: String(initialPnl),
      pips: String(initialPips),
      psychology: t.psychology || "Disciplined ✅",
      notes: t.notes || "",
      chartUrl: t.chartUrl || ""
    });
    setManualPnlOverride(hasStoredPnl && hasStoredPips);
    setModalOpen(true);
  };

  const handleSaveTrade = (e) => {
    e.preventDefault();
    const autoCalc = calculateJournalTradeMetrics({
      pair: form.pair,
      type: form.type,
      entryPrice: form.entryPrice,
      stopLoss: form.stopLoss,
      takeProfit: form.takeProfit,
      exitPrice: form.exitPrice,
      status: form.status,
      lotSize: form.lotSize
    });

    const parsedPnl = form.pnl !== "" && !isNaN(parseFloat(form.pnl))
      ? parseFloat(form.pnl)
      : autoCalc.pnl;
    const parsedPips = form.pips !== "" && !isNaN(parseFloat(form.pips))
      ? parseFloat(form.pips)
      : autoCalc.pips;
    const finalRR = computedRR || form.rrRatio || autoCalc.riskReward || 2.0;

    const targetAccount = form.account || (selectedAccount !== "ALL" ? selectedAccount : (accounts[0]?.id || "REAL_MAIN"));

    const newTrade = {
      id: editingTradeId || `trade-${Date.now()}`,
      account: targetAccount,
      pair: form.pair,
      type: form.type,
      date: form.date,
      session: form.session,
      strategy: form.strategy,
      entryPrice: parseFloat(form.entryPrice) || 0,
      stopLoss: parseFloat(form.stopLoss) || 0,
      takeProfit: parseFloat(form.takeProfit) || 0,
      exitPrice: parseFloat(form.exitPrice) || 0,
      lotSize: parseFloat(form.lotSize) || 1.0,
      riskAmount: parseFloat(form.riskAmount) || 0,
      rewardAmount: parseFloat(form.rewardAmount) || 0,
      rrRatio: parseFloat(finalRR),
      status: form.status,
      pnl: parsedPnl,
      pips: parsedPips,
      psychology: form.psychology,
      notes: form.notes,
      chartUrl: form.chartUrl,
      updatedAt: Date.now()
    };

    touchJournal();
    if (editingTradeId) {
      setTrades((prev) => prev.map((t) => (t.id === editingTradeId ? newTrade : t)));
    } else {
      setTrades((prev) => [newTrade, ...prev]);
    }
    setModalOpen(false);
  };

  // 1-Click Recalculate Trade P&L and Pips from Entry / SL / TP
  const handleRecalculateTrade = (tradeId) => {
    setTrades((prev) => prev.map((t) => {
      if (t.id !== tradeId) return t;
      const auto = calculateJournalTradeMetrics({
        pair: t.pair,
        type: t.type,
        entryPrice: t.entryPrice,
        stopLoss: t.stopLoss,
        takeProfit: t.takeProfit,
        exitPrice: t.exitPrice,
        status: t.status,
        lotSize: t.lotSize
      });
      return {
        ...t,
        pnl: auto.pnl,
        pips: auto.pips,
        rrRatio: auto.riskReward || t.rrRatio || 2.0,
        updatedAt: Date.now()
      };
    }));
    touchJournal();
  };

  const handleDeleteTrade = (id) => {
    if (confirm("Delete this journal entry?")) {
      touchJournal({ deletedTradeIds: [id] });
      setTrades((prev) => prev.filter((t) => t.id !== id));
    }
  };

  const handleExportCSV = () => {
    const headers = [
      "Account", "Date", "Pair", "Type", "Session", "Strategy", "Entry", "SL", "TP",
      "LotSize", "RR", "Status", "P&L ($)", "Pips", "Discipline", "Notes"
    ];
    const rows = accountTrades.map((t) => [
      t.account || "Default", t.date, t.pair, t.type, t.session, `"${t.strategy}"`,
      t.entryPrice, t.stopLoss, t.takeProfit, t.lotSize, t.rrRatio, t.status,
      t.pnl, t.pips, `"${t.psychology}"`, `"${(t.notes || "").replace(/"/g, '""')}"`
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `calm_capital_forex_journal_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">

      {/* Calm Capital Discipline Overview Banner */}
      <div className="p-4 sm:p-6 rounded-3xl bg-white dark:bg-[#0B1528] border border-slate-200/80 dark:border-white/10 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-teal-500/10 text-teal-700 dark:text-teal-400 border border-teal-500/20">
                Journal
              </span>
              {isLoggedIn ? (
                <span
                  className="max-w-full px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center gap-1.5 min-w-0"
                  title="Synced to your Google account across devices"
                >
                  <Cloud className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    {cloudSyncStatus === "saving" ? "Syncing…" : "Cloud sync"} · {user.name || user.email}
                  </span>
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                  Sign in to sync
                </span>
              )}
            </div>
            <h2 className="text-xl md:text-2xl font-black text-slate-900 dark:text-white tracking-tight leading-tight">
              Forex Discipline Journal
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-2xl leading-relaxed">
              Log setups, auto-calculate risk-to-reward and P&amp;L, and review your discipline trade by trade.
            </p>
          </div>

          {/* Action Button Controls */}
          <div className="grid grid-cols-3 gap-2 md:flex md:flex-wrap md:items-center md:justify-end md:shrink-0">
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="col-span-3 md:order-last h-11 md:h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-sm md:text-xs font-bold shadow-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <PlusCircle className="w-4 h-4 text-teal-400 dark:text-teal-600" />
              <span>Log Trade</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCalculator(!showCalculator)}
              aria-pressed={showCalculator}
              className="h-10 px-2 sm:px-3.5 rounded-xl bg-teal-500/10 hover:bg-teal-500/20 text-teal-700 dark:text-teal-400 border border-teal-500/30 text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Zap className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">{showCalculator ? "Hide" : "Lot Size"}</span>
              <span className="hidden sm:inline">{showCalculator ? "Hide Calculator" : "Position Sizing"}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowChecklistModal(true)}
              className="h-10 px-2 sm:px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-white/10 text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Brain className="w-3.5 h-3.5 shrink-0 text-purple-500" />
              <span>Checklist</span>
            </button>

            <button
              type="button"
              onClick={handleExportCSV}
              className="h-10 px-2 sm:px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 text-xs font-bold border border-slate-200/80 dark:border-white/10 transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Export</span>
            </button>

            {trades.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("Clear all trades and reset your journal to 0?")) {
                    touchJournal({ deletedTradeIds: trades.map((t) => t.id) });
                    setTrades([]);
                  }
                }}
                className="col-span-3 md:col-auto h-9 md:h-10 px-3 rounded-xl text-rose-500 hover:bg-rose-500/10 md:border md:border-rose-500/20 text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer"
                title="Reset all trades to zero"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Reset Trades</span>
              </button>
            )}
          </div>
        </div>

        {/* AI Psychology Active Circuit Breaker Notice */}
        {stats.isTiltRisk && (
          <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs flex items-center gap-3 text-rose-600 dark:text-rose-400 animate-pulse">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <div className="flex-1">
              <strong>Capital Preservation Alert: Consecutive Loss Pattern Detected.</strong>
              <span className="block text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                Revenge trading circuit breaker engaged. Take a 2-hour timeout before entering new setups to protect funded capital buffer.
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Gated Journal Notice with 1-Click Google / Gmail Sign In */}
      {!isLoggedIn && (
        <div className="relative rounded-3xl p-6 md:p-8 overflow-hidden border border-teal-500/30 bg-gradient-to-br from-white via-slate-50 to-teal-50/20 dark:from-[#0B1528] dark:via-[#0E1A33] dark:to-[#071324] shadow-xl text-center space-y-6">
          <div className="max-w-xl mx-auto space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/20 text-xs font-black uppercase tracking-wider">
              <Lock className="w-3.5 h-3.5 text-teal-500" />
              <span>Private Encrypted Trading Desk</span>
            </div>
            <h3 className="text-xl md:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              Sign In to Access Your Trading Journal
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Discipline trading data is strictly private. Sign in smoothly via your Google / Gmail account to unlock your personal trade log, equity curve, multi-account allocations, and custom pre-trade rules.
            </p>
          </div>

          {/* 1-Click Google / Gmail Button */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 max-w-md mx-auto">
            <button
              type="button"
              onClick={async () => {
                try {
                  await signInWithGoogle();
                } catch {
                  openAuthModal("signin");
                }
              }}
              className="w-full sm:w-auto px-6 py-3.5 rounded-2xl bg-white hover:bg-slate-50 dark:bg-white dark:hover:bg-slate-100 text-slate-900 font-black text-xs shadow-lg hover:shadow-xl transition-all flex items-center justify-center gap-2.5 cursor-pointer border border-slate-200 dark:border-white/20"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>Continue with Google (Gmail)</span>
            </button>

            <button
              type="button"
              onClick={() => openAuthModal("signin")}
              className="w-full sm:w-auto px-5 py-3.5 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 font-bold text-xs border border-slate-200/80 dark:border-white/10 transition-all cursor-pointer"
            >
              Sign In with Password
            </button>
          </div>

          {/* Perks Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-3xl mx-auto pt-4 border-t border-slate-200/60 dark:border-white/5 text-left">
            <div className="p-3.5 rounded-xl bg-white/60 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/5">
              <span className="text-xs font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                Cross-Device Cloud Sync
              </span>
              <p className="text-[11px] text-slate-400 mt-1">Saved to your Gmail and synced across all your login devices.</p>
            </div>
            <div className="p-3.5 rounded-xl bg-white/60 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/5">
              <span className="text-xs font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
                <Brain className="w-4 h-4 text-purple-500" />
                Custom Discipline Rules
              </span>
              <p className="text-[11px] text-slate-400 mt-1">Edit &amp; enforce your personal execution rules before logging.</p>
            </div>
            <div className="p-3.5 rounded-xl bg-white/60 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/5">
              <span className="text-xs font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
                <Award className="w-4 h-4 text-[#1c9bda]" />
                P&amp;L Calendar &amp; Curve
              </span>
              <p className="text-[11px] text-slate-400 mt-1">Institutional win rate, risk-reward ratios, and session data.</p>
            </div>
          </div>
        </div>
      )}

      {/* Lot Size & Risk Engine Drawer */}
      {showCalculator && (
        <PropFirmRiskCalculator
          dark={dark}
          onClose={() => setShowCalculator(false)}
        />
      )}

      {/* Account Switcher Bar & Real Capital Config */}
      <div className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#0B1528] border border-slate-200/80 dark:border-white/10 shadow-sm flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="hidden sm:flex text-[11px] font-black uppercase tracking-wider text-slate-400 items-center gap-1.5 shrink-0">
            <Shield className="w-3.5 h-3.5 text-teal-500" />
            Account
          </span>

          {/* Chips: one line, swipe horizontally on phones */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 py-0.5 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedAccount("ALL")}
              aria-pressed={selectedAccount === "ALL"}
              className={`h-9 shrink-0 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer border flex items-center gap-1.5 whitespace-nowrap ${selectedAccount === "ALL"
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent shadow-sm"
                  : "bg-slate-50 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:bg-slate-100"
                }`}
            >
              <span>All</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${selectedAccount === "ALL" ? "bg-white/20 dark:bg-black/10" : "bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-slate-400"}`}>
                {trades.length}
              </span>
            </button>

            {accounts.map((acc) => {
              const accTrades = trades.filter((t) => t.account === acc.id || (!t.account && acc.id === "REAL_MAIN"));
              const accClosed = accTrades.filter((t) => t.status !== "OPEN");
              const accPnl = accTrades.reduce((sum, t) => sum + (parseFloat(t.pnl) || 0), 0);
              const accEquity = (acc.startingBalance || 0) + accPnl;
              const isSelected = selectedAccount === acc.id;

              return (
                <div
                  key={acc.id}
                  className={`h-9 shrink-0 flex items-center rounded-xl border transition-all ${isSelected
                      ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent shadow-sm"
                      : "bg-slate-50 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10"
                    }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedAccount(acc.id)}
                    aria-pressed={isSelected}
                    className="h-full pl-3 pr-2 text-xs font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <span className="max-w-[9.5rem] truncate">{acc.name}</span>
                    <span className={`text-[10px] font-mono font-black px-1.5 py-0.5 rounded-md ${isSelected
                        ? "bg-white/20 dark:bg-black/10"
                        : "bg-teal-500/10 text-teal-600 dark:text-teal-400"
                      }`}>
                      ${accEquity.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                    </span>
                    {accClosed.length > 0 && accPnl !== 0 && (
                      <span className={`text-[10px] font-mono font-bold px-1 rounded ${accPnl > 0 ? "text-emerald-500" : "text-rose-500"}`}>
                        {accPnl > 0 ? "+" : "−"}${Math.abs(Math.round(accPnl))}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingAccount(acc);
                      setAccFormName(acc.name);
                      setAccFormBalance(String(acc.startingBalance || 0));
                      setAccFormType(acc.type || "Real / Live");
                      setAccountModalOpen(true);
                    }}
                    className={`h-full px-2 border-l cursor-pointer flex items-center rounded-r-xl ${isSelected ? "border-white/20 dark:border-black/10 hover:bg-white/10 dark:hover:bg-black/5" : "border-slate-200 dark:border-white/10 text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10"}`}
                    aria-label={`Edit ${acc.name}`}
                    title={`Edit capital for ${acc.name}`}
                  >
                    <Edit2 size={12} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Add Account */}
        <button
          type="button"
          onClick={() => {
            setEditingAccount(null);
            setAccFormName("My Live Account");
            setAccFormBalance("1500");
            setAccFormType("Real / Live");
            setAccountModalOpen(true);
          }}
          className="h-10 sm:h-9 w-full sm:w-auto shrink-0 px-3.5 rounded-xl bg-teal-500/10 hover:bg-teal-500/20 text-teal-700 dark:text-teal-300 border border-teal-500/30 text-sm sm:text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <PlusCircle size={15} className="text-teal-500" />
          <span>Add Account</span>
        </button>
      </div>

      {/* Primary Executive KPI Ribbon (With Real Account Capital & Live Equity) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">

        <div className="p-4 rounded-2xl bg-white dark:bg-[#0B1528] border border-slate-200/80 dark:border-white/10 shadow-sm relative group">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Initial Capital</p>
            {selectedAccount !== "ALL" && (
              <button
                type="button"
                onClick={() => {
                  setEditingAccount(activeAccountObj);
                  setAccFormName(activeAccountObj.name);
                  setAccFormBalance(String(activeAccountObj.startingBalance || 0));
                  setAccFormType(activeAccountObj.type || "Real / Live");
                  setAccountModalOpen(true);
                }}
                className="text-[10px] font-bold text-[#1c9bda] hover:underline cursor-pointer flex items-center gap-1"
                title="Edit Starting Deposit"
              >
                <Edit2 size={10} />
                <span>Edit</span>
              </button>
            )}
          </div>
          <p className="text-2xl font-black font-mono mt-1 text-slate-900 dark:text-white">
            ${(activeAccountObj.startingBalance || 0).toLocaleString()}
          </p>
          <span className="text-[10px] text-slate-400 font-mono">
            {activeAccountObj.name}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#0B1528] border border-teal-500/30 shadow-sm">
          <p className="text-[10px] font-black text-teal-600 dark:text-teal-400 uppercase tracking-wider">Current Equity</p>
          <p className="text-2xl font-black font-mono mt-1 text-slate-900 dark:text-white">
            ${liveEquity.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <span className={`text-[10px] font-mono font-bold ${stats.totalPnl >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
            {growthRoiPct >= 0 ? "+" : ""}{growthRoiPct}% Net ROI
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#0B1528] border border-slate-200/80 dark:border-white/10 shadow-sm">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Net Realized P&amp;L</p>
          <p
            className={`text-2xl font-black font-mono mt-1 ${stats.totalPnl >= 0 ? "text-emerald-500" : "text-rose-500"
              }`}
          >
            {stats.totalPnl >= 0 ? "+" : ""}${stats.totalPnl.toLocaleString()}
          </p>
          <span className="text-[10px] text-slate-400 font-mono">
            {stats.totalPips >= 0 ? "+" : ""}{stats.totalPips} pips
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#0B1528] border border-slate-200/80 dark:border-white/10 shadow-sm">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Win Rate</p>
          <p className="text-2xl font-black font-mono text-teal-600 dark:text-teal-400 mt-1">
            {stats.winRate}%
          </p>
          <span className="text-[10px] text-slate-400">
            {stats.winCount}W / {stats.lossCount}L / {stats.beCount}BE
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#0B1528] border border-slate-200/80 dark:border-white/10 shadow-sm">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Total Trades</p>
          <p className="text-2xl font-black font-mono text-slate-900 dark:text-white mt-1">
            {stats.total}
          </p>
          <span className="text-[10px] text-slate-400 font-mono">{stats.closedCount} Closed</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#0B1528] border border-slate-200/80 dark:border-white/10 shadow-sm">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Profit Factor</p>
          <p className="text-2xl font-black font-mono text-slate-900 dark:text-white mt-1">
            {stats.profitFactor}
          </p>
          <span className="text-[10px] text-slate-400">Planned R:R 1 : {stats.avgRR}</span>
        </div>
      </div>

      {/* Cumulative Equity Growth Chart */}
      <div className="p-6 rounded-3xl bg-white dark:bg-[#0B1528] border border-slate-200/80 dark:border-white/10 shadow-sm space-y-4">
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        <TrendingUp className="w-4 h-4 text-teal-500" />
        <span className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
          Cumulative Equity Growth Curve ($)
        </span>
      </div>
      <span className="text-[11px] font-mono text-slate-400">
        {accountTrades.length} Trades Executed
      </span>
    </div>

    {accountTrades.length === 0 ? (
      <div className="h-60 w-full rounded-2xl border border-dashed border-slate-200 dark:border-white/10 flex flex-col items-center justify-center p-6 text-center space-y-3 bg-slate-50/50 dark:bg-white/[0.01]">
        <div className="w-12 h-12 rounded-2xl bg-teal-500/10 border border-teal-500/20 flex items-center justify-center text-teal-600 dark:text-teal-400">
          <TrendingUp className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h4 className="text-sm font-black text-slate-900 dark:text-white">
            No Trades Logged Yet
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
            Starting Capital: <strong>${(activeAccountObj?.startingBalance || 0).toLocaleString()} USD</strong>. Your real performance curve will automatically graph here as you log executions.
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenAddModal}
          className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm border-0"
        >
          <PlusCircle className="w-3.5 h-3.5 text-teal-400 dark:text-teal-600" />
          <span>+ Log First Trade</span>
        </button>
      </div>
    ) : (
      <div className="h-60 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={equityCurveData}>
            <defs>
              <linearGradient id="calmEquityGlow" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#14b8a6" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#14b8a6" stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={dark ? "#ffffff10" : "#00000010"} />
            <XAxis dataKey="trade" stroke={dark ? "#64748b" : "#94a3b8"} fontSize={10} />
            <YAxis stroke={dark ? "#64748b" : "#94a3b8"} fontSize={10} tickFormatter={(v) => `$${v}`} />
            <Tooltip
              contentStyle={{
                backgroundColor: dark ? "#0F172A" : "#FFFFFF",
                borderColor: dark ? "#334155" : "#E2E8F0",
                borderRadius: "12px",
                fontSize: "12px"
              }}
            />
            <Area
              type="monotone"
              dataKey="pnl"
              stroke="#14b8a6"
              strokeWidth={3}
              fillOpacity={1}
              fill="url(#calmEquityGlow)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    )}
  </div>

  {/* Session Analytics Matrix */ }
  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
    {sessionStats.map((s) => (
      <div
        key={s.session}
        className="p-4 rounded-2xl bg-white dark:bg-[#0B1528] border border-slate-200/80 dark:border-white/10 shadow-sm"
      >
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            {s.session}
          </span>
          <span className="text-[10px] font-mono font-bold text-slate-500">
            {s.count} trades
          </span>
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <span className={`text-lg font-black font-mono ${s.pnl >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
            {s.pnl >= 0 ? "+" : ""}${s.pnl}
          </span>
          <span className="text-xs font-mono text-teal-600 dark:text-teal-400 font-bold">
            {s.winRate}% Win
          </span>
        </div>
      </div>
    ))}
  </div>

  {/* View Switcher: Table vs Calendar Heatmap */ }
  <div className="flex items-center justify-between">
    <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-white/5 border border-slate-200/60 dark:border-white/10">
      <button
        onClick={() => setActiveViewMode("TABLE")}
        className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${activeViewMode === "TABLE"
          ? "bg-white dark:bg-[#0B1528] text-slate-900 dark:text-white shadow-sm"
          : "text-slate-500 hover:text-slate-900 dark:text-slate-400"
          }`}
      >
        Detailed Trade Log
      </button>
      <button
        onClick={() => setActiveViewMode("CALENDAR")}
        className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${activeViewMode === "CALENDAR"
          ? "bg-white dark:bg-[#0B1528] text-slate-900 dark:text-white shadow-sm"
          : "text-slate-500 hover:text-slate-900 dark:text-slate-400"
          }`}
      >
        Monthly P&amp;L Calendar
      </button>
    </div>

    <span className="text-xs text-slate-400">
      Viewing: <strong className="text-slate-700 dark:text-slate-200">{accountTrades.length}</strong> entries
    </span>
  </div>

  {/* MONTHLY CALENDAR HEATMAP VIEW */ }
  {
    activeViewMode === "CALENDAR" && (
      <div className="p-6 rounded-3xl bg-white dark:bg-[#0B1528] border border-slate-200/80 dark:border-white/10 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <CalendarIcon className="w-4 h-4 text-teal-500" />
            <span>November 2026 — Daily P&amp;L Grid</span>
          </h3>
          <span className="text-xs font-mono text-emerald-500 font-bold">
            Month Total: +${stats.totalPnl.toLocaleString()}
          </span>
        </div>

        <div className="grid grid-cols-7 gap-2 text-center text-[10px] font-bold text-slate-400 uppercase tracking-wider pb-2 border-b border-slate-100 dark:border-white/5">
          <div>Sun</div>
          <div>Mon</div>
          <div>Tue</div>
          <div>Wed</div>
          <div>Thu</div>
          <div>Fri</div>
          <div>Sat</div>
        </div>

        <div className="grid grid-cols-7 gap-2">
          {calendarData.map((d) => (
            <div
              key={d.day}
              className={`p-2.5 rounded-xl border min-h-[72px] flex flex-col justify-between transition-all ${d.status === "PROFIT"
                ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-600 dark:text-emerald-400 shadow-sm shadow-emerald-500/10"
                : d.status === "LOSS"
                  ? "bg-rose-500/10 border-rose-500/40 text-rose-600 dark:text-rose-400 shadow-sm shadow-rose-500/10"
                  : d.status === "BREAKEVEN"
                    ? "bg-slate-500/10 border-slate-400/40 text-slate-400"
                    : "bg-slate-50/50 dark:bg-white/[0.02] border-slate-100 dark:border-white/5 text-slate-400"
                }`}
            >
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span>{d.day}</span>
                {d.count > 0 && (
                  <span className="text-[9px] px-1 rounded bg-black/10 dark:bg-white/10 font-mono">
                    {d.count}t
                  </span>
                )}
              </div>

              {d.count > 0 ? (
                <div className="mt-1 text-right">
                  <span className="text-xs font-black font-mono block">
                    {d.pnl >= 0 ? "+" : ""}${d.pnl}
                  </span>
                  <span className="text-[9px] opacity-75 font-sans block truncate">
                    {d.trades[0]?.pair}
                  </span>
                </div>
              ) : (
                <div className="text-[10px] text-slate-300 dark:text-slate-600 text-center py-2">
                  —
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    )
  }

  {/* TABLE VIEW */ }
  {
    activeViewMode === "TABLE" && (
      <div className="space-y-4">

        {/* Filters and Search Bar */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by pair, strategy, notes..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200/80 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-teal-500 transition-all"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            <select
              value={filterPair}
              onChange={(e) => setFilterPair(e.target.value)}
              className="px-3 py-2 rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200/80 dark:border-white/10 text-xs text-slate-700 dark:text-slate-300 font-semibold focus:outline-none"
            >
              <option value="ALL">All Pairs</option>
              {MAJOR_PAIRS.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-3 py-2 rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200/80 dark:border-white/10 text-xs text-slate-700 dark:text-slate-300 font-semibold focus:outline-none"
            >
              <option value="ALL">All Outcomes</option>
              <option value="WIN">Wins Only</option>
              <option value="LOSS">Losses Only</option>
              <option value="BREAKEVEN">Breakeven</option>
            </select>

            <select
              value={filterSession}
              onChange={(e) => setFilterSession(e.target.value)}
              className="px-3 py-2 rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200/80 dark:border-white/10 text-xs text-slate-700 dark:text-slate-300 font-semibold focus:outline-none"
            >
              <option value="ALL">All Sessions</option>
              {SESSIONS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Trade History Log Table */}
        <div className="rounded-3xl bg-white dark:bg-[#0B1528] border border-slate-200/80 dark:border-white/10 shadow-sm overflow-hidden">
          <div className="p-4 md:p-5 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
              Journal Entries ({filteredTrades.length})
            </span>
            <span className="text-[11px] text-slate-400">
              Net P&amp;L:{" "}
              <strong className={stats.totalPnl >= 0 ? "text-emerald-500" : "text-rose-500"}>
                {stats.totalPnl >= 0 ? "+" : ""}${stats.totalPnl.toLocaleString()}
              </strong>
            </span>
          </div>

          {filteredTrades.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <FileText className="w-8 h-8 text-slate-400 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                  {trades.length === 0 ? "No Trades Logged Yet" : "No trades matching criteria"}
                </p>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  {trades.length === 0
                    ? "Your journal is completely clean with zero dummy trades. Click below to log your real trade execution."
                    : "Try clearing your search query or pair/session filters."}
                </p>
              </div>
              <button
                onClick={handleOpenAddModal}
                className="px-4 py-2.5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-bold cursor-pointer transition-all hover:bg-slate-800"
              >
                + Log Your First Trade
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto scrollbar-thin">
              <table className="w-full text-left border-collapse text-xs min-w-[1020px]">
                <thead>
                  <tr className="border-b border-slate-200/80 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02] text-[10px] font-black uppercase tracking-wider text-slate-400 whitespace-nowrap">
                    <th className="p-3.5 min-w-[130px]">Date &amp; Pair</th>
                    <th className="p-3.5 min-w-[155px]">Type &amp; Session</th>
                    <th className="p-3.5 min-w-[200px]">Strategy</th>
                    <th className="p-3.5 text-center min-w-[210px]">Entry / SL / TP</th>
                    <th className="p-3.5 text-center min-w-[110px]">R:R Ratio</th>
                    <th className="p-3.5 text-center min-w-[90px]">Status</th>
                    <th className="p-3.5 text-right min-w-[110px]">Net P&amp;L</th>
                    <th className="p-3.5 min-w-[140px]">Discipline</th>
                    <th className="p-3.5 text-center min-w-[80px]">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {filteredTrades.map((t) => {
                    const isWin = t.status === "WIN";
                    const isLoss = t.status === "LOSS";
                    const pnlNum = parseFloat(t.pnl) || 0;

                    return (
                      <tr
                        key={t.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors"
                      >
                        <td className="p-3.5 whitespace-nowrap">
                          <span className="font-black text-slate-900 dark:text-white font-mono block">
                            {t.pair}
                          </span>
                          <span className="text-[10px] text-slate-400 block font-mono">
                            {t.date?.replace("T", " ")}
                          </span>
                        </td>

                        <td className="p-3.5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-black font-mono uppercase ${t.type === "LONG"
                                ? "bg-emerald-500/10 text-emerald-500 border border-emerald-500/30"
                                : "bg-rose-500/10 text-rose-500 border border-rose-500/30"
                                }`}
                            >
                              {t.type}
                            </span>
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300">
                              {t.session}
                            </span>
                          </div>
                        </td>

                        <td className="p-3.5">
                          <span className="font-bold text-slate-800 dark:text-slate-200 block truncate max-w-[240px]">
                            {t.strategy}
                          </span>
                          {t.notes && (
                            <span className="text-[10px] text-slate-400 line-clamp-1 max-w-[240px]">
                              {t.notes}
                            </span>
                          )}
                        </td>

                        <td className="p-3.5 whitespace-nowrap">
                          <div className="flex flex-col items-center justify-center gap-1 min-w-[190px]">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[9px] uppercase font-black text-slate-400">Entry</span>
                              <span className="px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-white/10 font-black font-mono text-slate-900 dark:text-white text-xs border border-slate-200/60 dark:border-white/10 tracking-tight">
                                {t.entryPrice}
                              </span>
                            </div>
                            <div className="flex items-center justify-center gap-1.5 text-[10px] font-mono">
                              <span className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold border border-rose-500/20 whitespace-nowrap">
                                SL: {t.stopLoss}
                              </span>
                              <span className="text-slate-300 dark:text-white/20">|</span>
                              <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/20 whitespace-nowrap">
                                TP: {t.takeProfit}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td className="p-3.5 text-center whitespace-nowrap">
                          <span className="inline-flex items-center justify-center px-3 py-1 rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/20 font-mono font-black text-xs shadow-xs">
                            1 : {t.rrRatio || "—"}
                          </span>
                        </td>

                        <td className="p-3.5 text-center whitespace-nowrap">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${isWin
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                              : isLoss
                                ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                                : "bg-slate-400/15 text-slate-500"
                              }`}
                          >
                            {t.status}
                          </span>
                        </td>

                        <td className="p-3.5 text-right whitespace-nowrap">
                          <span
                            className={`font-black font-mono text-sm block ${pnlNum >= 0 ? "text-emerald-500" : "text-rose-500"
                              }`}
                          >
                            {pnlNum >= 0 ? "+" : ""}${pnlNum.toLocaleString()}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400 block">
                            {t.pips >= 0 ? "+" : ""}{t.pips} pips
                          </span>
                        </td>

                        <td className="p-3.5 whitespace-nowrap">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                            {t.psychology}
                          </span>
                        </td>

                        <td className="p-3.5 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => handleRecalculateTrade(t.id)}
                              className="p-1.5 rounded-lg hover:bg-teal-500/10 text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 transition-colors cursor-pointer"
                              title="Auto-Recalculate Net Pips & P&L"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleOpenEditModal(t)}
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors cursor-pointer"
                              title="Edit Journal Entry"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteTrade(t.id)}
                              className="p-1.5 rounded-lg hover:bg-rose-500/10 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                              title="Delete Entry"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    )
  }

  {/* PRE-TRADE CHECKLIST MODAL (USER CUSTOMIZABLE) */ }
  <ResponsiveModal
    open={showChecklistModal}
    onClose={closeChecklistModal}
    labelledBy="cc-checklist-modal-title"
    icon={<Brain className="w-5 h-5 text-teal-600 dark:text-teal-400" />}
    title={isEditingRules ? "Customize Rules" : "Pre-Trade Checklist"}
    subtitle={isEditingRules
      ? "Edit, add or remove your discipline rules."
      : `Tick all ${checklistRules.length} rules before you execute.`}
    headerActions={
      <button
        type="button"
        onClick={() => setIsEditingRules(!isEditingRules)}
        className={`h-9 px-3 rounded-xl font-bold text-xs border flex items-center gap-1.5 transition-all cursor-pointer ${isEditingRules
          ? "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/30"
          : "bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/10"
          }`}
        title={isEditingRules ? "Done editing" : "Edit your personal rules"}
      >
        {isEditingRules ? <Check className="w-3.5 h-3.5" /> : <Edit2 className="w-3.5 h-3.5 text-teal-500" />}
        <span>{isEditingRules ? "Done" : "Edit"}</span>
      </button>
    }
    footer={
      isEditingRules ? (
        <button
          type="button"
          onClick={() => setIsEditingRules(false)}
          className="w-full h-11 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-sm shadow-sm transition-all cursor-pointer border-0"
        >
          Save Rules &amp; Return
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            setShowChecklistModal(false);
            handleOpenAddModal();
          }}
          className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 font-bold text-sm shadow-sm transition-all cursor-pointer border-0"
        >
          Checklist Verified — Log Trade
        </button>
      )
    }
  >
    {isEditingRules ? (
      <div className="space-y-2.5">
        {checklistRules.map((rule, idx) => (
          <div
            key={idx}
            className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 focus-within:border-teal-500/50 transition-all"
          >
            <span className="w-7 h-7 rounded-lg bg-teal-500/10 text-teal-600 dark:text-teal-400 text-xs font-mono font-black flex items-center justify-center shrink-0">
              {idx + 1}
            </span>
            <input
              type="text"
              value={rule}
              onChange={(e) => handleUpdateRule(idx, e.target.value)}
              className="flex-1 min-w-0 h-10 bg-transparent text-base sm:text-sm font-semibold text-slate-900 dark:text-white border-none outline-none px-1"
              placeholder="Enter rule description..."
              aria-label={`Rule ${idx + 1}`}
            />
            {checklistRules.length > 1 && (
              <button
                type="button"
                onClick={() => handleDeleteRule(idx)}
                className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                aria-label={`Delete rule ${idx + 1}`}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        ))}
        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={handleAddRule}
            className="h-10 px-3.5 rounded-xl bg-teal-500/10 hover:bg-teal-500/20 text-teal-600 dark:text-teal-400 text-sm font-bold border border-teal-500/30 flex items-center gap-1.5 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Add Rule</span>
          </button>
          <button
            type="button"
            onClick={handleResetDefaultRules}
            className="h-10 px-3 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-sm font-bold cursor-pointer"
          >
            Reset Defaults
          </button>
        </div>
      </div>
    ) : (
      <div className="space-y-2.5">
        {checklistRules.map((rule, idx) => (
          <button
            type="button"
            key={idx}
            aria-pressed={!!checklistChecks[idx]}
            onClick={() => {
              const next = [...checklistChecks];
              next[idx] = !next[idx];
              setChecklistChecks(next);
            }}
            className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 cursor-pointer transition-all ${checklistChecks[idx]
              ? "bg-teal-500/10 border-teal-500/40 text-teal-700 dark:text-teal-300"
              : "bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300"
              }`}
          >
            <span
              className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 ${checklistChecks[idx]
                ? "bg-teal-600 border-teal-600 text-white"
                : "border-slate-300 dark:border-slate-600"
                }`}
            >
              {checklistChecks[idx] && <Check className="w-3.5 h-3.5" />}
            </span>
            <span className="text-sm font-semibold leading-snug">{rule}</span>
          </button>
        ))}
      </div>
    )}
  </ResponsiveModal>

  {/* LOG / EDIT TRADE MODAL */ }
  <ResponsiveModal
    open={modalOpen}
    onClose={closeTradeModal}
    labelledBy="cc-trade-modal-title"
    maxWidth="sm:max-w-2xl"
    title={editingTradeId ? "Edit Journal Entry" : "Log New Trade"}
    subtitle="Record execution parameters and your psychological state."
    footer={
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={closeTradeModal}
          className="h-11 px-4 ml-auto rounded-xl text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 text-sm font-bold cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          form="cc-trade-form"
          className="h-11 px-6 flex-1 sm:flex-none rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-sm font-bold shadow-sm cursor-pointer"
        >
          {editingTradeId ? "Update Entry" : "Save Trade"}
        </button>
      </div>
    }
  >
          <form id="cc-trade-form" onSubmit={handleSaveTrade} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Account
                </label>
                <select
                  value={form.account}
                  onChange={(e) => setForm({ ...form, account: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-900 dark:text-white"
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id} className="dark:bg-[#0B1528]">
                      {acc.name} (${Number(acc.startingBalance || 0).toLocaleString()} USD)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Pair
                </label>
                <select
                  value={form.pair}
                  onChange={(e) => {
                    const newPair = e.target.value;
                    const live = journalLiveRates[newPair];
                    setForm((prev) => ({
                      ...prev,
                      pair: newPair,
                      entryPrice: (!prev.entryPrice || prev.entryPrice === "0") && live ? String(live) : prev.entryPrice
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-900 dark:text-white"
                >
                  {MAJOR_PAIRS.map((p) => (
                    <option key={p} value={p} className="dark:bg-[#0B1528]">{p}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Direction
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, type: "LONG" })}
                    className={`py-2 rounded-xl text-xs font-black font-mono transition-all cursor-pointer ${form.type === "LONG"
                      ? "bg-emerald-500 text-white shadow-sm"
                      : "bg-slate-100 dark:bg-white/5 text-slate-500"
                      }`}
                  >
                    LONG
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, type: "SHORT" })}
                    className={`py-2 rounded-xl text-xs font-black font-mono transition-all cursor-pointer ${form.type === "SHORT"
                      ? "bg-rose-500 text-white shadow-sm"
                      : "bg-slate-100 dark:bg-white/5 text-slate-500"
                      }`}
                  >
                    SHORT
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Session
                </label>
                <select
                  value={form.session}
                  onChange={(e) => setForm({ ...form, session: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-900 dark:text-white"
                >
                  {SESSIONS.map((s) => (
                    <option key={s} value={s} className="dark:bg-[#0B1528]">{s}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Strategy &amp; Setup
                </label>
                <select
                  value={form.strategy}
                  onChange={(e) => setForm({ ...form, strategy: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-900 dark:text-white"
                >
                  {STRATEGIES.map((s) => (
                    <option key={s} value={s} className="dark:bg-[#0B1528]">{s}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Price Stack */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Entry Price
                  </label>
                  {journalLiveRates[form.pair] && (
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, entryPrice: String(journalLiveRates[form.pair]) }))}
                      className="text-[9px] font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20 hover:bg-emerald-500/20 cursor-pointer active:scale-95"
                      title="Click to paste live market price"
                    >
                      Live: {journalLiveRates[form.pair]}
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  step="any"
                  required
                  value={form.entryPrice}
                  onChange={(e) => setForm({ ...form, entryPrice: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-mono font-bold text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-rose-500 mb-1">
                  Stop Loss (SL)
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={form.stopLoss}
                  onChange={(e) => setForm({ ...form, stopLoss: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-rose-500/30 text-xs font-mono font-bold text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-emerald-500 mb-1">
                  Take Profit (TP)
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={form.takeProfit}
                  onChange={(e) => setForm({ ...form, takeProfit: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-emerald-500/30 text-xs font-mono font-bold text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* Live Auto-Calculated Net Pips & Realized P&L Indicator */}
            {(parseFloat(form.entryPrice) > 0 && (parseFloat(form.takeProfit) > 0 || parseFloat(form.stopLoss) > 0)) && (
              <div className="p-3 rounded-2xl bg-teal-500/10 border border-teal-500/25 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-teal-500 animate-pulse" />
                  <span className="text-teal-700 dark:text-teal-300 font-bold">Auto-Calculated:</span>
                  <span className={`px-2 py-0.5 rounded font-black text-xs ${
                    liveFormMetrics.pnl >= 0
                      ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30"
                      : "bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30"
                  }`}>
                    {liveFormMetrics.pnl >= 0 ? "+" : ""}${liveFormMetrics.pnl}
                  </span>
                  <span className={`font-black text-xs ${
                    liveFormMetrics.pips >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                  }`}>
                    ({liveFormMetrics.pips >= 0 ? "+" : ""}{liveFormMetrics.pips} pips)
                  </span>
                  {computedRR && (
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      • R:R 1:{computedRR}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setManualPnlOverride(false);
                    setForm((prev) => ({
                      ...prev,
                      pips: String(liveFormMetrics.pips),
                      pnl: String(liveFormMetrics.pnl)
                    }));
                  }}
                  className="px-2.5 py-1 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 text-teal-700 dark:text-teal-300 font-bold text-[10px] transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                  title="Reset inputs to exact mathematical calculation"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Sync Auto Values</span>
                </button>
              </div>
            )}

            {/* PnL and Pips */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Lot Size
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={form.lotSize}
                  onChange={(e) => setForm({ ...form, lotSize: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-mono font-bold text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Outcome
                </label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-900 dark:text-white"
                >
                  <option value="WIN">WIN</option>
                  <option value="LOSS">LOSS</option>
                  <option value="BREAKEVEN">BREAKEVEN</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Realized P&amp;L ($)
                  </label>
                  {manualPnlOverride && (
                    <span className="text-[9px] text-amber-500 font-bold">Manual</span>
                  )}
                </div>
                <input
                  type="number"
                  step="any"
                  value={form.pnl}
                  onChange={(e) => {
                    setManualPnlOverride(true);
                    setForm({ ...form, pnl: e.target.value });
                  }}
                  placeholder={liveFormMetrics.pnl !== 0 ? String(liveFormMetrics.pnl) : "e.g. 100 or -50"}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-mono font-bold text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Net Pips
                  </label>
                  {manualPnlOverride && (
                    <span className="text-[9px] text-amber-500 font-bold">Manual</span>
                  )}
                </div>
                <input
                  type="number"
                  step="any"
                  value={form.pips}
                  onChange={(e) => {
                    setManualPnlOverride(true);
                    setForm({ ...form, pips: e.target.value });
                  }}
                  placeholder={liveFormMetrics.pips !== 0 ? String(liveFormMetrics.pips) : "e.g. 100 or -50"}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-mono font-bold text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Psychology / Emotional Discipline Tag
              </label>
              <select
                value={form.psychology}
                onChange={(e) => setForm({ ...form, psychology: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-900 dark:text-white"
              >
                {PSYCHOLOGY_TAGS.map((tag) => (
                  <option key={tag} value={tag} className="dark:bg-[#0B1528]">{tag}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Trade Notes &amp; Confluence
              </label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Reason for entry, liquidity pools swept, emotional state..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
              />
            </div>

          </form>
  </ResponsiveModal>

  {/* ACCOUNT SETUP & REAL CAPITAL MANAGEMENT MODAL */ }
  <ResponsiveModal
    open={accountModalOpen}
    onClose={closeAccountModal}
    labelledBy="cc-account-modal-title"
    icon={
      <div className="w-10 h-10 rounded-2xl bg-teal-500/10 border border-teal-500/20 flex items-center justify-center text-teal-600 dark:text-teal-400">
        <DollarSign className="w-5 h-5" />
      </div>
    }
    title={editingAccount ? "Edit Account & Starting Capital" : "Add Trading Account"}
    subtitle="Set your starting capital to track live equity & ROI."
    footer={
      <div className="flex items-center gap-2">
        {editingAccount && accounts.length > 1 && (
          <button
            type="button"
            onClick={() => {
              handleDeleteAccount(editingAccount.id);
              closeAccountModal();
            }}
            className="h-11 px-3 rounded-xl text-rose-500 hover:bg-rose-500/10 text-sm font-bold transition-all flex items-center gap-1.5 cursor-pointer"
            aria-label="Delete account"
          >
            <Trash2 className="w-4 h-4" />
            <span className="hidden sm:inline">Delete</span>
          </button>
        )}
        <button
          type="button"
          onClick={closeAccountModal}
          className="h-11 px-4 ml-auto rounded-xl text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 text-sm font-bold cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          form="cc-account-form"
          className="h-11 px-5 flex-1 sm:flex-none rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-sm font-black shadow-md transition-all cursor-pointer border-0"
        >
          {editingAccount ? "Save Changes" : "Save & Activate"}
        </button>
      </div>
    }
  >
    <form id="cc-account-form" onSubmit={handleSaveAccount} className="space-y-5">
      {/* Account Label */}
      <div>
        <label htmlFor="cc-acc-name" className="block text-[11px] font-black uppercase tracking-wider text-slate-400 mb-1.5">
          Account name / broker
        </label>
        <input
          id="cc-acc-name"
          type="text"
          required
          autoComplete="off"
          value={accFormName}
          onChange={(e) => setAccFormName(e.target.value)}
          placeholder="e.g. Exness Zero, FTMO Challenge"
          className="w-full h-12 px-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-base sm:text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500/40"
        />
      </div>

      {/* Capital Amount */}
      <div>
        <label htmlFor="cc-acc-balance" className="block text-[11px] font-black uppercase tracking-wider text-teal-600 dark:text-teal-400 mb-1.5">
          Starting capital (USD)
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-base font-bold font-mono text-slate-400">
            $
          </span>
          <input
            id="cc-acc-balance"
            type="number"
            inputMode="decimal"
            step="any"
            min="1"
            required
            value={accFormBalance}
            onChange={(e) => setAccFormBalance(e.target.value)}
            placeholder="e.g. 2500"
            className="w-full h-12 pl-8 pr-4 rounded-2xl bg-slate-50 dark:bg-white/5 border-2 border-teal-500/40 dark:border-teal-500/30 text-base font-mono font-black text-slate-900 dark:text-white focus:outline-none focus:border-teal-500"
          />
        </div>

        {/* Fast Preset Chips */}
        <div className="mt-3">
          <span className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Quick presets</span>
          <div className="grid grid-cols-4 gap-1.5">
            {[500, 1000, 2500, 5000, 10000, 25000, 50000, 100000].map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => setAccFormBalance(String(amt))}
                className={`h-9 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer border ${parseFloat(accFormBalance) === amt
                    ? "bg-teal-500 text-white border-teal-500 shadow-sm"
                    : "bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-white/10 hover:bg-slate-200"
                  }`}
              >
                ${amt >= 1000 ? `${amt / 1000}K` : amt}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Account Category */}
      <div>
        <span className="block text-[11px] font-black uppercase tracking-wider text-slate-400 mb-1.5">
          Account type
        </span>
        <div className="grid grid-cols-2 gap-2">
          {["Real / Live", "Prop Challenge", "Prop Funded", "Demo Practice"].map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={accFormType === type}
              onClick={() => setAccFormType(type)}
              className={`h-11 rounded-xl text-center text-sm font-bold transition-all cursor-pointer border ${accFormType === type
                  ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent shadow-sm"
                  : "bg-slate-50 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:bg-slate-100"
                }`}
            >
              {type}
            </button>
          ))}
        </div>
      </div>

      {/* Informational Card */}
      <div className="p-3.5 rounded-2xl bg-teal-500/10 border border-teal-500/20 text-teal-800 dark:text-teal-200">
        <div className="text-xs font-bold flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
          <span>How equity is calculated</span>
        </div>
        <p className="mt-1 text-xs leading-relaxed opacity-90">
          Equity = <strong>${(parseFloat(accFormBalance) || 0).toLocaleString()}</strong> starting capital + realized P&amp;L of trades logged to this account.
        </p>
      </div>
    </form>
  </ResponsiveModal>

    </div >
  );
}
