/**
 * Calm Capital SEO helpers — shared by the SPA and build-time generate-seo script.
 * Pass siteUrl explicitly from Node; the browser uses VITE_SITE_URL.
 */

const DEFAULT_SITE_NAME = "Calm Capital";
const DEFAULT_OG_PATH = "/og-image.png";

const HOME_TITLE = "Calm Capital — IPO GMP Today, Live Subscription & Allotment Status";
const HOME_DESCRIPTION =
  "IPO GMP today (unofficial Market Demand), live IPO subscription by QIB, NII and retail, allotment status for all PANs, anchor book and financials for Indian IPOs. Plus a Forex desk.";

/** Tab id → public path (no trailing slash except root). */
export const TAB_PATHS = {
  overview: "/",
  score: "/score",
  premium: "/premium",
  creator: "/creator",
  open: "/open",
  upcoming: "/upcoming",
  closed: "/closed",
  listed: "/listed",
  gmp: "/market-demand",
  subscriptions: "/subscriptions",
  allotment: "/allotment",
  financials: "/financials",
  docs: "/docs",
  calculator: "/calculator",
  compare: "/compare",
  forex: "/forex",
  watchlist: "/watchlist",
  demat: "/demat",
  about: "/about",
  privacy: "/privacy",
  terms: "/terms",
  disclaimer: "/disclaimer",
  refunds: "/refund-policy",
  contact: "/contact",
};

/** Path → tab id (includes aliases). */
export const PATH_TO_TAB = {
  "/": "overview",
  "/overview": "overview",
  "/score": "score",
  "/calmcapital-score": "score",
  "/premium": "premium",
  "/pricing": "premium",
  "/creator": "creator",
  "/creators": "creator",
  "/open": "open",
  "/upcoming": "upcoming",
  "/closed": "closed",
  "/listed": "listed",
  "/market-demand": "gmp",
  "/gmp": "gmp",
  "/live-gmp": "gmp",
  "/subscriptions": "subscriptions",
  "/allotment": "allotment",
  "/financials": "financials",
  "/docs": "docs",
  "/calculator": "calculator",
  "/compare": "compare",
  "/compare-ipos": "compare",
  "/forex": "forex",
  "/forex-news": "forex",
  "/forex-journal": "forex",
  "/watchlist": "watchlist",
  "/demat": "demat",
  "/about": "about",
  "/privacy": "privacy",
  "/terms": "terms",
  "/disclaimer": "disclaimer",
  "/refund-policy": "refunds",
  "/refunds": "refunds",
  "/cancellation-policy": "refunds",
  "/contact": "contact",
  "/contact-us": "contact",
};

