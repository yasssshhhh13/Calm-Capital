// Automated Data Sanitization & Synchronization Service
//
// Ensures data integrity across public/ipos.json and public/live-data.json:
// 1. Live IST Status calculation (Upcoming, Open, Closed, Listed)
// 2. Protection against premature listing prices on unlisted IPOs
// 3. Removal of false 0 GMPs for unpriced or draft IPOs
// 4. Guaranteed chronology and mathematical consistency (priceMax + gmp = estListing)

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { fixUpcomingIssueSizes } from "./fix-upcoming-issue-sizes.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const IPOS_PATH = path.join(ROOT, "public", "ipos.json");
const LIVE_DATA_PATH = path.join(ROOT, "public", "live-data.json");

export function sanitizeAndSync() {
  console.log("\n========================================================");
  console.log("  CALM CAPITAL — AUTOMATED DATA SANITIZATION & SYNC      ");
  console.log("========================================================\n");

  if (!fs.existsSync(IPOS_PATH) || !fs.existsSync(LIVE_DATA_PATH)) {
    console.error("Required data files not found.");
    return false;
  }

  // Automatically guarantee all upcoming IPO issue sizes and DRHP facts are reconciled
  fixUpcomingIssueSizes();

  const ipos = JSON.parse(fs.readFileSync(IPOS_PATH, "utf8"));
  const liveData = JSON.parse(fs.readFileSync(LIVE_DATA_PATH, "utf8"));
  const today = new Date();

  let statusChanges = 0;
  let listingPriceCleanups = 0;
  let gmpCleanups = 0;
  let estListingFixes = 0;
  let issueSizeFixes = 0;
  let verificationFixes = 0;

  function computeLiveStatus(ipo) {
    const isFutureOrOpen = (ipo.listing && today < new Date(ipo.listing + "T10:00:00+05:30")) ||
      (ipo.close && today < new Date(ipo.close + "T16:50:00+05:30")) ||
      (ipo.open && today < new Date(ipo.open + "T00:00:00+05:30"));

    if (isFutureOrOpen) {
      if (ipo.listedAt != null) { ipo.listedAt = null; listingPriceCleanups++; }
      if (ipo.currentPrice != null) { ipo.currentPrice = null; }
    }

    if (ipo.listedAt != null || ipo.currentPrice != null) return "Listed";
    if (!ipo.open) return "Upcoming";

    const d = (s) => new Date(s + "T00:00:00+05:30");
    const open = d(ipo.open);
    if (today < open) return "Upcoming";
    if (!ipo.close) return "Open";

    const closeDeadline = new Date(ipo.close + "T16:50:00+05:30");
    if (today < closeDeadline) return "Open";
    if (!ipo.listing) return "Closed";

    const listingTime = new Date(ipo.listing + "T10:00:00+05:30");
    if (today < listingTime) return "Closed";
    return "Listed";
  }

  const cleanNameStr = (s) => {
    if (!s) return "";
    return s
      .replace(/\s*(?:BSE\s+SME|NSE\s+SME|NSE\s+Emerge|BSE|NSE|SME|IPO)?\s*C?ALLOTT?ED\b/gi, "")
      .replace(/\s+(?:BSE|NSE)\s+SME/i, "")
      .replace(/\s+NSE\s+Emerge/i, "")
      .replace(/\s+/g, " ")
      .trim();
  };

  for (const ipo of ipos) {
    // 0. Name Hygiene: Strip corrupt ALLOTTED/CALLOTTED/SMECALLOTTED suffixes
    if (ipo.name) ipo.name = cleanNameStr(ipo.name);
    if (ipo.company) ipo.company = cleanNameStr(ipo.company);
    if (ipo.about && /allott?ed/i.test(ipo.about)) {
      ipo.about = ipo.about.replace(/\s*(?:BSE\s+SME|NSE\s+SME|NSE\s+Emerge|BSE|NSE|SME|IPO)?\s*C?ALLOTT?ED\b/gi, "");
    }

    // 0b. Self-heal impossible data instead of letting one bad record block the
    // whole refresh: an inverted price band is swapped; a later timetable date
    // that falls before an earlier one is dropped (shown as TBA until a source
    // supplies the right one).
    if (ipo.priceMin != null && ipo.priceMax != null && Number(ipo.priceMin) > Number(ipo.priceMax)) {
      [ipo.priceMin, ipo.priceMax] = [ipo.priceMax, ipo.priceMin];
      console.log(`[HEAL] "${ipo.name}" price band was inverted — swapped`);
    }
    {
      const order = ["open", "close", "allotment", "refund", "demat", "listing"];
      let prev = null;
      for (const k of order) {
        const v = ipo[k];
        if (!v) continue;
        if (prev && v < prev) {
          console.log(`[HEAL] "${ipo.name}" ${k} ${v} is before an earlier stage (${prev}) — cleared`);
          ipo[k] = null;
          continue;
        }
        prev = v;
      }
    }

    // 1. Status Sync
    const expectedStatus = computeLiveStatus(ipo);
    if (ipo.status !== expectedStatus) {
      console.log(`[STATUS SYNC] "${ipo.name}" (${ipo.id}): ${ipo.status} -> ${expectedStatus}`);
      ipo.status = expectedStatus;
      statusChanges++;
    }

    // 2. Listing Price Protection
    if (ipo.status !== "Listed") {
      if (ipo.listedAt != null || ipo.currentPrice != null) {
        ipo.listedAt = null;
        ipo.currentPrice = null;
        listingPriceCleanups++;
      }
    }

    // 3. GMP Hygiene: Draft or unpriced IPOs must not have 0 GMP
    if ((ipo.priceMax == null || ipo.open == null) && ipo.gmp === 0) {
      ipo.gmp = null;
      ipo.estListing = null;
      ipo.trend = "stable";
      gmpCleanups++;
    }

    // 4. Mathematical Consistency: estListing = priceMax + gmp
    if (ipo.priceMax != null && typeof ipo.gmp === "number") {
      const expectedEst = ipo.priceMax + ipo.gmp;
      if (ipo.estListing !== expectedEst) {
        ipo.estListing = expectedEst;
        estListingFixes++;
      }
    } else if (ipo.priceMax == null || ipo.gmp == null) {
      if (ipo.status !== "Listed" && ipo.estListing != null) {
        ipo.estListing = null;
        estListingFixes++;
      }
    }

    // 5. Issue Size Hygiene & Mathematical Integrity
    if (ipo.issueSize != null) {
      if (ipo.ofs != null && Math.abs(ipo.ofs - ipo.issueSize) < 0.1) {
        // 100% OFS issue
        ipo.freshIssue = 0;
      } else if (ipo.freshIssue != null && Math.abs(ipo.freshIssue - ipo.issueSize) < 0.1) {
        // 100% Fresh issue
        ipo.ofs = 0;
      } else if (ipo.type === "Mainboard" && ipo.freshIssue != null && ipo.freshIssue > 0 && ipo.freshIssue < 10 && ipo.issueSize >= 50) {
        if (ipo.ofs != null && ipo.ofs > 0 && ipo.issueSize > ipo.ofs) {
          ipo.freshIssue = Number((ipo.issueSize - ipo.ofs).toFixed(2));
        } else {
          ipo.freshIssue = ipo.issueSize;
          ipo.ofs = 0;
        }
        issueSizeFixes++;
      } else if (ipo.type === "SME" && ipo.freshIssue != null && ipo.freshIssue > 0 && ipo.freshIssue < 1 && ipo.issueSize >= 10) {
        if (ipo.ofs != null && ipo.ofs > 0 && ipo.issueSize > ipo.ofs) {
          ipo.freshIssue = Number((ipo.issueSize - ipo.ofs).toFixed(2));
        } else {
          ipo.freshIssue = ipo.issueSize;
          ipo.ofs = 0;
        }
        issueSizeFixes++;
      }
    }

    if (ipo.issueSize == null && ipo.freshIssue != null) {
      ipo.issueSize = Number(ipo.freshIssue) + Number(ipo.ofs || 0);
      issueSizeFixes++;
    } else if (ipo.freshIssue != null && ipo.issueSize != null && ipo.issueSize < ipo.freshIssue) {
      ipo.issueSize = Number(ipo.freshIssue) + Number(ipo.ofs || 0);
      issueSizeFixes++;
    }

    // Component balancing
    if (ipo.issueSize != null) {
      if (ipo.freshIssue != null && ipo.freshIssue > 0 && (ipo.ofs == null || ipo.ofs === 0) && ipo.issueSize > ipo.freshIssue) {
        ipo.ofs = Number((ipo.issueSize - ipo.freshIssue).toFixed(2));
        issueSizeFixes++;
      } else if (ipo.ofs != null && ipo.ofs > 0 && (ipo.freshIssue == null || ipo.freshIssue === 0) && ipo.issueSize > ipo.ofs) {
        ipo.freshIssue = Number((ipo.issueSize - ipo.ofs).toFixed(2));
        issueSizeFixes++;
      }
    }

    // A value we hold but nobody has confirmed is "unverified" — never stamp it
    // "verified" without a source (this used to label DRHP placeholders verified).
    if (ipo.issueSize != null && ipo.verification?.issueSize?.status === "pending") {
      ipo.verification.issueSize = { status: "unverified", value: ipo.issueSize, sources: [], updatedAt: new Date().toISOString() };
      verificationFixes++;
    }
    for (const [field, v] of Object.entries(ipo.verification || {})) {
      if (v && v.status === "verified" && Array.isArray(v.sources) && v.sources.join("+") === "drhp+prospectus") {
        ipo.verification[field] = { ...v, status: "unverified", sources: [] };
        verificationFixes++;
      }
    }
  }

  // 6. Clean Live Overlay Store (live-data.json)
  let liveCleanups = 0;
  if (liveData && liveData.ipos) {
    if (liveData.ipos["bonfigloli-transmissions"]) {
      delete liveData.ipos["bonfigloli-transmissions"];
      liveCleanups++;
    }

    for (const [id, patch] of Object.entries(liveData.ipos)) {
      const baseIpo = ipos.find((i) => i.id === id);
      if (!baseIpo) continue;

      if (baseIpo.status !== "Listed") {
        if (patch.listedAt != null || patch.currentPrice != null) {
          delete patch.listedAt;
          delete patch.currentPrice;
          liveCleanups++;
        }
      }

      if ((baseIpo.priceMax == null || baseIpo.open == null) && patch.gmp === 0) {
        delete patch.gmp;
        delete patch.estListing;
        liveCleanups++;
      }

      // If base IPO has null GMP and patch has 0 GMP without estListing or with same priceMax, clear false 0
      if (baseIpo.gmp == null && patch.gmp === 0) {
        delete patch.gmp;
        delete patch.estListing;
        liveCleanups++;
      }

      // Keep live verification synchronized with verified base values
      if (baseIpo.verification) {
        if (!patch.verification) patch.verification = {};
        if (baseIpo.verification.issueSize?.status === "verified") {
          patch.verification.issueSize = baseIpo.verification.issueSize;
        }
        if (baseIpo.verification.freshIssue?.status === "verified") {
          patch.verification.freshIssue = baseIpo.verification.freshIssue;
        }
        if (baseIpo.verification.ofs?.status === "verified") {
          patch.verification.ofs = baseIpo.verification.ofs;
        }
      }
    }
  }

  // Write changes back to disk
  fs.writeFileSync(IPOS_PATH, JSON.stringify(ipos, null, 2) + "\n", "utf8");
  fs.writeFileSync(LIVE_DATA_PATH, JSON.stringify(liveData, null, 2) + "\n", "utf8");

  console.log(`[SUMMARY]`);
  console.log(`  - Status synchronizations: ${statusChanges}`);
  console.log(`  - Listing price protections: ${listingPriceCleanups}`);
  console.log(`  - False 0 GMP cleanups: ${gmpCleanups}`);
  console.log(`  - EstListing recalculations: ${estListingFixes}`);
  console.log(`  - Issue size synchronizations: ${issueSizeFixes}`);
  console.log(`  - Verification unmaskings: ${verificationFixes}`);
  console.log(`  - Live overlay cleanups: ${liveCleanups}`);
  console.log("  Automated sanitization completed successfully.\n");
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  sanitizeAndSync();
}
