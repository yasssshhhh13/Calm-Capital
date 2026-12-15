# Calm Capital — Project Handover (state as of 13 Dec 2026)

> **Purpose.** If the owner's laptop is lost, this file plus the GitHub repo is
> enough for a new Claude session (or developer) to understand, restore and keep
> running the whole project. Paste or attach this file at the start of a new
> session and say: *"This is my project, continue from here."*
>
> **No secrets are written here.** Only the *names* of keys and where they live.

---

## 1. What the project is

**calmcapital.space** is a free website with two parts:

1. **Indian IPOs:** every current Mainboard and SME IPO, with:
   - dates, price band, lot size and issue size;
   - **Market Demand** (the expected listing premium; never call it "GMP" in the UI);
   - subscription status by category and the allotment timeline;
   - financials taken from the offer documents (DRHP/RHP);
   - the **CalmCapital Score**;
   - a profit calculator and side-by-side compare;
   - a watchlist;
   - the **one-click multi-PAN allotment checker**, the main differentiator. In the owner's test on 8 Dec 2026 it was much faster than ipowiz, ipoplus and narada.
2. **Forex desk (`/forex`):**
   - an economic news calendar;
   - a trading journal synced across devices via Google login, with analytics;
   - position, profit and prop-firm risk calculators.

Sign-in is Google only. Users can save family PANs (the "Family PAN vault") and keep their journal in the cloud.

---

## 2. Where everything lives (accounts and services)

| Thing | Where |
|---|---|
| **Source code** | GitHub `yasssshhhh13/Calm-Capital`, branch `main` (the repo is public) |
| **Hosting** | Vercel, which auto-deploys every push to `main` (about 1 minute) |
| **Domain** | `calmcapital.space` (and `www.`), pointed at Vercel |
| **Auth + journal DB** | Firebase project `calmcapital-b6c7b`: Google sign-in, and Firestore collection `forex_journals` |
| **PAN vault + rate limits** | Upstash / Vercel KV (Redis), connected in Vercel |
| **Data refresh bot** | GitHub Actions workflow `.github/workflows/update-ipo-data.yml` (every 30 min) |
| **Analytics** | Google Analytics 4, ID `G-6S0W1ME2NT` |
| **Google Search Console** | URL-prefix property `https://calmcapital.space/`, verified by the file `public/google4d557d20b09e1415.html` (**never delete**). Sitemap submitted 9 Dec 2026 (46 pages). |
| **IndexNow** (Bing, Yandex and others) | Key file `public/21cb12b08fd36fa07c50e7671f1d6190.txt` (**never delete**) |
| **Welcome emails** | Resend API or SMTP, configured by env vars in Vercel |

The owner logs in to GitHub, Vercel, Firebase, GA and Search Console with their own Google account. A new laptop only needs those logins.

---

## 3. Restoring on a new laptop

```bash
# 1. Install: Git, Node.js 20+ (used 24.x), and optionally Python 3.10+ (financials step only)
git clone https://github.com/yasssshhhh13/Calm-Capital.git ipo-dashboard
cd ipo-dashboard
npm install
npx playwright install chromium          # needed by the scraper scripts and tests
pip install pdfplumber                   # only for scripts/financials (Python parser)

# 2. Optional local overrides: create .env.local (see section 9 for names)
#    The site runs without it: Firebase/GA defaults are built into the code.

npm run dev        # http://localhost:5173
npm run build      # production build + SEO pages + sitemap (dist/)
npm run preview    # serve dist/ locally
npm run audit      # same quality gate the bot runs
```

**Deploying = pushing to `main`.** There is no other deploy step. To ship a change: build → test → `git push origin main` → Vercel deploys.

### Files that existed only on the old laptop (not in GitHub)