export const SECTION_META = {
  compare: {
    title: "Side-by-Side IPO Comparison Tool | Calm Capital",
    description: "Compare two IPOs side-by-side with Calm Capital Score, financials, subscription status, issue structure, valuation metrics and allotment odds on Calm Capital.",
    path: "/compare",
  },
  forex: {
    title: "Institutional Forex Desk — Live Macro Calendar, Position Sizer & Discipline Journal | Calm Capital",
    description: "Track live high-impact macroeconomic releases across USD, EUR, GBP, JPY, calculate precision lot sizes, and audit currency trades with a cloud-synced discipline journal on Calm Capital.",
    path: "/forex",
  },
  about: {
    title: "About Calm Capital | Independent Indian IPO Research & Analytics Platform",
    description: "Learn about Calm Capital—an independent information and research platform built to make Indian IPO research simpler, clearer, and easier to access.",
    path: "/about",
  },
  overview: {
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    path: "/",
  },
  score: {
    title: "CalmCapital Score Ratings | 3-Parameter Quantitative IPO Analysis | Calm Capital",
    description: "CalmCapital Score for Indian IPOs: 3 tests (NII ≥25x & retail ≥10x subscription, profitable with fair P/E, QIB ≥50x) plus Listing Strength % from years of NSE listing data.",
    path: "/score",
  },
  premium: {
    title: "Calm Capital Premium | Unlock the CalmCapital Score | Calm Capital",
    description: "Calm Capital Premium: the CalmCapital Score, why each IPO passes or fails, Listing Strength % and side-by-side score comparison for every IPO. Educational, not investment advice.",
    path: "/premium",
  },
  creator: {
    title: "Creator Dashboard | Calm Capital",
    description: "Calm Capital creator dashboard: your Premium code, sales and commission.",
    path: "/creator",
  },
  open: {
    title: "Open IPOs | Live Subscription & Allotment Chances | Calm Capital",
    description:
      "Track open IPOs with live subscription by investor category, allotment chances and key dates on Calm Capital.",
    path: "/open",
  },
  upcoming: {
    title: "Upcoming IPOs | Calendar, Price Band & Dates | Calm Capital",
    description:
      "See upcoming IPOs, expected open dates, price bands and issue details on Calm Capital.",
    path: "/upcoming",
  },
  closed: {
    title: "Closed IPOs | Allotment & Listing | Calm Capital",
    description:
      "Review recently closed IPOs, allotment timelines, refund dates and listing status on Calm Capital.",
    path: "/closed",
  },
  listed: {
    title: "Listed IPOs | Listing Gains & Performance | Calm Capital",
    description:
      "Track listed IPO performance, listing gains and current price on Calm Capital.",
    path: "/listed",
  },
  gmp: {
    title: "IPO GMP Today – Live Market Demand & Subscription | Calm Capital",
    description:
      "IPO GMP today: unofficial grey market premium (Market Demand), estimated listing price and profit per lot, plus live subscription by QIB, NII (HNI) and retail, on Calm Capital.",
    path: "/market-demand",
  },
  subscriptions: {
    title: "IPO Subscription Status Live | Calm Capital",
    description:
      "Live IPO subscription status by category, allotment odds and day-wise updates on Calm Capital.",
    path: "/subscriptions",
  },
  allotment: {
    title: "IPO Allotment Status – Check All PANs at Once | Calm Capital",
    description:
      "Check IPO allotment status for all your family's PANs in one click. Today's allotments, MUFG Intime (Link Intime), KFin, Bigshare & Maashitla results, refund and listing dates.",
    path: "/allotment",
  },
  financials: {
    title: "IPO Financials | Revenue, PAT & Ratios | Calm Capital",
    description:
      "Compare IPO financials including revenue, PAT, EBITDA, PE, ROE and more on Calm Capital.",
    path: "/financials",
  },
  docs: {
    title: "IPO DRHP & RHP Documents | Calm Capital",
    description:
      "Access IPO DRHP and RHP filings and key offering documents in one place on Calm Capital.",
    path: "/docs",
  },
  calculator: {
    title: "IPO Profit Calculator | Calm Capital",
    description:
      "Calculate IPO investment amount by lot size, and profit or loss at any listing price.",
    path: "/calculator",
  },
  watchlist: {
    title: "IPO Watchlist | Calm Capital",
    description: "Your saved IPOs for quick subscription and allotment tracking on Calm Capital.",
    path: "/watchlist",
  },
  demat: {
    title: "Best Demat Accounts for IPO | Calm Capital",
    description: "Compare demat account options for applying to IPOs on Calm Capital.",
    path: "/demat",
  },
  privacy: {
    title: "Privacy Policy | Calm Capital",
    description: "Read Calm Capital's Privacy Policy describing how we collect, use and safeguard your personal information.",
    path: "/privacy",
  },
  terms: {
    title: "Terms of Use | Calm Capital",
    description: "Read Calm Capital's Terms of Use governing your access to and use of our IPO informational platform.",
    path: "/terms",
  },
  disclaimer: {
    title: "Disclaimer & Risk Disclosure | Calm Capital",
    description: "Calm Capital is a platform for educational and informational purposes. Read our full regulatory disclaimer here.",
    path: "/disclaimer",
  },
  refunds: {
    title: "Refund & Cancellation Policy | Calm Capital",
    description: "Refund and cancellation policy for Calm Capital Premium subscriptions: one-time payments, no auto-renewal, and how duplicate or failed charges are refunded.",
    path: "/refund-policy",
  },
  contact: {
    title: "Contact Us | Calm Capital",
    description: "Contact Calm Capital for support, billing and Premium subscription questions.",
    path: "/contact",
  },
};

export function getSiteUrl(override) {
  if (override) return String(override).replace(/\/$/, "");
  let fromEnv = "";
  try {
    fromEnv = import.meta.env.VITE_SITE_URL || "";
  } catch {
    /* ignore */
  }
  if (!fromEnv && typeof process !== "undefined" && process.env?.VITE_SITE_URL) {
    fromEnv = process.env.VITE_SITE_URL;
  }
  return String(fromEnv || "https://calmcapital.space").replace(/\/$/, "");
}

