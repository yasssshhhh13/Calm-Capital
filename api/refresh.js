import { exec } from "child_process";
import path from "path";
import { rateLimit, clientIp } from "./_lib/rateLimit.js";
import { getLiveSub } from "./_lib/liveSub.js";

// The workflow refreshes data every 30 min (GitHub cron + an external scheduler
// POSTing here). A manual trigger is only a nudge.
// Cap it so visitors cannot burn GitHub Actions minutes or hammer the PAT.
const GLOBAL_COOLDOWN = { limit: 1, windowSec: 900 }; // 1 dispatch / 15 min, site-wide
const PER_IP = { limit: 5, windowSec: 3600 };         // 5 attempts / hour / IP

let isScraping = false;

export default async function handler(req, res) {
  // GET ?action=live-sub: fast live subscription (about every 2-3 min while bidding).
  // Read-only and CDN-cached, so visitors never reach InvestorGain directly.
  if (req.method === "GET" && req.query?.action === "live-sub") {
    try {
      const data = await getLiveSub();
      res.setHeader("Cache-Control", "public, max-age=0, s-maxage=120, stale-while-revalidate=60");
      return res.status(200).json(data);
    } catch (err) {
      res.setHeader("Cache-Control", "public, max-age=0, s-maxage=30");
      return res.status(200).json({ at: new Date().toISOString(), source: "investorgain", ipos: {}, error: "unavailable" });
    }
  }
  // POST only: a GET (link preview, crawler, prefetch) must never trigger a workflow.
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (isScraping) {
    return res.status(429).json({ error: "Refresh already in progress. Please wait." });
  }

  const ipGate = await rateLimit(`refresh:ip:${clientIp(req)}`, PER_IP);
  if (!ipGate.ok) {
    res.setHeader("Retry-After", String(PER_IP.windowSec));
    return res.status(429).json({ error: "Too many refresh requests. Data also updates automatically every 30 minutes." });
  }
  const globalGate = await rateLimit("refresh:global", GLOBAL_COOLDOWN);
  if (!globalGate.ok) {
    res.setHeader("Retry-After", String(GLOBAL_COOLDOWN.windowSec));
    return res.status(429).json({ error: "A refresh was triggered recently. Latest data will appear shortly." });
  }

  // Check if we are running in Vercel Serverless environment
  if (process.env.VERCEL) {
    const pat = process.env.GITHUB_PAT;
    const owner = process.env.VERCEL_GIT_REPO_OWNER;
    const repo = process.env.VERCEL_GIT_REPO_SLUG;

    if (pat && owner && repo) {
      isScraping = true;
      console.log(`[API Refresh] Triggering GitHub workflow dispatch for ${owner}/${repo}...`);
      try {
        const fetchRes = await fetch(
          `https://api.github.com/repos/${owner}/${repo}/actions/workflows/update-ipo-data.yml/dispatches`,
          {
            method: "POST",
            signal: AbortSignal.timeout(8000),
            headers: {
              "Authorization": `Bearer ${pat}`,
              "Accept": "application/vnd.github+json",
              "X-GitHub-Api-Version": "2022-11-28",
              "User-Agent": "Vercel-Serverless-Refresh",
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              ref: "main"
            })
          }
        );

        isScraping = false;
        if (!fetchRes.ok) {
          const rawText = await fetchRes.text();
          console.error(`[API Refresh] GitHub API returned status ${fetchRes.status}: ${rawText}`);
          return res.status(502).json({ error: `Could not trigger data refresh (GitHub status ${fetchRes.status}).` });
        }

        return res.status(200).json({
          success: true,
          message: "GitHub Action workflow successfully triggered. The data will update in 1-2 minutes.",
          updatedAt: new Date().toISOString()
        });
      } catch (err) {
        isScraping = false;
        console.error("[API Refresh] Failed to trigger GitHub Action:", err);
        return res.status(500).json({ error: "Failed to trigger data refresh." });
      }
    } else {
      // Vercel environment but missing token or repository information
      return res.status(503).json({ error: "Manual refresh is not configured. Data updates automatically every 30 minutes." });
    }
  }

  // Local environment execution
  isScraping = true;
  console.log("[API Refresh] Starting local scraper...");

  const scriptPath = path.resolve(process.cwd(), "scripts", "scrape-ipo-data.mjs");
  
  exec(`"${process.execPath}" "${scriptPath}"`, (error, stdout, stderr) => {
    isScraping = false;
    if (error) {
      console.error("[API Refresh] Scraper failed:", error);
      console.error(stderr);
      return res.status(500).json({ error: "Scraper execution failed." });
    }
    console.log("[API Refresh] Scraper completed successfully.");
    return res.status(200).json({
      success: true,
      message: "Database refreshed successfully",
      updatedAt: new Date().toISOString()
    });
  });
}
