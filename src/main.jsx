import React, { Component, Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./index.css";
import { initAnalytics } from "./analytics.js";
import { AuthProvider } from "./auth.jsx";
import { PremiumProvider } from "./premium.jsx";
import { isAppPath } from "./mobile-app/navigation/router.js";
import { isStaleBuildError, reloadForNewVersion, hardReload, startVersionWatch } from "./staleBuild.js";
startVersionWatch();

// Android app interface (TWA) lives under /app/. Every other path renders the
// website exactly as before; the app code is only downloaded on /app/.
const IS_APP = isAppPath(window.location.pathname);
const MobileApp = lazy(() => import("./mobile-app/MobileApp.jsx"));

// Wipe legacy non-Google local storage authentication keys
try {
  localStorage.removeItem("calmcapital_accounts");
  const rawSession = localStorage.getItem("calmcapital_user_session");
  if (rawSession) {
    try {
      const parsed = JSON.parse(rawSession);
      if (!parsed || parsed.authProvider !== "google" || !parsed.email) {
        localStorage.removeItem("calmcapital_user_session");
      }
    } catch {
      localStorage.removeItem("calmcapital_user_session");
    }
  }
} catch { /* ignore */ }

try {
  initAnalytics();
} catch (e) {
  console.warn("Analytics init skipped:", e);
}

class GlobalErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("[GlobalErrorBoundary] App crashed:", error, errorInfo);
    // Site was updated while this tab was open: load the new version.
    if (isStaleBuildError(error)) reloadForNewVersion();
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          height: "100vh",
          width: "100vw",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "var(--dm-sidebar)",
          color: "#e2e8f0",
          fontFamily: "'Inter', system-ui, sans-serif",
          padding: "24px",
          textAlign: "center"
        }}>
          <div style={{
            maxWidth: "480px",
            width: "100%",
            backgroundColor: "rgb(var(--cc-panel))",
            border: "1px solid #2D4056",
            borderRadius: "24px",
            padding: "32px",
            boxShadow: "0 20px 40px rgba(0,0,0,0.5)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "16px"
          }}>
            <div style={{
              width: "56px",
              height: "56px",
              borderRadius: "16px",
              backgroundColor: "rgba(28,155,218,0.15)",
              color: "#1C9BDA",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "24px",
              fontWeight: "bold"
            }}>
              CC
            </div>
            <h2 style={{ fontSize: "20px", fontWeight: 800, margin: 0, color: "#ffffff" }}>
              Calm Capital
            </h2>
            <p style={{ fontSize: "13px", color: "#8EA1B7", margin: 0, lineHeight: 1.6 }}>
              {isStaleBuildError(this.state.error)
                ? "Calm Capital was just updated. Loading the latest version…"
                : "Something went wrong displaying this page. Reloading usually fixes it — your saved data is kept."}
            </p>
            {this.state.error && !isStaleBuildError(this.state.error) && (
              <pre style={{
                fontSize: "11px",
                color: "#f87171",
                backgroundColor: "rgba(239, 68, 68, 0.1)",
                padding: "10px 14px",
                borderRadius: "10px",
                maxWidth: "100%",
                overflowX: "auto",
                textAlign: "left",
                whiteSpace: "pre-wrap",
                margin: "4px 0"
              }}>
                {this.state.error.toString()}
              </pre>
            )}
            <button
              onClick={() => {
                // Never clear storage here: it holds the user's sign-in and
                // journal trades that may not have reached the cloud yet.
                // Only forget the last-open section, so a section that keeps
                // crashing isn't restored straight back after the reload.
                try { localStorage.removeItem("calmcapital-tab"); } catch { /* ignore */ }
                hardReload();
              }}
              style={{
                marginTop: "8px",
                padding: "12px 24px",
                borderRadius: "12px",
                backgroundColor: "#1C9BDA",
                color: "#ffffff",
                fontWeight: 700,
                fontSize: "13px",
                border: "none",
                cursor: "pointer",
                boxShadow: "0 4px 14px rgba(28,155,218,0.3)"
              }}
            >
              Reload Platform
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootEl = document.getElementById("root");
if (rootEl) {
  const seoContent = document.getElementById("seo-content");
  if (seoContent) {
    seoContent.setAttribute("hidden", "");
    seoContent.style.display = "none";
  }

  try {
    ReactDOM.createRoot(rootEl).render(
      <GlobalErrorBoundary>
        <AuthProvider>
          <PremiumProvider>
            {IS_APP ? <Suspense fallback={null}><MobileApp /></Suspense> : <App />}
          </PremiumProvider>
        </AuthProvider>
      </GlobalErrorBoundary>
    );
  } catch (err) {
    console.error("Fatal React render error:", err);
  }
}