export function absoluteUrl(path, siteUrl) {
  const base = getSiteUrl(siteUrl);
  if (!path || path === "/") return `${base}/`;
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${base}${p}`;
}

/** Section pages listed in sitemap.xml (and pinged via IndexNow). */
export const SITEMAP_SECTION_PATHS = [
  "/",
  "/forex",
  "/score",
  "/open",
  "/upcoming",
  "/closed",
  "/listed",
  "/market-demand",
  "/subscriptions",
  "/allotment",
  "/financials",
  "/calculator",
  "/compare",
  "/about",
  "/privacy",
  "/terms",
  "/disclaimer",
  "/refund-policy",
  "/contact",
];

export function ipoPath(id) {
  return `/ipo/${id}`;
}

// ── Which IPOs the site shows ────────────────────────────────────────────
// Owner rule (2026-12-01): keep the site focused on what's actionable now.
//  • Upcoming: only if the issue opens within the next 30 days (no date → hidden)
//  • Open / Closed: always
//  • Listed: for 7 days after listing day, then removed
// Full history stays in ipos.json; this only controls what is displayed,
// prerendered and put in the sitemap. Shared by the SPA and generate-seo.mjs.
export const UPCOMING_WINDOW_DAYS = 30;
export const LISTED_VISIBLE_DAYS = 7;

/** Today's date in India (YYYY-MM-DD). */
export function istTodayYmd(now = new Date()) {
  return new Date(now.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

function addDaysYmd(ymd, days) {
  const t = Date.parse(`${ymd}T00:00:00Z`) + days * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

function ymdOf(value) {
  if (!value) return null;
  const s = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

/**
 * @param {object} ipo  needs status + open/listing dates (status should already be IST-current)
 * @param {Date} [now]
 */
export function isIpoVisible(ipo, now = new Date()) {
  if (!ipo) return false;
  const today = istTodayYmd(now);
  switch (ipo.status) {
    case "Open":
    case "Closed":
      return true;
    case "Upcoming": {
      const open = ymdOf(ipo.open);
      return !!open && open <= addDaysYmd(today, UPCOMING_WINDOW_DAYS);
    }
    case "Listed": {
      const listing = ymdOf(ipo.listing) || ymdOf(ipo.listingDate);
      return !!listing && today <= addDaysYmd(listing, LISTED_VISIBLE_DAYS);
    }
    default:
      return false;
  }
}

export function displayIpoName(ipo) {
  if (!ipo) return "IPO";
  const raw = ipo.name || ipo.company || "IPO";
  return String(raw)
    .replace(/\s*(?:BSE\s+SME|NSE\s+SME|NSE\s+Emerge|BSE|NSE|SME|IPO)?\s*C?ALLOTT?ED\b/gi, "")
    .replace(/\s+(?:BSE|NSE)\s+SME/i, "")
    .replace(/\s+NSE\s+Emerge/i, "")
    .replace(/\s+Limited\.?$/i, "")
    .replace(/\s+Ltd\.?$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Registrars our multi-PAN checker (api/check-allotment.js) queries directly.
const MULTI_PAN_REGISTRARS = /kfin|intime|bigshare|maashitla/i;

export function supportsMultiPanCheck(ipo) {
  return MULTI_PAN_REGISTRARS.test(String(ipo?.registrar || ""));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function shortDate(value) {
  const d = ymdOf(value);
  if (!d) return "";
  return `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
}

/**
 * True from the day bidding closes until listing day — the days people
 * search "<name> IPO allotment status". Pages then lead with allotment.
 */
export function isInAllotmentWindow(ipo, now = new Date()) {
  if (!ipo) return false;
  const close = ymdOf(ipo.close);
  if (!close) return false;
  const today = istTodayYmd(now);
  const allot = ymdOf(ipo.allotment);
  const end = ymdOf(ipo.listing) || ymdOf(ipo.listingDate) || (allot ? addDaysYmd(allot, 2) : addDaysYmd(close, 3));
  return today >= close && today <= end;
}

export function buildIpoTitle(ipo, now = new Date()) {
  const name = displayIpoName(ipo);
  if (isInAllotmentWindow(ipo, now)) {
    const d = shortDate(ipo.allotment);
    return `${name} IPO GMP & Allotment Status${d ? ` (${d})` : ""} – ${supportsMultiPanCheck(ipo) ? "Check All PANs" : "Registrar Link & Dates"} | Calm Capital`;
  }
  return `${name} IPO GMP, Subscription Status & Allotment | Calm Capital`;
}