| File | Matters? |
|---|---|
| `.env.local` | Small. Holds the Firebase web config (same values as the code defaults), `VITE_FIREBASE_MEASUREMENT_ID`, `RESEND_API_KEY` and `EMAIL_FROM`. Production uses Vercel's env vars, so nothing breaks; copy them from Vercel if needed locally. |
| `.accounts-vault.json` | No. An old local-dev fallback store for `api/auth.js`, from Sept 2026. |
| `.cache/offer-docs/` (about 100 MB) | No. Downloaded offer-document PDFs; rebuilt automatically. |
| `scratch/` | No. Old Nov 2026 design experiments and screenshots. |
| `debug.log`, `dist/`, `node_modules/`, `__pycache__/` | No. Regenerated. |
| `CLAUDE_HANDOVER.md` | No. An **outdated** older handover (it still mentions hourly runs, the AI chat and "GMP"). This file replaces it. |

The separate demo forex trading bot (`Downloads/forex`) is **not** part of this project. The owner does not want it maintained.

---

## 4. Tech stack

- **Frontend:** React 18, Vite 5, Tailwind 3 (semantic tokens `bg-panel`, `bg-canvas`, `text-ink`, `text-muted`, `border-line`, `brand`, `--cc-*` CSS vars, a graphite dark mode), lucide-react icons, recharts (lazy-loaded only).
- **Backend:** Vercel serverless functions in `api/` (Node, ESM). `jose` verifies Firebase ID tokens.
- **Auth/DB:** Firebase Auth (Google), with Firestore accessed through the REST API and an ID token.
- **Scraping/QA:** Playwright (Chromium), Node scripts, and a Python `pdfplumber` parser for offer-document tables.
- `package.json` name: `ipo-intelligence-dashboard`, `"type": "module"`.

---

## 5. File map (what is where)

### Root
- `index.html`: HTML shell, meta/OG tags; the title is "Calm Capital — IPO Market Demand, Allotment Status & Forex Desk".
- `vite.config.js`: dev middleware for `/api/*`, and `manualChunks` with the vendor chunks `react`, `icons` and `charts` (recharts stays out of the startup bundle).
- `vercel.json`:
  - redirects `/gmp` and `/live-gmp` → `/market-demand`, and `/ipo/oravel-stays-udrhp-i` → `/ipo/oyo`;
  - SPA rewrite `/((?!api/|assets/).*)` → `/index.html` (real files such as sitemap.xml are served first);
  - cache headers.
- `firestore.rules` + `firebase.json`: Firestore security rules (each user reads/writes only their own journal; everything else is closed).
- `tailwind.config.js`, `postcss.config.js`, `.env.example`, `README.md` (short version of the rules).

### `src/` (the website)
- `App.jsx` (about 10,200 lines, monolith): all IPO pages and tabs, the IPO card and detail page, the score page, Market Demand, allotment, compare, calculator, the watchlist, legal pages, sidebar/header, the PAN manager modal.
  - Key pieces: `IPOCard` (rich card with icons, a timeline and the Est. profit/loss per lot strip), `GMPTab` (the Market Demand page), `CalmCapitalScoreSection` / `ScoreRing` / `ScoreParams`, `AllotmentTab` (with the visible FAQ), `CompareTab`.
- `main.jsx`: entry; `GlobalErrorBoundary` (reloads on stale-chunk errors; never clears localStorage).
- `seo.js`: shared by the browser and `scripts/generate-seo.mjs`:
  - routes `TAB_PATHS`;
  - page titles `SECTION_META`;
  - `isIpoVisible` (display window), `isInAllotmentWindow`, `supportsMultiPanCheck`;
  - `ALLOTMENT_FAQS`;
  - the JSON-LD builders, `SITEMAP_SECTION_PATHS`.
