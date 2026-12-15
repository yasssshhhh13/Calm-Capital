# Calm Capital (`calmcapital.space`) — Complete Project Handover

**Package Name:** `ipo-intelligence-dashboard` (`v1.0.0`, ESM `"type": "module"`)  
**Production Domain:** `https://calmcapital.space`  
**Hosting & Deployment:** Vercel (Frontend SPA + Serverless Functions in `api/`) + GitHub Actions (Hourly Data Pipeline)  
**Purpose of This Document:** Complete technical, architectural, data-pipeline, API, and operational handover so Claude can immediately understand, maintain, debug, and extend the entire Calm Capital platform.

---

## 1. Executive Summary & Product Scope

Calm Capital is a **dual-market financial intelligence platform** built as a React + Vite Single Page Application (SPA) with Vercel serverless APIs and an automated hourly GitHub Actions scraping/reconciliation pipeline:

1. **Indian IPO Intelligence Suite**
   - Tracks **Mainboard** and **SME** IPOs across 4 lifecycle states: `Upcoming`, `Open`, `Closed`, `Listed`.
   - Live **Grey Market Premium (GMP)**, estimated listing price/gain, subscription figures (QIB, NII/HNI, Retail, Total), company financials (Revenue, PAT, EBITDA, Net Worth, Debt, ROE, EPS, P/E), and SEBI DRHP/RHP filing links.
   - **CalmCapital Score**: Proprietary 3-parameter quantitative rating (0–100%).
   - **Automated Multi-PAN Allotment Checker**: Zero-captcha live verification against 4 Indian IPO registrars (MUFG/Link Intime, KFin Technologies, Maashitla Securities, Bigshare Services) with a **Family PAN Vault** synced to the user's Google account.
   - **IPO Tools**: Profit & lot-size calculator, side-by-side IPO comparison (`/compare`), Watchlist, and an **AI Research Assistant** powered by Anthropic Claude (`/api/chat`).

2. **Institutional Forex Desk (`/forex`)**
   - **Economic News Calendar (`ForexNewsTab`)**: Live high/medium/low-impact macroeconomic events (Forex Factory feed proxied via `/api/forex-calendar` with `public/forex-news.json` fallback).
   - **Position & Profit Calculator (`ForexCalculatorTab`)**: Multi-asset calculator (G10 Majors, Crosses, Metals, Energy, Indices, Emerging FX, Crypto) with live 15s-cached rates from `open.er-api.com` and CoinGecko/Binance (`src/services/forexLiveRates.js`).
   - **Prop Firm Risk Calculator (`PropFirmRiskCalculator`)**: Presets from `$5K` to `$200K` accounts for drawdown/R:R discipline.
   - **Discipline Trading Journal (`ForexJournalTab`)**: Google-authenticated cloud-synced trade journal stored in Google Cloud Firestore (`forex_journals/{userKey}`) with `localStorage` offline cache and 20s polling sync.

---

## 2. Tech Stack & Dependencies (`package.json`)

- **Frontend:** React `18.3.1`, React DOM `18.3.1`, Vite `5.4.11` (`@vitejs/plugin-react`), Tailwind CSS `3.4.15`, PostCSS `8.4.49`, Autoprefixer `10.4.20`
- **Charts & Icons & 3D:** Recharts `2.15.4`, Lucide React `0.383.0`, Three.js `0.187.0`
- **Auth & Cloud Data:** Firebase `11.10.0` (Google Auth + Firestore REST API), `@supabase/supabase-js` `2.115.0` (supported in `api/auth.js`), Upstash/Vercel KV REST API
- **Email:** Nodemailer `10.6.0` (+ optional Resend API in `api/send-welcome-email.js`)
- **Scraping, PDF Extraction & QA:** Playwright `1.48.0` (Chromium), Python `3.10` + `pdfplumber` (in GitHub Actions for SEBI DRHP PDFs)

---

## 3. Repository Structure & File Map

### Root Configuration
- `package.json` — Scripts and dependencies.
- `index.html` — Root HTML shell, meta/OG tags pointing to `https://calmcapital.space/`, favicons, `Plus Jakarta Sans` Google Font, mounts `/src/main.jsx`.
- `vite.config.js` — Vite config with custom dev middleware for `/api/refresh` (triggers `scripts/scrape-ipo-data.mjs`) and `/api/check-allotment` (runs `api/check-allotment.js` locally), plus manual Rollup chunks (`vendor`, `recharts`, `icons`).
- `vercel.json` — SPA rewrite (`"/((?!api/).*)" -> "/index.html"`), `trailingSlash: false`, `no-cache` headers for `/live-data.json`, 1h cache for `/sitemap.xml`.
- `tailwind.config.js` / `postcss.config.js` — Tailwind & PostCSS setup.
- `.env.example` — Environment variable template.
- `README.md` — Deployment, GA4, SEO, and secrets guide.