export function buildIpoDescription(ipo, now = new Date()) {
  const name = displayIpoName(ipo);
  if (isInAllotmentWindow(ipo, now)) {
    const parts = [];
    if (ipo.allotment) parts.push(`allotment on ${shortDate(ipo.allotment)}`);
    if (ipo.listing) parts.push(`listing on ${shortDate(ipo.listing)}`);
    const when = parts.length ? ` – ${parts.join(", ")}` : "";
    const how = supportsMultiPanCheck(ipo)
      ? "Check allotment for all your family's PANs in one click"
      : "Check allotment on the official registrar portal";
    return `${name} IPO allotment status${when}. ${how}, plus GMP (unofficial Market Demand), subscription and refund details on Calm Capital.`;
  }
  return `Check ${name} IPO GMP today (unofficial Market Demand), subscription status, Calm Capital Score, allotment chances, financials, review, DRHP, RHP, listing dates and more on Calm Capital.`;
}

/** Visible + structured-data FAQs for the /allotment page. Keep factual. */
export const ALLOTMENT_FAQS = [
  {
    question: "How do I check IPO allotment status for multiple PANs at once?",
    answer:
      "Save your family's PANs once in Family PANs, then tap Multi-PAN on any IPO in the Allotment section. Calm Capital checks every saved PAN with the registrar in one go and shows Allotted / Not allotted for each.",
  },
  {
    question: "Which registrars does the one-click multi-PAN check support?",
    answer:
      "MUFG Intime India (formerly Link Intime), KFin Technologies, Bigshare Services and Maashitla Securities. For IPOs handled by other registrars, Calm Capital links you to the official registrar portal.",
  },
  {
    question: "When is IPO allotment status announced?",
    answer:
      "Under SEBI's T+3 timeline, the basis of allotment is finalised on the first working day after the issue closes (T+1), usually in the evening. Refunds/unblocking and share credit happen on T+2 and the shares list on T+3.",
  },
  {
    question: "What happens if I don't get an allotment?",
    answer:
      "Nothing is deducted. The amount blocked by your UPI mandate or ASBA application is released by your bank, normally by T+2 (two working days after the issue closes).",
  },
  {
    question: "Does checking allotment for many PANs increase my chances?",
    answer:
      "No. Checking does not affect allotment. In the retail category each PAN (with its own demat account) is a separate application in the lottery, but each PAN can apply only once per IPO.",
  },
];

export function buildAllotmentAppSchema(siteUrl) {
  const base = getSiteUrl(siteUrl);
  return {
    "@type": "WebApplication",
    "@id": `${base}/allotment#checker`,
    name: "Calm Capital Multi-PAN IPO Allotment Checker",
    url: `${base}/allotment`,
    applicationCategory: "FinanceApplication",
    operatingSystem: "Any (web browser)",
    description:
      "Check IPO allotment status for all your family's PANs in one click across MUFG Intime (Link Intime), KFin, Bigshare and Maashitla.",
    offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
    provider: { "@id": `${base}/#organization` },
  };
}

export function buildSectionMeta(tabId, siteUrl) {
  const section = SECTION_META[tabId] || SECTION_META.overview;
  const path = section.path;
  return {
    title: section.title,
    description: section.description,
    path,
    canonical: absoluteUrl(path, siteUrl),
    ogImage: absoluteUrl(DEFAULT_OG_PATH, siteUrl),
    siteName: DEFAULT_SITE_NAME,
  };
}

export function buildIpoMeta(ipo, siteUrl) {
  const path = ipoPath(ipo.id);
  return {
    title: buildIpoTitle(ipo),
    description: buildIpoDescription(ipo),
    path,
    canonical: absoluteUrl(path, siteUrl),
    ogImage: absoluteUrl(DEFAULT_OG_PATH, siteUrl),
    siteName: DEFAULT_SITE_NAME,
  };
}

/** Parse location into { tabId, ipoId }. */
export function parseLocation(pathname = "/", search = "") {
  const path = (pathname || "/").replace(/\/+$/, "") || "/";
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);

  const ipoMatch = path.match(/^\/ipo\/([^/]+)\/?$/);
  if (ipoMatch) {
    return { tabId: null, ipoId: decodeURIComponent(ipoMatch[1]), path: `/ipo/${ipoMatch[1]}` };
  }

  // Legacy ?ipo=
  const legacyIpo = params.get("ipo");
  if (legacyIpo) {
    return { tabId: PATH_TO_TAB[path] || "overview", ipoId: legacyIpo, path, legacy: true };
  }

  const tabId = PATH_TO_TAB[path] || PATH_TO_TAB[pathname] || "overview";
  return { tabId, ipoId: null, path: TAB_PATHS[tabId] || "/" };
}