- `auth.jsx`: `AuthProvider`/`useAuth`: Google sign-in, the PAN vault sync with `/api/auth`, and the welcome email.
- `firebase.js`: Firebase init, and Firestore REST helpers for the journal (always reads env as `import.meta.env.VITE_X`).
- `analytics.js`: GA4; the script loads only after 2.5 s without scrolling; only paths are sent, never user text.
- `staleBuild.js`: recovers from "Importing a module script failed" after a deploy (hard reload at most 2 times per 2 min). `forexNewsPrefetch.js` prefetches news data.
- `services/forexLiveRates.js`: live FX/crypto rates (only real fetched values).
- `components/`:
  - `AuthModal.jsx`, `CalmDualGateway3D.jsx` (the IPO/Forex hero switcher);
  - `AutoPauseVideo.jsx`: a video loads only when visible and plays only after scrolling stops;
  - `charts/AllocationDonut.jsx` (lazy), `ipo/DocFinancials.jsx`, `ui/ResponsiveModal.jsx`, `3d/Card3DTilt.jsx`, `animations/*`;
  - `forex/`: `ForexSection` (lazy-loaded), `ForexNewsTab`, `ForexJournalTab`, `JournalAnalytics` + `journalAnalytics.js` (pure functions), `journalSync.js` (merge-based local + cloud sync), `ForexCalculatorTab`, `PropFirmRiskCalculator`, `CalmForex3DStage`, `TradingViewTickerTape`.

### `api/` (serverless, on Vercel)
- `check-allotment.js`: the multi-PAN allotment check against **MUFG Intime (Link Intime), KFin, Bigshare, Maashitla**.
  - No captcha.
  - Rate-limited: 30 requests and 200 PANs per IP per 10 min, max 25 PANs per request.
  - Uses the cached company lists `api/*-ipos.json`, which the bot updates.
- `auth.js`: Family PAN vault get/sync. **Requires a Firebase ID token**; the vault key comes from the verified email. Stored in KV `cc:user:eml_<email>`.
- `send-welcome-email.js` + `templates/welcomeEmail.js`: a one-time welcome email, only to the token's own email.
- `refresh.js`: POST-only nudge that triggers the data workflow (max 1 per 15 min; uses `GITHUB_PAT`).
- `forex-calendar.js`: Forex Factory calendar proxy with edge cache, falling back to `public/forex-news.json`.
- `_lib/verifyFirebaseToken.js`, `_lib/rateLimit.js` (KV, with an in-memory fallback).

### `public/` (data and static files)
- `ipos.json`: master list of all IPOs (full history; the site only *shows* the display window).
- `live-data.json`: live overlay (Market Demand, subscription, status).
- `financials.json`: financials per IPO taken from the DRHP/RHP. `forex-news.json`: calendar cache.
- `sitemap.xml`, `robots.txt`: generated. `videos/*.mp4` + posters, logo, favicons, `og-image.png`.
- The Search Console and IndexNow verification files (see section 2).

### `scripts/` (data pipeline)
- `sync-registrar-ipos.mjs`: refreshes the registrars' IPO lists (`api/*-ipos.json`).
- `scrape-ipo-data.mjs` + `sources/` (`nse`, `bse`, `chittorgarh`, `investorgain`, `sebi`) + `reconcile.mjs`: scraping with a **2-source agreement rule** for hard facts.
- `discover-new-ipos.mjs`: adds new IPOs from SEBI filings.
  - Matches existing IPOs by name **and by `legalName`**, so OYO = Oravel Stays Limited.
  - Strips "UDRHP" from IDs.
- `sync-visible-facts.mjs` + `sources/chittorgarh-facts.mjs`: re-checks every visible IPO against its offer document:
  - shares × price ≈ issue size, and fresh issue + OFS = total;
  - dates in order;
  - fills about/strengths/sector from the RHP text;
  - status "sourced".
- `sync-allotment-basis.mjs`: once the registrar's **Basis of Allotment** is published, stores real per-category applications and allottees (from Chittorgarh's subscription page) as `ipo.allotmentBasis`. The site's allotment chance = allottees ÷ applications.
- `sanitize-and-sync.mjs`: sets status from IST dates, self-heals inverted price bands and dates, runs `fix-upcoming-issue-sizes.mjs` (fills draft-stage values only).
- `financials/`: `update-visible.mjs`, `find-mainboard-docs.mjs` / `find-sme-docs.mjs` (find the SEBI/exchange documents), `parse_summary_table.py`, `build-financials.mjs`.
- `monthly-system-audit.mjs`: **quality gate** (currently 46 tests); emits `::error` annotations.
- `indexnow-ping.mjs`: fingerprints every sitemap page, pings IndexNow with the changed URLs, and writes `data/seo/page-state.json` (used for sitemap `<lastmod>`).
- `generate-seo.mjs`: sitemap, robots, and the prerendered HTML shells (`dist/ipo/<id>/index.html` + section pages) with meta + JSON-LD.
- `sync-forex-news.mjs`; `lib/` (dates, matching, financial helpers).