### Frontend (`src/`)
- `src/main.jsx` — Entry point; cleans legacy non-Google auth keys from `localStorage`, initializes GA4 (`initAnalytics()`), hides `#seo-content`, wraps `<App />` in `GlobalErrorBoundary` and `<AuthProvider>`.
- `src/App.jsx` (~10,691 lines) — Core SPA: navigation, sidebar, theme toggle (dark/light), search, `CalmCapitalScore`, all IPO tabs (`overview`, `score`, `open`, `upcoming`, `closed`, `listed`, `gmp`, `subscriptions`, `allotment`, `financials`, `docs`, `calculator`, `compare`, `watchlist`, `demat`), legal/info pages (`about`, `privacy`, `terms`, `disclaimer`), IPO detail modal, Family PAN manager modal, and AI Assistant chat drawer.
- `src/auth.jsx` — `AuthProvider` & `useAuth()` hook. Strictly enforces Google/Gmail authentication (`calmcapital_user_session`), syncs Family PAN Vault & allotments with `/api/auth`, and triggers the 1-time welcome email via `/api/send-welcome-email`.
- `src/firebase.js` — Initializes Firebase Auth (`GoogleAuthProvider` with `signInWithPopup`) and provides Firestore REST API helpers (`saveUserForexJournal`, `loadUserForexJournal`, `subscribeUserForexJournal` with 20s polling).
- `src/seo.js` — Shared by the SPA and `scripts/generate-seo.mjs`. Defines `TAB_PATHS`, `PATH_TO_TAB`, `SECTION_META`, `parseLocation`, `ipoPath`, `applyIpoSeo`, `applyTabSeo`, `buildIpoFaqs`, `similarIpos`, `displayIpoName`.
- `src/analytics.js` — Privacy-safe GA4 wrapper (`initAnalytics`, `trackPageView`, `trackTabView`, `trackEvent`). Strips query strings/hashes so no user-entered text/PII is sent.
- `src/services/forexLiveRates.js` — Multi-source live FX/Gold/Crypto rate fetcher (`open.er-api.com` + CoinGecko/Binance) with 15s in-memory cache and baseline fallbacks.
- `src/components/AuthModal.jsx` — Google 1-click sign-in modal with fallback direct Gmail entry if `auth/unauthorized-domain` occurs.
- `src/components/CalmDualGateway3D.jsx` — Top dual-gateway hero switcher (IPO Suite vs Forex Hub) with 3D mouse-tilt effect on desktop and live FX preview.
- `src/components/AutoPauseVideo.jsx` — IntersectionObserver-based video player for `/videos/hero-market.mp4`.
- `src/components/3d/index.js` — Exports `IpoSpatial3DDeck` and `Card3DTilt`.
- `src/components/animations/CalmIpoBullBackdrop.jsx` & `CalmForexGlobeBackdrop.jsx` — GPU-friendly SVG/CSS animated backdrops.
- `src/components/forex/` — `ForexSection.jsx`, `ForexNewsTab.jsx`, `ForexJournalTab.jsx`, `ForexCalculatorTab.jsx`, `PropFirmRiskCalculator.jsx`, `CalmForex3DStage.jsx`, `TradingViewTickerTape.jsx`.

### Serverless APIs (`api/`)
- `api/chat.js` — `POST /api/chat`: Proxies to `https://api.anthropic.com/v1/messages` using server-only `ANTHROPIC_API_KEY`. Model: `claude-sonnet-5`, `max_tokens` capped at `2000`, `messages` capped at `24` (4,000 chars each), `system` capped at `20,000` chars. Sanitizes errors to prevent credential leaks.
- `api/check-allotment.js` — Automated multi-PAN live allotment checker supporting:
  1. **MUFG / Link Intime India** (AES-128 token, ASP.NET `SearchOnPan`, zero captcha)
  2. **KFin Technologies** (AWS API Gateway, zero captcha)
  3. **Maashitla Securities** (Open REST API, zero captcha)
  4. **Bigshare Services** (ASP.NET direct verification, zero captcha)
  - Uses local cached company lists (`api/kfintech-ipos.json`, `api/linkintime-ipos.json`, `api/bigshare-ipos.json`, `api/maashitla-ipos.json`) with 5-minute TTL.
  - Returns per-PAN status: `Allotted`, `Not Allotted`, `Not Applied` ("Did Not Apply"), `Not Announced`, or `Not Checked`.