export function buildIpoFaqs(ipo) {
  const name = displayIpoName(ipo);
  const faqs = [];

  if (ipo.open || ipo.close) {
    faqs.push({
      question: `When does the ${name} IPO open and close?`,
      answer: `${name} IPO ${ipo.open ? `opens on ${ipo.open}` : "open date is to be announced"}${
        ipo.close ? ` and closes on ${ipo.close}` : ""
      }. Dates are as per the current offer schedule on Calm Capital.`,
    });
  }

  faqs.push({
    question: `What is the subscription status of ${name} IPO?`,
    answer:
      (ipo.sub && (ipo.sub.overall ?? ipo.sub.total)) != null
        ? `${name} IPO has been subscribed ${(ipo.sub && (ipo.sub.overall ?? ipo.sub.total))}× overall${ipo.sub.qib != null ? `, with QIBs at ${ipo.sub.qib}×` : ""}${(ipo.sub.nii ?? ipo.sub.hni) != null ? `, NIIs at ${ipo.sub.nii ?? ipo.sub.hni}×` : ""}${ipo.sub.retail != null ? ` and retail at ${ipo.sub.retail}×` : ""}, as per exchange data on Calm Capital.`
        : `Live subscription for ${name} IPO is shown on Calm Capital once bidding opens.`,
  });

  if (ipo.allotment || ipo.listing) {
    faqs.push({
      question: `When is ${name} IPO allotment and listing?`,
      answer: `${name} IPO allotment is ${ipo.allotment || "to be announced"}${
        ipo.listing ? ` and listing is scheduled for ${ipo.listing}` : ""
      }. Check the Allotment tab on Calm Capital for registrar links.`,
    });
  }

  if (supportsMultiPanCheck(ipo)) {
    faqs.push({
      question: `How to check ${name} IPO allotment status?`,
      answer: `${name} IPO allotment is handled by ${ipo.registrar}. On Calm Capital you can check it for all your family's PANs in one click from the Allotment section, or on the registrar's own website by PAN or application number.`,
    });
  }

  if (ipo.registrar && !/to be announced/i.test(ipo.registrar)) {
    faqs.push({
      question: `Who is the registrar for ${name} IPO?`,
      answer: `The registrar for ${name} IPO is ${ipo.registrar}. You can check allotment status on the registrar portal linked from Calm Capital.`,
    });
  }

  if (ipo.lot || ipo.priceMax) {
    faqs.push({
      question: `What is the lot size and price band for ${name} IPO?`,
      answer: `${name} IPO ${
        ipo.priceMin != null && ipo.priceMax != null
          ? (ipo.priceMin === ipo.priceMax ? `price is ₹${ipo.priceMax}` : `price band is ₹${ipo.priceMin}–₹${ipo.priceMax}`)
          : ipo.priceMax != null
            ? `price is ₹${ipo.priceMax}`
            : "price band is to be announced"
      }${ipo.lot ? ` with a lot size of ${ipo.lot} shares` : ""}.`,
    });
  }

  faqs.push({
    question: `Where can I track ${name} IPO subscription and financials?`,
    answer: `Calm Capital shows live subscription (when available), allotment odds, financials, DRHP/RHP links and key dates for ${name} IPO in one interface.`,
  });

  return faqs.slice(0, 7);
}

export function buildOrganizationSchema(siteUrl) {
  const base = getSiteUrl(siteUrl);
  return {
    "@type": "Organization",
    "@id": `${base}/#organization`,
    name: DEFAULT_SITE_NAME,
    url: `${base}/`,
    logo: absoluteUrl("/logo.png", siteUrl),
    description: HOME_DESCRIPTION,
  };
}