### `data/`
- `financials/`: the offer-document index (`doc-index-mainboard.json`, …) and extracted data.
- `seo/page-state.json`: the per-page fingerprint and "last changed" date.

---

## 6. The automatic data pipeline (every 30 minutes)

Workflow: `.github/workflows/update-ipo-data.yml`.

- **Triggers:**
  - a self-chain: each run queues the next one 30 min after it started, via `workflow_dispatch` and `GITHUB_TOKEN` (`actions: write`);
  - a backup cron `7,37 * * * *`;
  - a push to the workflow file;
  - manual runs.
- **Guard job:** skips the run if another run is genuinely active.
  - Any run unfinished for **more than 70 minutes** is treated as dead, cancelled and ignored.
  - Added 9 Dec 2026 after a run stuck "queued" on GitHub silently froze all refreshes for about 1.5 days.
  - Skipped runs count as success, so there are no failure emails.
- **Steps:**
  1. `npm ci`, Playwright, Python + pdfplumber.
  2. Refresh sources: registrar lists → scrape → discover new IPOs → forex calendar → visible-facts check. Each step is best-effort: if one fails, the old data is kept with a warning.
  3. `sanitize-and-sync.mjs` (must succeed).
  4. Offer-document financials (best-effort).
  5. Audit gate (`monthly-system-audit.mjs`; a failure fails the run).
  6. `indexnow-ping.mjs` (never fails the run).
  7. Commit the data files (`public/*.json`, `api/*-ipos.json`, `data/financials/`, `data/seo/`) and push, with rebase-retry. A failed push is only a notice.
  8. Queue the next run.
- Checkout always uses `ref: main`.
- **If the site data looks stale:** first look at GitHub → Actions for a run stuck in "queued", then for red runs. Public annotations are readable without a login via `api.github.com/repos/yasssshhhh13/Calm-Capital/actions/runs/<id>/jobs` → `check_run_url` + `/annotations`.

---

## 7. Product rules (agreed with the owner — do not break)

1. **Never show "GMP" or "grey market"** in the UI or in page titles. Call it **Market Demand**; the route is `/market-demand`.
2. **Every number must be real and correct.**
   - Use offer-document (RHP/DRHP) values; no placeholders, estimates or invented history.
   - Nothing is labelled "live" or "verified" unless it truly is.
   - The fake price ticker, the fake "verified" badges and the DRHP override table were removed.
3. **Display window** (`isIpoVisible` in `seo.js`):
   - Upcoming: only if it opens within 30 days;
   - Open and Closed: always;
   - Listed: for 7 days after listing.
4. **CalmCapital Score** (3 equal tests, 33.3% each):
   - Market Demand ≥ 20% above the top of the price band;
   - profitable, with ROE ≥ 12% or margin ≥ 8%, and P/E ≤ 45×;
   - QIB subscription ≥ 50×.
   - The score stays *Provisional* until QIB bids are in (last offer day, 3:00 PM IST).
   - Tiers: Strong ≥ 80, Moderate 50–79, High risk < 50.
5. **Design:** premium and broker-grade (references: TradingView, Kite/Groww, IBKR, Edgewonk).
   - The owner wants **rich cards with icons**; minimal cards read as "blank".
   - Status colours: Open = green, Upcoming = orange, Closed = sky blue.
   - IPO cards show **Est. profit / loss per lot**, which users love. Keep it, and make it fit both laptop and mobile.
