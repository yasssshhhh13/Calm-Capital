import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, Suspense } from "react";
import { Home as HomeIc, BarChart2, Layers, TrendingUp, User, Search, Bell, LayoutGrid, ArrowLeft, WifiOff, Lock, LogIn, RefreshCw } from "lucide-react";
import "./styles/app.css";
import { AppContext } from "./context.js";
import { parse, toPath, ROOTS, newKey, isAppPath } from "./navigation/router.js";
import { useIpoData } from "./hooks/useIpoData.js";
import { useAuth } from "../auth.jsx";
import { usePremium } from "../premium.jsx";
import { useWatchlist } from "../App.jsx";
import { Ic, Seg, Sheet, Btn, Note, Strip, cx } from "./components/ui.jsx";
import { HomeScreen } from "./screens/Home.jsx";
import { IposScreen } from "./screens/Ipos.jsx";
import { DetailScreen } from "./screens/IpoDetail.jsx";
import { AllotmentScreen, VaultScreen, RegistrarsScreen } from "./screens/Allotment.jsx";
import { DemandScreen } from "./screens/MarketDemand.jsx";
import { ProfileScreen, PremiumScreen, AlertsScreen, InfoScreen, AccountScreen } from "./screens/Profile.jsx";
import { ToolsScreen, ResearchScreen, CalendarScreen, ListScreen, DematScreen, CreatorsScreen, SearchScreen } from "./screens/Tools.jsx";
import { CalculatorScreen, CompareScreen } from "./screens/Calculator.jsx";
import { ForexScreen } from "./screens/Forex.jsx";

const NAV = [
  ["home", HomeIc, "Home"],
  ["ipos", BarChart2, "IPOs"],
  ["allotment", Layers, "Allotment"],
  ["demand", TrendingUp, "Market Demand"],
  ["profile", User, "Profile"],
];
const TITLES = {
  home: "Calm Capital", ipos: "IPOs", allotment: "Allotment", demand: "Market Demand", profile: "Profile",
  detail: "IPO details", tools: "All tools", watchlist: "Watchlist", forex: "Global Forex Hub", premium: "Premium",
  calculator: "Profit calculator", compare: "IPO comparison", calendar: "IPO calendar", subscriptions: "Subscriptions",
  financials: "Financials", docs: "DRHP / RHP", creators: "Creators", demat: "Demat", my: "My IPOs", alerts: "Alerts",
  search: "Search IPOs", vault: "Family PAN Vault", registrars: "Registrars", info: "Information", account: "Account",
};
const logoUrl = "/logo.png";
const THEME_KEY = "ccm-theme"; // app-only: never touches the website's calmcapital-theme
const MY_KEY = "ccm-my-ipos";
const readTheme = () => {
  try { const v = localStorage.getItem(THEME_KEY); if (v === "dark" || v === "light" || v === "system") return v; } catch { /* ignore */ }
  return "light"; // default: light, whatever the phone's setting
};