- `api/auth.js` — Cloud user & Family PAN Vault sync (`signup`, `signin`, `get`, `sync`). Uses Upstash/Vercel KV (`cc:user:{key}`) with fallback to in-memory `Map` and `.accounts-vault.json`.
- `api/send-welcome-email.js` & `api/templates/welcomeEmail.js` — Sends a strictly 1-time institutional welcome email per user via SMTP (Nodemailer) or Resend (`RESEND_API_KEY`), deduplicated in KV (`cc:welcome:{email}`). Supports `?preview=true` for browser preview.
- `api/forex-calendar.js` — `GET /api/forex-calendar`: CORS-free edge proxy to `https://nfs.faireconomy.media/ff_calendar_thisweek.json` (30m edge cache, `stale-while-revalidate=86400`), falling back to `public/forex-news.json`.

### Data Files (`public/`)
- `public/ipos.json` (~42,000+ lines) — Master array of all IPOs (baseline metadata, financials, DRHP/RHP links, strengths/risks, dates, prices, lot sizes).
- `public/live-data.json` (~15,800+ lines) — Hourly-updated overlay keyed by `ipo.id` containing live `gmp`, `priceMax`, `estListing`, `sub`, `status`, `updatedAt`, and per-field `verification` metadata.
- `public/forex-news.json` — Cached weekly Forex Factory economic calendar JSON.
- `public/sitemap.xml` & `public/robots.txt` — Generated by `scripts/generate-seo.mjs`.
- `public/videos/hero-market.mp4` & `hero-market-poster.jpg`, `og-image.png`, `favicon-16.png`, `favicon-32.png`, `apple-touch-icon.png`.

### Scripts & Automation (`scripts/` & `.github/workflows/`)
- `.github/workflows/update-ipo-data.yml` — Runs **every hour** (`0 * * * *` UTC) and on `workflow_dispatch`:
  1. `node scripts/sync-registrar-ipos.mjs` — Refreshes registrar IPO lists (`api/kfintech-ipos.json`, etc.).
  2. `node scripts/scrape-ipo-data.mjs` — Playwright + multi-source scraper (InvestorGain, Chittorgarh, NSE, BSE, SEBI) + 2-source reconciliation.
  3. `node scripts/discover-new-ipos.mjs` — Discovers newly filed/announced IPOs and merges into `public/ipos.json`.
  4. `python scripts/extract-drhp-financials.py` — Downloads SEBI DRHP/abridged PDFs (`pdfplumber`) to extract financial tables.
  5. `node scripts/sanitize-and-sync.mjs` — Runs `fix-upcoming-issue-sizes.mjs`, enforces IST status state machine, strips `listedAt`/`currentPrice` on non-listed IPOs, cleans corrupt name suffixes (`ALLOTTED`, `DRHP`, etc.), and ensures `priceMax + gmp = estListing`.
  6. `node scripts/sync-forex-news.mjs` — Updates `public/forex-news.json`.
  7. `node scripts/monthly-system-audit.mjs` — Automated QA gate (verifies JSON schemas, unique IDs, allowed statuses, chronology, price bands, GMP math).
  8. Auto-commits & pushes changes to `main` (which triggers Vercel auto-deploy).
- Other scripts:
  - `scripts/reconcile.mjs` — **2-source consensus rule** for `GATED_FIELDS` (`priceMin`, `priceMax`, `lot`, `issueSize`, `freshIssue`, `ofs`, `faceValue`, `open`, `close`, `allotment`, `listing`). Source priority: `nse`/`bse` (3) > `chittorgarh` (2) > `investorgain` (1).
  - `scripts/generate-seo.mjs` — Writes `public/sitemap.xml`, `public/robots.txt`, and (with `--dist`) prerendered HTML shells into `dist/ipo/<id>/index.html` and section paths.
  - `scripts/validate-drhp.mjs` — Audits DRHP URLs via Playwright/HEAD requests (skips in Vercel build env).
  - `scripts/migrate-to-json.js` — Legacy migration utility.

---

## 4. Core Business Logic & Rules (Do Not Break)

1. **2-Source Consensus Rule (`scripts/reconcile.mjs`)**:
   - Never overwrite or trust a single-source hard fact (`priceMin`, `priceMax`, `lot`, `issueSize`, `freshIssue`, `ofs`, `faceValue`, `open`, `close`, `allotment`, `listing`) unless at least **2 independent sources** agree (within 1% / ₹0.5 Cr tolerance for Cr amounts, exact for dates/prices/lots).