6. **Ship workflow:** build → screenshot/test (desktop + mobile, light + dark) → push straight to `main`. The owner wants changes live, not in previews.
7. **Privacy:** never send user data (emails, PANs, search text) to third parties. GA gets only page paths.
8. **Allotment chances** (Subscriptions page and Compare) are application-wise ("N× apps", "1 in N"), via `allotmentChance()` in `App.jsx`:
   - after the basis of allotment: the official "1 in N" (applications ÷ allottees), plus "X of Y applicants got shares";
   - during bidding: an estimate = shares subscribed × `APP_FACTOR` (Mainboard Retail 0.82, sNII 0.96, bNII 0.20; SME Retail 1.0, sNII 0.96, bNII 0.37), always shown with "≈" and an amber **Est.** badge. The factors were calibrated on 75 official basis-of-allotment tables (Aug–Dec 2026); the median back-test error is about 1–2% for Retail and sNII;
   - under 1× subscribed: "Everyone gets shares".
   - Never show an estimate without the "Est." label, and never store guessed `*_apps` fields in the data files (the old ones were removed on 15 Dec 2026). Re-calibrate the factors occasionally against new `allotmentBasis` data.
9. **"Fastest" claim:** publish it only after a dated, reproducible "How we tested" page exists (ASCI substantiation; don't put competitors down). That still needs the owner's test timings.

---

## 8. Engineering rules learned the hard way

- **Env vars:** always `import.meta.env.VITE_X`, **never** `import.meta.env?.X`. The optional form inlines Vercel deploy metadata, so every deploy renames all chunks and breaks open tabs ("Importing a module script failed").
- **Don't bundle changing data into JS chunks.** The data is deployed every 30 min, so chunk names must stay stable.
- **Keep recharts lazy:** it lives in its own `charts` chunk, and `AllocationDonut` is `React.lazy`. Keep react and react-dom in the `react` chunk, or recharts gets pulled into startup.
- **Smoothness:**
  - GA loads after 2.5 s without scrolling;
  - videos load and play only when visible and scrolling has settled;
  - no infinite non-composited animations (box-shadow or background-position);
  - prefer `content-visibility` for long lists.
- **Duplicates:** when a brand and its legal name differ (OYO / Oravel Stays), set `legalName` on the IPO. Discovery and the document finder both use it.
- **Windows dev notes:**
  - files are CRLF: normalise line endings in scripted edits;
  - in Git Bash, set `MSYS_NO_PATHCONV=1` when passing "/route" arguments to node;
  - `npm run build` rewrites `public/sitemap.xml` and `public/robots.txt` locally. Don't commit those; the build regenerates them on Vercel.
- **Testing:** Playwright scripts against `npx vite preview --port 4318 --strictPort`. Crawl all routes for `pageerror`, take screenshots, and run a throttled-phone performance probe. These scripts lived in Claude's scratchpad (not in the repo); rewrite them as needed.

---

## 9. Secrets and environment variables (names only)

**Vercel → Project → Settings → Environment Variables (production):**

| Name(s) | Used by |
|---|---|
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` (or the `UPSTASH_REDIS_REST_*` / `STORAGE_*` variants) | `api/auth.js`, rate limits, welcome-email dedupe |
| `GITHUB_PAT` | `api/refresh.js` (triggers the workflow) |
| `RESEND_API_KEY` or `SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/`SMTP_PASSWORD` (also `MAIL_*`/`EMAIL_*` aliases), `EMAIL_FROM`, `SENDER_NAME` | welcome email |
| `FIREBASE_PROJECT_ID` (or `VITE_FIREBASE_PROJECT_ID`) | ID-token verification audience |
| `VITE_SITE_URL` (`https://calmcapital.space`) | canonical URLs, sitemap |
| `VITE_GA_MEASUREMENT_ID` (default in code) | GA4 |
| `VITE_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_STORAGE_BUCKET`, `_MESSAGING_SENDER_ID`, `_APP_ID` (defaults in code) | Firebase web config (public by design) |

- **GitHub Actions** uses only the built-in `GITHUB_TOKEN`; there are no repo secrets.
- **Firebase console:** Authentication → Authorized domains must include `calmcapital.space` and `www.calmcapital.space`. Firestore rules = `firestore.rules` (publish in the console after any change).

---

## 10. SEO setup (all automatic)

- **`/allotment`:**
  - title "IPO Allotment Status – Check All PANs at Once";
  - a visible FAQ (`ALLOTMENT_FAQS`);
  - `FAQPage` + `WebApplication` JSON-LD.
- **IPO pages:**
  - from close day to listing day, the title becomes "<Name> IPO Allotment Status (date) – Check All PANs";
  - "Check All PANs" appears only if the registrar is supported; otherwise "Registrar Link & Dates";
  - the description and H1 switch too.
  - Otherwise the title is "<Name> IPO Market Demand Today | Subscription | Allotment".
- **Per-IPO FAQ** + `FinancialProduct`, breadcrumb and organisation JSON-LD; the prerendered HTML shells hold meta data for crawlers.
- **Sitemap:** section pages + visible IPOs, with a real per-page `<lastmod>` from `data/seo/page-state.json`.
- **IndexNow:** changed pages are pinged automatically each run.
- **Owner's habits:** weekly Search Console → Performance → Queries screenshot to Claude, to tune titles. Optionally "Request indexing" for allotment-day IPO pages.

---

## 11. Timeline of major work (Dec 2026)

- **1 Dec:**
  - Security overhaul. There had been unauthenticated PAN-vault reads/writes, a login backdoor, an open mail relay and public Firestore. Now: token-verified APIs, rate limits, Firestore rules. The Firestore DB was created then; journal sync had never worked before that.
  - Display window rule.
- **2 Dec:**
  - Design system and premium redesign stages 1–6: tokens, graphite dark mode, cards, detail page, journal analytics.
  - Accuracy: the visible-facts check; fake "verified" badges, the DRHP table and invented history removed.
  - Journal: fixed sync wiping data on refresh (merge-based sync).
- **Early Dec:**
  - 30-min self-chaining pipeline; no more failure emails.
  - Forex crash after logout/login fixed (stale chunks, `import.meta.env?.`).
  - AI chat assistant, fake "Live Prices" pill and ticker, and the news refresh button removed.
  - The calculator and compare crashes fixed.
- **8–9 Dec:**
  - IPO card redesign (icons, timeline, sparkline) + Est. profit per lot restored.
  - Market Demand page colours.
  - Premium score page (average ring, rating mix bar, clickable tiers, test cards).
  - Performance pass: lazy charts and Forex, deferred GA, smart video loading. Phone load went from about 3–5 s to under 1 s.
  - SEO for allotment searches; Search Console verified; IndexNow; truthful lastmod.
  - Fixed the stalled pipeline (stuck queued run).
- **15 Dec:** allotment chances rebuilt on the official Basis of Allotment; 150 invented application figures removed (they had been off by up to 60%).
- **10 Dec:** removed the duplicate OYO listing (Oravel Stays Limited = OYO's legal name); `legalName` support.

---

## 12. Open items

- Owner to send the 4-site allotment speed test timings → build the "How we tested" page + the "fastest" badge.
- Search Console data appears from about 11–12 Dec → review queries/pages and tune titles and descriptions.
- Optional tech debt: split `App.jsx` into components; archive old IPOs out of `ipos.json` to shrink the download.
- The stuck GitHub run from 7 Dec may still show as "queued" in Actions; it is harmless now (ignored by the guard).

---

## 13. How to brief a new Claude session

1. Clone the repo (section 3) and open the `ipo-dashboard` folder in VS Code with Claude Code.
2. Attach this file and say what you want. Claude should read sections 7 and 8 before changing anything.
3. Standing instructions from the owner:
   - "Do it yourself, ship tested changes straight to main."
   - Keep the UI rich and premium.
   - Every number must be accurate.
   - Never write "GMP".
