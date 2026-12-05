# Calm Capital

calmcapital.space covers Indian IPOs (market demand, subscriptions, allotment,
offer-document financials, CalmCapital Score) and has a Forex desk (economic
calendar, trading journal, profit and risk calculators).

Stack: React 18 + Vite + Tailwind, hosted on Vercel (serverless functions in
`api/`). Sign-in is Google via Firebase Auth. Journal and PAN vault data live in
Firestore and are readable only by their owner (`firestore.rules`).

## How data stays fresh (fully automatic)

`.github/workflows/update-ipo-data.yml` runs every 30 minutes. Each run queues
the next one, and GitHub's cron acts as a backup. A guard job skips overlapping
runs. Each run:

1. syncs registrar lists, scrapes IPO data, discovers new IPOs and syncs the forex calendar
2. `scripts/sync-visible-facts.mjs` re-checks every visible IPO against its offer
   document (validated: shares × price = issue size, dates in order)
3. `scripts/sanitize-and-sync.mjs` sets statuses from IST dates and repairs impossible data
4. `scripts/financials/update-visible.mjs` reads financials from each DRHP/RHP
5. `scripts/monthly-system-audit.mjs` is the quality gate
6. commits the data, and Vercel redeploys automatically

Nothing needs to be run by hand.

## Local development

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build + SEO pages and sitemap
npm run audit      # same quality gate as the pipeline
```

Copy `.env.example` to `.env.local` if you need to override the defaults.

## Rules worth keeping

- Never show "GMP" or "grey market" in the UI; call it **Market Demand**.
- Only show numbers that come from a real source. No placeholder or estimated
  history, and nothing labelled "live" unless it is.
- Never bundle data that changes into code chunks, and read env vars as
  `import.meta.env.VITE_X` (never `import.meta.env?.X`). Otherwise every
  30-minute data deploy renames the code files and breaks open tabs.