2. **IST Status State Machine (`scripts/sanitize-and-sync.mjs` & `src/App.jsx`)**:
   - `Upcoming`: `today < open (00:00 IST)` or no `open` date.
   - `Open`: `open <= today < close (16:50 IST)`.
   - `Closed`: `close (16:50 IST) <= today < listing (10:00 IST)`.
   - `Listed`: `today >= listing (10:00 IST)` or `listedAt != null` or `currentPrice != null`.
   - Non-listed IPOs must **never** retain stale `listedAt` or `currentPrice`.
3. **CalmCapital Score (`calculateCalmCapitalScore` in `src/App.jsx`)**:
   - **Param 1 (33.33%):** `gmpPct >= 20%` (`gmp / priceMax * 100`).
   - **Param 2 (33.33%):** `PAT > 0` AND (`ROE >= 12%` OR `PAT Margin >= 8%`) AND (`P/E > 0 && P/E <= 45x` if P/E is known).
   - **Param 3 (33.33%):** `QIB Subscription >= 50x`.
   - Marked **Provisional** until `status` is `Closed`/`Listed`, `sub.qib > 0`, or past `15:00 IST` on close date.

---

## 5. Environment Variables & Secrets

| Variable | Scope | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | **Server-only (Vercel)** | Used by `api/chat.js` to call Anthropic Messages API. Never prefix with `VITE_`. |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | **Server-only (Vercel)** | Upstash/Vercel KV Redis for `api/auth.js` and `api/send-welcome-email.js` (also checks `UPSTASH_REDIS_REST_*` and `STORAGE_*`). |
| `AUTH_SALT` | **Server-only (Vercel)** | Optional HMAC salt for `api/auth.js`. |
| `RESEND_API_KEY` / SMTP env vars | **Server-only (Vercel)** | Used by `api/send-welcome-email.js` for sending welcome emails. |
| `VITE_SITE_URL` | Client / Build | Public origin (`https://calmcapital.space`) for canonical URLs, OG tags, and sitemap. |
| `VITE_GA_MEASUREMENT_ID` | Client / Build | GA4 ID (falls back to `G-6S0W1ME2NT` in `src/analytics.js`). |
| `VITE_FIREBASE_*` | Client / Build | `API_KEY`, `AUTH_DOMAIN`, `PROJECT_ID`, `STORAGE_BUCKET`, `MESSAGING_SENDER_ID`, `APP_ID` (defaults configured for `calmcapital-b6c7b` in `src/firebase.js`). |

---

## 6. Common Commands

```bash
npm run dev            # Start Vite dev server (includes /api/refresh & /api/check-allotment middleware)
npm run build          # Production build + SEO prerender shells & sitemap (vite build && node scripts/generate-seo.mjs --dist)
npm run preview        # Preview production dist/ locally
npm run scrape:ipo     # Run multi-source IPO scraper
npm run discover:ipos  # Discover new IPOs
npm run sanitize       # Sanitize & sync ipos.json and live-data.json
npm run audit          # Run QA audit suite (scripts/monthly-system-audit.mjs)
npm run seo:generate   # Regenerate public/sitemap.xml & public/robots.txt
```

---

## 7. Known Technical Debt & Next-Step Recommendations for Claude

1. **`src/App.jsx` Monolith (10,691 lines):** Most IPO UI tabs, modals, helpers, and legal pages live in `src/App.jsx`. Splitting tabs/modals into `src/components/ipo/*` and `src/utils/ipo.js` will dramatically improve maintainability and token efficiency.
2. **Anthropic Model ID in `api/chat.js`:** Currently hardcoded to `"claude-sonnet-5"` on line 75 — verify/update to the desired Anthropic model ID if needed.
3. **Large Static JSONs (`public/ipos.json` ~42k lines, `public/live-data.json` ~15.8k lines):** Consider archiving older listed IPOs or splitting historical vs. active IPOs if initial client fetch size grows too large.
4. **Firebase Authorized Domains:** `AuthModal.jsx` has a fallback direct-Gmail form if `calmcapital.space` hits `auth/unauthorized-domain`; ensure `calmcapital.space` and `www.calmcapital.space` are whitelisted in Firebase Console → Authentication → Settings → Authorized domains.
5. **Security / Auth Hardening:** `api/auth.js` and Firestore REST calls in `src/firebase.js` currently trust client-supplied identifiers without verifying Firebase ID tokens server-side; adding Firebase ID token verification is recommended before storing sensitive user data.