export function buildWebsiteSchema(siteUrl) {
  const base = getSiteUrl(siteUrl);
  return {
    "@type": "WebSite",
    "@id": `${base}/#website`,
    name: DEFAULT_SITE_NAME,
    url: `${base}/`,
    description: HOME_DESCRIPTION,
    publisher: { "@id": `${base}/#organization` },
    hasPart: [
      {
        "@type": "WebPage",
        "@id": `${base}/#primary-markets`,
        name: "Indian IPO Intelligence",
        url: `${base}/`,
        description: "Comprehensive Indian IPO analysis, live QIB, NII and retail subscription tracking, and multi-PAN allotment checking.",
      },
      {
        "@type": "WebPage",
        "@id": `${base}/forex#forex-desk`,
        name: "Institutional Forex Desk",
        url: `${base}/forex`,
        description: "Live macroeconomic calendar, pip position size calculator, and cloud-synced discipline trading journal.",
      },
      {
        "@type": "WebPage",
        "@id": `${base}/market-demand#live-market-demand`,
        name: "IPO Market Demand & Live Subscription",
        url: `${base}/market-demand`,
        description: "Live subscription by investor category for open IPOs.",
      },
      {
        "@type": "WebPage",
        "@id": `${base}/allotment#allotment`,
        name: "IPO Allotment Status",
        url: `${base}/allotment`,
        description: "Instant registrar allotment checker for Link Intime, KFintech, Bigshare, and Maashitla.",
      },
      {
        "@type": "WebPage",
        "@id": `${base}/subscriptions#subscriptions`,
        name: "IPO Subscription Status Live",
        url: `${base}/subscriptions`,
        description: "Live QIB, NII, and Retail subscription updates and 50X QIB demand radar.",
      },
      {
        "@type": "WebPage",
        "@id": `${base}/score#score`,
        name: "CalmCapital Quantitative Score",
        url: `${base}/score`,
        description: "3-test IPO rating from live subscription (NII/retail and QIB) and financials, with backtested Listing Strength %.",
      },
    ],
  };
}

export function buildSiteNavigationSchema(siteUrl) {
  const base = getSiteUrl(siteUrl);
  return {
    "@type": "ItemList",
    "@id": `${base}/#sitenav`,
    name: "Calm Capital Primary Navigation",
    itemListElement: [
      {
        "@type": "SiteNavigationElement",
        position: 1,
        name: "Institutional Forex Desk",
        description: "Live macroeconomic calendar, precision lot sizing calculator, and emotional discipline trading journal.",
        url: `${base}/forex`,
      },
      {
        "@type": "SiteNavigationElement",
        position: 2,
        name: "Indian IPO Intelligence",
        description: "Primary equity market intelligence, live subscription status, and financials.",
        url: `${base}/`,
      },
      {
        "@type": "SiteNavigationElement",
        position: 3,
        name: "IPO Market Demand & Live Subscription",
        description: "Live subscription by investor category for open IPOs.",
        url: `${base}/market-demand`,
      },
      {
        "@type": "SiteNavigationElement",
        position: 4,
        name: "IPO Allotment Status",
        description: "Multi-PAN one-click family allotment verification via official registrars.",
        url: `${base}/allotment`,
      },
      {
        "@type": "SiteNavigationElement",
        position: 5,
        name: "IPO Subscription Status",
        description: "QIB, NII, and Retail subscription tracking with 50X institutional demand radar.",
        url: `${base}/subscriptions`,
      },
      {
        "@type": "SiteNavigationElement",
        position: 6,
        name: "CalmCapital Score Ratings",
        description: "3-test ratings from live subscription demand, financials and QIB demand, with backtested Listing Strength %.",
        url: `${base}/score`,
      },
    ],
  };
}

export function buildFinancialServiceSchema(siteUrl) {
  const base = getSiteUrl(siteUrl);
  return {
    "@type": "FinancialService",
    "@id": `${base}/#service`,
    name: DEFAULT_SITE_NAME,
    url: `${base}/`,
    description: "Institutional-grade dual-market intelligence: Indian IPO analysis, live subscription tracking, allotment tools, and global Forex macroeconomic desk.",
    provider: { "@id": `${base}/#organization` },
    areaServed: ["IN", "US", "GB", "EU", "AE", "SG"],
    serviceType: [
      "Indian Primary Equity Markets & IPO Intelligence",
      "Global Foreign Exchange (Forex) Analytics & Macro Calendar",
      "Discipline Trading Journal & Position Sizing Engine",
    ],
  };
}

export function buildWebPageSchema({ title, description, canonical, siteUrl }) {
  const base = getSiteUrl(siteUrl);
  return {
    "@type": "WebPage",
    "@id": `${canonical}#webpage`,
    url: canonical,
    name: title,
    description,
    isPartOf: { "@id": `${base}/#website` },
    about: { "@id": `${base}/#service` },
  };
}

export function buildBreadcrumbSchema(items, siteUrl) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: absoluteUrl(item.path, siteUrl),
    })),
  };
}

export function buildFaqSchema(faqs) {
  if (!faqs?.length) return null;
  return {
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: f.answer,
      },
    })),
  };
}

export function buildFinancialProductSchema(ipo, siteUrl) {
  const meta = buildIpoMeta(ipo, siteUrl);
  const product = {
    "@type": "FinancialProduct",
    "@id": `${meta.canonical}#product`,
    name: `${displayIpoName(ipo)} IPO`,
    description: meta.description,
    url: meta.canonical,
    category: ipo.type || "IPO",
    provider: { "@id": `${getSiteUrl(siteUrl)}/#organization` },
  };
  if (ipo.sector) product.additionalType = ipo.sector;
  return product;
}