function useMyIpos() {
  const [ids, setIds] = useState(() => { try { const v = JSON.parse(localStorage.getItem(MY_KEY) || "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; } });
  const toggle = useCallback((id) => setIds((p) => {
    const n = p.includes(id) ? p.filter((x) => x !== id) : [...p, id];
    try { localStorage.setItem(MY_KEY, JSON.stringify(n)); } catch { /* ignore */ }
    return n;
  }), []);
  return useMemo(() => ({ ids, toggle }), [ids, toggle]);
}

export default function MobileApp() {
  const auth = useAuth();
  const premium = usePremium();
  const watchlist = useWatchlist();
  const my = useMyIpos();
  const [data, refresh] = useIpoData();
  const [route, setRoute] = useState(() => parse(location.pathname, location.search));
  const [sheet, setSheet] = useState(null);
  const [toastMsg, setToastMsg] = useState("");
  const [theme, setThemeState] = useState(readTheme);
  const [sysDark, setSysDark] = useState(() => window.matchMedia?.("(prefers-color-scheme: dark)").matches);
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  const contentRef = useRef(null);
  const scrolls = useRef(new Map());
  const toastTimer = useRef(0);
  const dark = theme === "dark" || (theme === "system" && sysDark);

  // ── Page setup: noindex (no duplicate of website pages), title, theme colour.
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots"; meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    document.title = "Calm Capital";
    const canonical = document.querySelector('link[rel="canonical"]');
    canonical?.remove();
    if (!history.state?.ccmKey) history.replaceState({ ...(history.state || {}), ccmKey: newKey(), ccmRoot: ROOTS.includes(route.name) }, "", location.pathname + location.search);
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const onMq = (e) => setSysDark(e.matches);
    mq?.addEventListener?.("change", onMq);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { mq?.removeEventListener?.("change", onMq); window.removeEventListener("online", on); window.removeEventListener("offline", off); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Theme: website components embedded in the app (Forex, creators, anchor book)
  // theme via html.dark, so mirror it for this document only (no storage write).
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    const tc = document.querySelector('meta[name="theme-color"]');
    if (tc) tc.setAttribute("content", dark ? "#131f2e" : "#ffffff");
  }, [dark]);

  const setTheme = useCallback((t) => {
    setThemeState(t);
    try { localStorage.setItem(THEME_KEY, t); } catch { /* ignore */ }
  }, []);

  // ── History: Back restores the previous screen and its scroll position.
  useEffect(() => {
    const onPop = () => {
      setSheet(null);
      // Shared website components (Premium lock buttons) push website paths
      // such as /premium. Keep the user inside the app.
      if (!isAppPath(location.pathname)) {
        const target = location.pathname.startsWith("/premium") ? "/app/premium" : "/app";
        history.replaceState({ ccmKey: newKey(), ccmRoot: target === "/app" }, "", target);
      }
      setRoute(parse(location.pathname, location.search));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    el.scrollTop = scrolls.current.get(history.state?.ccmKey) || 0;
  }, [route]);

  const saveScroll = () => {
    const k = history.state?.ccmKey;
    if (k && contentRef.current) scrolls.current.set(k, contentRef.current.scrollTop);
  };

  const go = useCallback((r, { replace = false } = {}) => {
    const next = typeof r === "string" ? { name: r } : r;
    saveScroll();
    setSheet(null);
    const path = toPath(next);
    const isRoot = ROOTS.includes(next.name);
    const fromRoot = !!history.state?.ccmRoot;
    // Switching between root tabs: from Home push, between other tabs replace,
    // so Back from any tab returns to Home and then leaves the app.
    const rep = replace || (isRoot && fromRoot && route.name !== "home" && next.name !== "home");
    if (isRoot && next.name === "home" && fromRoot && route.name !== "home" && history.length > 1 && history.state?.ccmFromHome) {
      history.back();
      return;
    }
    const state = { ccmKey: newKey(), ccmRoot: isRoot, ccmFromHome: isRoot && (route.name === "home" || (rep && !!history.state?.ccmFromHome)) };
    if (rep) history.replaceState(state, "", path); else history.pushState(state, "", path);
    setRoute(parse(path.split("?")[0], path.includes("?") ? "?" + path.split("?")[1] : ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.name]);

  const back = useCallback(() => {
    if (history.state?.ccmKey && history.length > 1 && route.name !== "home") history.back();
    else go("home", { replace: true });
  }, [go, route.name]);

  const toast = useCallback((t) => {
    clearTimeout(toastTimer.current);
    setToastMsg(t);
    toastTimer.current = setTimeout(() => setToastMsg(""), 2300);
  }, []);

  const openUnlock = useCallback(() => setSheet({ kind: "unlock" }), []);

  // Shared website components ask for the website's sign-in modal; the app has
  // no such modal, so answer with the app's Google sign-in sheet.
  useEffect(() => {
    if (!auth.authModalOpen) return;
    auth.closeAuthModal();
    if (!auth.isLoggedIn) setSheet({ kind: "signin" });
  }, [auth.authModalOpen, auth.isLoggedIn, auth]);

  // ── Pull to refresh (top of a scrolled-to-top screen).
  const pull = useRef({ y: 0, active: false });
  const [pullPx, setPullPx] = useState(0);
  const onTouchStart = (e) => { if (contentRef.current?.scrollTop <= 0) pull.current = { y: e.touches[0].clientY, active: true }; };
  const onTouchMove = (e) => {
    if (!pull.current.active) return;
    const dy = e.touches[0].clientY - pull.current.y;
    setPullPx(dy > 0 ? Math.min(70, dy / 2.2) : 0);
  };
  const onTouchEnd = () => {
    if (pull.current.active && pullPx >= 55) { refresh(); toast("Refreshing IPO data…"); }
    pull.current.active = false; setPullPx(0);
  };

  const ctx = useMemo(() => ({
    route, go, back, data, refresh, auth, premium, watchlist, my, toast, setSheet, openUnlock, theme, setTheme, dark, online,
  }), [route, go, back, data, refresh, auth, premium, watchlist, my, toast, openUnlock, theme, setTheme, dark, online]);

  const r = route.name;
  const root = ROOTS.includes(r);
  const selected = r === "detail" ? "ipos" : r === "vault" ? "allotment" : r;

  let screen;
  switch (r) {
    case "home": screen = <HomeScreen />; break;
    case "ipos": screen = <IposScreen />; break;
    case "detail": screen = <DetailScreen key={route.id} />; break;
    case "allotment": screen = <AllotmentScreen />; break;
    case "vault": screen = <VaultScreen />; break;
    case "registrars": screen = <RegistrarsScreen />; break;
    case "demand": screen = <DemandScreen />; break;
    case "profile": screen = <ProfileScreen />; break;
    case "account": screen = <AccountScreen />; break;
    case "premium": screen = <PremiumScreen />; break;
    case "alerts": screen = <AlertsScreen />; break;
    case "info": screen = <InfoScreen />; break;
    case "tools": screen = <ToolsScreen />; break;
    case "subscriptions": case "financials": case "docs": screen = <ResearchScreen key={r} kind={r} />; break;
    case "calendar": screen = <CalendarScreen />; break;
    case "watchlist": case "my": screen = <ListScreen key={r} kind={r} />; break;
    case "demat": screen = <DematScreen />; break;
    case "creators": screen = <CreatorsScreen />; break;
    case "search": screen = <SearchScreen />; break;
    case "calculator": screen = <CalculatorScreen key={route.id || "calc"} />; break;
    case "compare": screen = <CompareScreen key={route.id || "cmp"} />; break;
    case "forex": screen = <ForexScreen />; break;
    default: screen = <HomeScreen />;
  }

  return (
    <AppContext.Provider value={ctx}>
      <div className={cx("ccm", dark && "dark")} data-testid="mobile-app">
        <header className="ccm-top">
          <div className="head">
            {r === "home"
              ? <div className="brand"><img src={logoUrl} alt="" />Calm Capital</div>
              : <div className="title">{!root ? <button className="round" onClick={back} aria-label="Go back"><Ic as={ArrowLeft} /></button> : null}<span>{TITLES[r] || "Calm Capital"}</span></div>}
            <div className="row">
              {r === "home" && !premium.active ? (
                <button className="round crown" onClick={() => go("premium")} aria-label="Premium">
                  <svg width="22" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M3 6l5 5 4-7 4 7 5-5-2 11H5zM6 20h12" /></svg>
                </button>
              ) : null}
              {r !== "search" ? <button className="round" onClick={() => go("search")} aria-label="Search IPOs"><Ic as={Search} /></button> : null}
              {r === "home"
                ? <button className="round" onClick={() => go("alerts")} aria-label="Alerts"><Ic as={Bell} /></button>
                : <button className="round" onClick={() => go("tools")} aria-label="All tools"><Ic as={LayoutGrid} /></button>}
            </div>
          </div>
          {r === "ipos" ? (
            <Seg className="seg" label="IPO status" items={["Open", "Upcoming", "Closed", "Listed", "CC Score"]} value={route.status || 0}
              onChange={(i) => go({ name: "ipos", status: i }, { replace: true })} />
          ) : null}
        </header>
        {!online ? <div className="ccm-offline" role="status"><Ic as={WifiOff} /> You're offline · showing the last loaded data</div> : null}
        <main className="ccm-content" ref={contentRef} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
          <div className="ccm-ptr" style={{ height: pullPx }} aria-hidden="true"><span className={pullPx >= 55 ? "spin" : ""}><Ic as={RefreshCw} /></span></div>
          <div className="ccm-screen" key={r + (route.id || "") + (route.status ?? "")}>
            <Suspense fallback={<p>Loading…</p>}>{screen}</Suspense>
          </div>
        </main>
        <div className="ccm-tabs" role="navigation" aria-label="Main">
          {NAV.map(([k, icon, label]) => (
            <button key={k} className={selected === k ? "active" : ""} aria-current={selected === k ? "page" : undefined}
              onClick={() => (selected === k && root ? contentRef.current?.scrollTo({ top: 0, behavior: "smooth" }) : go(k))}>
              <span className="tabic"><Ic as={icon} /></span>{label}
            </button>
          ))}
        </div>
        {toastMsg ? <div className="ccm-toast" role="status">{toastMsg}</div> : null}
        {sheet?.kind === "unlock" ? <UnlockSheet onClose={() => setSheet(null)} /> : null}
        {sheet?.kind === "signin" ? <UnlockSheet signinOnly onClose={() => setSheet(null)} /> : null}
        {sheet?.kind === "custom" ? <Sheet title={sheet.title} onClose={() => setSheet(null)}>{sheet.body}</Sheet> : null}
      </div>
    </AppContext.Provider>
  );
}

/** Membership access (no purchase links in the app; see Google Play note). */
function UnlockSheet({ onClose, signinOnly = false }) {
  const { auth, premium, toast } = useAppCtx();
  const [busy, setBusy] = useState(false);
  const signedIn = auth.isLoggedIn;
  const signIn = async () => {
    setBusy(true);
    try { await auth.signInWithGoogle(); } catch (e) { if (e?.code !== "auth/popup-closed-by-user" && e?.code !== "auth/cancelled-popup-request") toast("Sign-in failed. Please try again."); }
    setBusy(false);
  };
  useEffect(() => { if (signinOnly && signedIn) onClose(); }, [signinOnly, signedIn, onClose]);
  if (signinOnly) {
    if (signedIn) return null;
    return (
      <Sheet title="Sign in" onClose={onClose}>
        <Note>Sign in with Google to use your journal, vault and membership on every device. It's the same account as calmcapital.space.</Note>
        <Btn icon={LogIn} onClick={signIn} disabled={busy}>{busy ? "Opening Google…" : "Sign in with Google"}</Btn>
        <Btn tone="light" onClick={onClose}>Not now</Btn>
      </Sheet>
    );
  }
  const recheck = async () => { setBusy(true); const s = await premium.refresh(); setBusy(false); toast(s?.active ? "Membership found" : "No active membership on this account"); if (s?.active) onClose(); };
  return (
    <Sheet title="Unlock CC Score" onClose={onClose}>
      <div className="row"><span className="tile mint"><Ic as={Lock} /></span><div className="grow"><h3>Calm Capital Premium</h3><p>CC Score, the 3-test breakdown, listing strength, score comparison, similar past IPOs and the full anchor book are for Premium members.</p></div></div>
      {!signedIn ? (
        <>
          <Note><b>Already a Calm Capital Premium member?</b> Sign in with the Google account you use on <b className="site">calmcapital.space</b> to unlock your membership.</Note>
          <Btn icon={LogIn} tone="green" onClick={signIn} disabled={busy}>{busy ? "Opening Google…" : "Sign in with Google"}</Btn>
        </>
      ) : premium.active ? (
        <Strip tone="ok">Your membership is active.</Strip>
      ) : (
        <>
          <Strip>Signed in as {auth.user?.email}. This account does not have an active membership. If your membership on <b className="site">calmcapital.space</b> is on a different Google account, sign out and sign in with that one.</Strip>
          <Btn icon={RefreshCw} tone="light" onClick={recheck} disabled={busy}>{busy ? "Checking…" : "Check membership again"}</Btn>
        </>
      )}
      <Btn tone="light" onClick={onClose}>Not now</Btn>
    </Sheet>
  );
}
function useAppCtx() { return React.useContext(AppContext); }