export function buildHomeJsonLd(siteUrl) {
  const meta = buildSectionMeta("overview", siteUrl);
  return {
    "@context": "https://schema.org",
    "@graph": [
      buildOrganizationSchema(siteUrl),
      buildWebsiteSchema(siteUrl),
      buildFinancialServiceSchema(siteUrl),
      buildSiteNavigationSchema(siteUrl),
      buildWebPageSchema({ ...meta, siteUrl }),
      buildBreadcrumbSchema([{ name: "Home", path: "/" }], siteUrl),
    ],
  };
}

export function buildSectionJsonLd(tabId, siteUrl) {
  const meta = buildSectionMeta(tabId, siteUrl);
  const crumbs = [{ name: "Home", path: "/" }];
  if (tabId !== "overview") {
    crumbs.push({ name: SECTION_META[tabId]?.title?.split("|")[0]?.trim() || tabId, path: meta.path });
  }
  return {
    "@context": "https://schema.org",
    "@graph": [
      buildOrganizationSchema(siteUrl),
      buildWebsiteSchema(siteUrl),
      buildFinancialServiceSchema(siteUrl),
      buildSiteNavigationSchema(siteUrl),
      buildWebPageSchema({ ...meta, siteUrl }),
      buildBreadcrumbSchema(crumbs, siteUrl),
      ...(tabId === "allotment" ? [buildAllotmentAppSchema(siteUrl), buildFaqSchema(ALLOTMENT_FAQS)] : []),
    ],
  };
}

export function buildIpoJsonLd(ipo, siteUrl) {
  const meta = buildIpoMeta(ipo, siteUrl);
  const status = ipo.status || "IPO";
  const statusPath = TAB_PATHS[String(status).toLowerCase()] || "/";
  const faqs = buildIpoFaqs(ipo);
  const graph = [
    buildOrganizationSchema(siteUrl),
    buildWebsiteSchema(siteUrl),
    buildFinancialServiceSchema(siteUrl),
    buildWebPageSchema({ ...meta, siteUrl }),
    buildBreadcrumbSchema(
      [
        { name: "Home", path: "/" },
        { name: status, path: statusPath },
        { name: displayIpoName(ipo), path: meta.path },
      ],
      siteUrl
    ),
    buildFinancialProductSchema(ipo, siteUrl),
  ];
  const faq = buildFaqSchema(faqs);
  if (faq) graph.push(faq);
  return { "@context": "https://schema.org", "@graph": graph };
}

function ensureMeta(selector, attr, key, content) {
  if (typeof document === "undefined") return;
  let el = document.head.querySelector(selector);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function ensureLink(rel, href) {
  if (typeof document === "undefined") return;
  let el = document.head.querySelector(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", rel);
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

function ensureJsonLd(id, data) {
  if (typeof document === "undefined") return;
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement("script");
    el.type = "application/ld+json";
    el.id = id;
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

/** Apply meta tags + JSON-LD in the browser. */
export function applySeo({ title, description, canonical, ogImage, jsonLd, siteName = DEFAULT_SITE_NAME }) {
  if (typeof document === "undefined") return;
  // Every real page is indexable; clears a "noindex" left by the "no longer shown" IPO state.
  document.querySelector('meta[name="robots"][content^="noindex"]')?.remove();
  if (title) document.title = title;
  if (description) {
    ensureMeta('meta[name="description"]', "name", "description", description);
  }
  if (canonical) ensureLink("canonical", canonical);
  if (title) {
    ensureMeta('meta[property="og:title"]', "property", "og:title", title);
    ensureMeta('meta[name="twitter:title"]', "name", "twitter:title", title);
  }
  if (description) {
    ensureMeta('meta[property="og:description"]', "property", "og:description", description);
    ensureMeta('meta[name="twitter:description"]', "name", "twitter:description", description);
  }
  if (canonical) {
    ensureMeta('meta[property="og:url"]', "property", "og:url", canonical);
  }
  if (ogImage) {
    ensureMeta('meta[property="og:image"]', "property", "og:image", ogImage);
    ensureMeta('meta[name="twitter:image"]', "name", "twitter:image", ogImage);
  }
  ensureMeta('meta[property="og:site_name"]', "property", "og:site_name", siteName);
  ensureMeta('meta[property="og:type"]', "property", "og:type", "website");
  ensureMeta('meta[name="twitter:card"]', "name", "twitter:card", "summary_large_image");
  if (jsonLd) ensureJsonLd("calm-seo-jsonld", jsonLd);
}

export function applyIpoSeo(ipo, siteUrl) {
  const meta = buildIpoMeta(ipo, siteUrl);
  applySeo({
    ...meta,
    jsonLd: buildIpoJsonLd(ipo, siteUrl),
  });
  return meta;
}

export function applyTabSeo(tabId, siteUrl) {
  const meta = buildSectionMeta(tabId || "overview", siteUrl);
  applySeo({
    ...meta,
    jsonLd: buildSectionJsonLd(tabId || "overview", siteUrl),
  });
  return meta;
}

export function similarIpos(ipo, allIpos, limit = 3) {
  if (!ipo || !allIpos?.length) return [];
  const sameSectorType = allIpos.filter(
    (i) => i.id !== ipo.id && i.type === ipo.type && i.sector && ipo.sector && i.sector === ipo.sector
  );
  const sameType = allIpos.filter((i) => i.id !== ipo.id && i.type === ipo.type);
  const pool = [...sameSectorType];
  for (const i of sameType) {
    if (!pool.find((p) => p.id === i.id)) pool.push(i);
  }
  return pool.slice(0, limit);
}

/** Escape text for HTML injection in prerender shells. */
export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildIpoCrawlSummaryHtml(ipo) {
  const name = escapeHtml(displayIpoName(ipo));
  const company = escapeHtml(ipo.company || name);
  const faqs = buildIpoFaqs(ipo);
  const strengths = (ipo.strengths || []).map((s) => `<li>${escapeHtml(s)}</li>`).join("");
  const risks = (ipo.risks || []).map((r) => `<li>${escapeHtml(r)}</li>`).join("");
  const faqHtml = faqs
    .map(
      (f) =>
        `<div><h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(f.answer)}</p></div>`
    )
    .join("");

  return `
<main id="seo-content" style="display:none" aria-hidden="true">
  <nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="${escapeHtml(
    TAB_PATHS[String(ipo.status || "").toLowerCase()] || "/"
  )}">${escapeHtml(ipo.status || "IPO")}</a> / <span>${name}</span></nav>
  <h1>${isInAllotmentWindow(ipo) ? `${company} IPO Allotment Status` : `${company} IPO Subscription &amp; Allotment`}</h1>
  <p>${escapeHtml(buildIpoDescription(ipo))}</p>
  <ul>
    <li>Status: ${escapeHtml(ipo.status || "—")}</li>
    <li>Type: ${escapeHtml(ipo.type || "—")}</li>
    <li>Sector: ${escapeHtml(ipo.sector || "—")}</li>
    <li>Open: ${escapeHtml(ipo.open || "TBA")}</li>
    <li>Close: ${escapeHtml(ipo.close || "TBA")}</li>
    <li>Allotment: ${escapeHtml(ipo.allotment || "TBA")}</li>
    <li>Listing: ${escapeHtml(ipo.listing || "TBA")}</li>
    <li>Subscription: ${(ipo.sub && (ipo.sub.overall ?? ipo.sub.total)) != null ? `${escapeHtml((ipo.sub && (ipo.sub.overall ?? ipo.sub.total)))}×` : "—"}</li>
    <li>Price band: ${
      ipo.priceMin != null && ipo.priceMax != null
        ? (ipo.priceMin === ipo.priceMax ? `₹${escapeHtml(ipo.priceMax)}` : `₹${escapeHtml(ipo.priceMin)}–₹${escapeHtml(ipo.priceMax)}`)
        : "—"
    }</li>
    <li>Lot size: ${escapeHtml(ipo.lot ?? "—")}</li>
    <li>Registrar: ${escapeHtml(ipo.registrar || "TBA")}</li>
  </ul>
  ${ipo.about ? `<p>${escapeHtml(ipo.about)}</p>` : ""}
  ${strengths ? `<h2>Strengths</h2><ul>${strengths}</ul>` : ""}
  ${risks ? `<h2>Risks</h2><ul>${risks}</ul>` : ""}
  <h2>FAQ</h2>
  ${faqHtml}
  <p>
    <a href="/market-demand">Live IPO Subscription</a> ·
    <a href="/subscriptions">Subscription</a> ·
    <a href="/allotment">Allotment</a> ·
    <a href="/financials">Financials</a>
  </p>
</main>`.trim();
}

export { HOME_TITLE, HOME_DESCRIPTION, DEFAULT_SITE_NAME };
