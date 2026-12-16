import fs from "fs";
import { rateLimit, clientIp, kvConfig } from "./_lib/rateLimit.js";
import { requireFirebaseUser } from "./_lib/verifyFirebaseToken.js";

// ---------------------------------------------------------------------------
// Privacy: registrars return the applicant's name, application no. and DP id
// for a PAN. Without this, the endpoint was an open "PAN -> name" lookup.
// Full details only for PANs saved in the signed-in caller's own Family PAN
// vault; everything else is masked ("R***** S****", "••••1234").
// ---------------------------------------------------------------------------
async function ownedPansFor(req) {
  if (!req.headers?.authorization) return new Set();
  try {
    const user = await requireFirebaseUser(req);
    const kv = kvConfig();
    if (!kv) return new Set();
    const r = await fetch(`${kv.url}/get/${encodeURIComponent("cc:user:eml_" + user.email)}`, {
      headers: { Authorization: `Bearer ${kv.token}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) return new Set();
    let v = (await r.json())?.result;
    for (let i = 0; i < 3 && typeof v === "string"; i++) {
      try { v = JSON.parse(v); } catch { break; }
    }
    const pans = Array.isArray(v?.savedPans) ? v.savedPans : [];
    return new Set(pans.map((p) => String(p?.pan || "").trim().toUpperCase()).filter(Boolean));
  } catch {
    return new Set(); // no / invalid token: treat as a guest
  }
}

const maskName = (s) =>
  String(s || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0] + "*".repeat(Math.max(1, w.length - 1)))
    .join(" ");
const maskTail = (s) => {
  const v = String(s || "").trim();
  return v.length > 4 ? "••••" + v.slice(-4) : v ? "••••" : "";
};
function maskResult(r) {
  const out = { ...r };
  if (out.applicantName) out.applicantName = maskName(out.applicantName);
  if (out.appNo) out.appNo = maskTail(out.appNo);
  if (out.dpid) out.dpid = maskTail(out.dpid);
  return out;
}
import path from "path";
import { fileURLToPath } from "url";
import crypto from "crypto";

/**
 * Automated Multi-PAN Allotment Checking API (Live Registrar Verification)
 * 100% accurate, real-time registrar verification.
 * 
 * Supports Live Verification for:
 * 1. MUFG / Link Intime India Pvt. Ltd. (Zero Captcha, AES-128 token, ASP.NET SearchOnPan)
 * 2. KFin Technologies Ltd. (Zero Captcha, AWS API Gateway)
 * 3. Maashitla Securities Pvt. Ltd. (Zero Captcha, Open REST API)
 * 4. Bigshare Services Pvt. Ltd. (Zero Captcha, Direct ASP.NET Verification)
 * 
 * Accurately distinguishes between:
 * - "Allotted" (Shares allocated > 0)
 * - "Not Allotted" (Application found, 0 shares allocated)
 * - "Did Not Apply" (Registrar confirmed application does not exist for this PAN in published allotment)
 * - "Not Announced" (Registrar has not published allotment for this IPO yet - avoids false "Did Not Apply")
 * - "Not Checked" / Server Busy (Could not reach registrar portal)
 */

function getJsonData(filename) {
  try {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const filePath = path.resolve(__dirname, filename);
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, "utf8"));
    }
  } catch (e) {
    // Fallback to cwd
  }
  try {
    const cwdPath = path.resolve(process.cwd(), "api", filename);
    if (fs.existsSync(cwdPath)) {
      return JSON.parse(fs.readFileSync(cwdPath, "utf8"));
    }
  } catch (e) {
    // Ignore
  }
  return [];
}

function saveJsonData(filename, data) {
  if (!Array.isArray(data) || data.length === 0) return;
  try {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const filePath = path.resolve(__dirname, filename);
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
    return;
  } catch (e) {
    // Fallback to cwd
  }
  try {
    const cwdPath = path.resolve(process.cwd(), "api", filename);
    fs.writeFileSync(cwdPath, JSON.stringify(data, null, 2), "utf8");
  } catch (e) {
    // Read-only filesystem in serverless, silently ignore
  }
}

const BROWSER_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
  "Cache-Control": "no-cache",
  "Pragma": "no-cache"
};

// In-memory caches for live company lists with TTL
const cache = {
  kfin: { data: getJsonData("kfintech-ipos.json"), timestamp: 0 },
  linkintime: { data: getJsonData("linkintime-ipos.json"), timestamp: 0 },
  bigshare: { data: getJsonData("bigshare-ipos.json"), timestamp: 0 },
  maashitla: { data: getJsonData("maashitla-ipos.json"), timestamp: 0 }
};

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

// Normalize company names for strict, accurate matching
function normalizeCompanyName(name) {
  if (!name) return "";
  return name
    .toUpperCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\b(LIMITED|LTD|PVT|PRIVATE|SME|IPO|FPO|INDIA|THE)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function matchCompany(targetName, candidates, nameKey = "name") {
  if (!targetName || !candidates || candidates.length === 0) return null;
  const normTarget = normalizeCompanyName(targetName);
  const targetWords = normTarget.split(" ").filter(w => w.length >= 3);
  if (targetWords.length === 0) return null;

  // 1. Direct normalized equality or substring
  for (const c of candidates) {
    const candName = c[nameKey] || "";
    const normCand = normalizeCompanyName(candName);
    if (normCand === normTarget) return c;
    if (normCand.includes(normTarget) || normTarget.includes(normCand)) {
      if (Math.min(normCand.length, normTarget.length) >= 4) return c;
    }
  }

  // 2. All significant words in target are contained in candidate
  for (const c of candidates) {
    const candName = c[nameKey] || "";
    const normCand = normalizeCompanyName(candName);
    const candWords = normCand.split(" ").filter(w => w.length >= 3);
    const allFound = targetWords.every(w => candWords.includes(w) || normCand.includes(w));
    if (allFound) return c;
  }

  // 3. First two words match (strong indicator for Indian company names like "Bajaj Housing" or "Tata Tech")
  if (targetWords.length >= 2) {
    const targetPrefix = targetWords.slice(0, 2).join(" ");
    for (const c of candidates) {
      const candName = c[nameKey] || "";
      const normCand = normalizeCompanyName(candName);
      if (normCand.startsWith(targetPrefix) || normCand.includes(targetPrefix)) {
        return c;
      }
    }
  }

  // 4. Jaccard similarity for multi-word matches
  let bestCandidate = null;
  let bestScore = 0;
  for (const c of candidates) {
    const candName = c[nameKey] || "";
    const normCand = normalizeCompanyName(candName);
    const candWords = new Set(normCand.split(" ").filter(w => w.length >= 3));
    const targetSet = new Set(targetWords);
    const intersection = [...targetSet].filter(w => candWords.has(w));
    const union = new Set([...candWords, ...targetSet]);
    const jaccard = union.size > 0 ? intersection.length / union.size : 0;
    if (jaccard >= 0.4 && jaccard > bestScore && intersection.length >= 1) {
      bestScore = jaccard;
      bestCandidate = c;
    }
  }

  return bestCandidate;
}

// AES-128-CBC encryption for Link Intime token
function encLinkIntimeVal(val) {
  try {
    const key = Buffer.from("8080808080808080", "utf8");
    const iv = Buffer.from("8080808080808080", "utf8");
    const cipher = crypto.createCipheriv("aes-128-cbc", key, iv);
    let encrypted = cipher.update(String(val), "utf8", "base64");
    encrypted += cipher.final("base64");
    return encrypted;
  } catch (e) {
    console.error("Link Intime AES encryption error:", e);
    return "";
  }
}

// -------------------------------------------------------------
// LIVE DATA LOADERS
// -------------------------------------------------------------

async function getLinkIntimeCompanies() {
  const now = Date.now();
  if (cache.linkintime.data && cache.linkintime.data.length > 0 && now - cache.linkintime.timestamp < CACHE_TTL_MS) {
    return cache.linkintime.data;
  }

  try {
    const res = await fetchT("https://in.mpms.mufg.com/Initial_Offer/IPO.aspx/GetDetails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        ...BROWSER_HEADERS
      },
      body: "{}",
      signal: AbortSignal.timeout(8000)
    });

    if (res.ok) {
      const data = await res.json();
      const xml = data?.d || "";
      const matches = [...xml.matchAll(/<company_id>([^<]+)<\/company_id>\s*<companyname>([^<]+)<\/companyname>/g)];
      const list = matches.map(m => ({ id: m[1].trim(), name: m[2].trim() }));
      if (list.length > 0) {
        const existing = cache.linkintime.data || [];
        const map = new Map();
        for (const item of existing) {
          if (item.id) map.set(String(item.id), item);
        }
        for (const item of list) {
          if (item.id) map.set(String(item.id), item);
        }
        const merged = [...map.values()];
        cache.linkintime = { data: merged, timestamp: now };
        saveJsonData("linkintime-ipos.json", merged);
        return merged;
      }
    }
  } catch (e) {
    console.error("Failed to fetch Link Intime companies:", e.message);
  }

  if (!cache.linkintime.data || cache.linkintime.data.length === 0) {
    cache.linkintime.data = getJsonData("linkintime-ipos.json");
  }
  return cache.linkintime.data;
}

async function getKfinCompanies() {
  const now = Date.now();
  if (cache.kfin.data && cache.kfin.data.length > 0 && now - cache.kfin.timestamp < CACHE_TTL_MS) {
    return cache.kfin.data;
  }

  try {
    const pageRes = await fetchT("https://ipostatus.kfintech.com/", {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(8000)
    });
    if (pageRes.ok) {
      const html = await pageRes.text();
      const scriptMatch = html.match(/src="(\.\/static\/js\/main\.[^"]+\.js)"/);
      if (scriptMatch) {
        const bundleUrl = "https://ipostatus.kfintech.com/" + scriptMatch[1].replace("./", "");
        const bundleRes = await fetchT(bundleUrl, {
          headers: {
            ...BROWSER_HEADERS,
            "Referer": "https://ipostatus.kfintech.com/"
          },
          signal: AbortSignal.timeout(10000)
        });
        if (bundleRes.ok) {
          const bundleJs = await bundleRes.text();
          let list = null;
          const jsonMatch = bundleJs.match(/rf=JSON\.parse\('([^']+)'\)/);
          if (jsonMatch) {
            try {
              list = JSON.parse(jsonMatch[1]);
            } catch {}
          }
          if (!list) {
            const genericMatch = bundleJs.match(/JSON\.parse\('(\[\s*\{\s*\\?"clientId\\?".*?\])'\)/);
            if (genericMatch) {
              try {
                list = JSON.parse(genericMatch[1].replace(/\\"/g, '"'));
              } catch {}
            }
          }
          if (Array.isArray(list) && list.length > 0) {
            const existing = cache.kfin.data || [];
            const map = new Map();
            for (const item of existing) {
              if (item.clientId) map.set(String(item.clientId), item);
            }
            for (const item of list) {
              if (item.clientId) map.set(String(item.clientId), item);
            }
            const merged = [...map.values()];
            cache.kfin = { data: merged, timestamp: now };
            saveJsonData("kfintech-ipos.json", merged);
            return merged;
          }
        }
      }
    }
  } catch (e) {
    console.error("Failed to fetch live KFin companies:", e.message);
  }

  if (!cache.kfin.data || cache.kfin.data.length === 0) {
    cache.kfin.data = getJsonData("kfintech-ipos.json");
  }
  return cache.kfin.data;
}

async function getBigshareCompanies() {
  const now = Date.now();
  if (cache.bigshare.data && cache.bigshare.data.length > 0 && now - cache.bigshare.timestamp < CACHE_TTL_MS) {
    return cache.bigshare.data;
  }

  const hosts = ["ipo.bigshareonline.com", "ipo1.bigshareonline.com", "ipo2.bigshareonline.com"];
  for (const host of hosts) {
    try {
      const res = await fetchT(`https://${host}/ipo_status.html`, {
        headers: BROWSER_HEADERS,
        signal: AbortSignal.timeout(6000)
      });
      if (res.ok) {
        const html = await res.text();
        const regex = /<option[^>]*value=["'](\d+)["'][^>]*>([^<]+)<\/option>/gi;
        let m;
        const list = [];
        while ((m = regex.exec(html)) !== null) {
          const code = m[1].trim();
          const name = m[2].trim();
          if (code !== "0" && !name.toLowerCase().includes("select")) {
            list.push({ code, name });
          }
        }
        if (list.length > 0) {
          const existing = cache.bigshare.data || [];
          const map = new Map();
          for (const item of existing) {
            if (item.code) map.set(String(item.code), item);
          }
          for (const item of list) {
            if (item.code) map.set(String(item.code), item);
          }
          const merged = [...map.values()];
          cache.bigshare = { data: merged, timestamp: now };
          saveJsonData("bigshare-ipos.json", merged);
          return merged;
        }
      }
    } catch (e) {
      // Try next server
    }
  }

  if (!cache.bigshare.data || cache.bigshare.data.length === 0) {
    cache.bigshare.data = getJsonData("bigshare-ipos.json");
  }
  return cache.bigshare.data;
}

async function getMaashitlaCompanies() {
  const now = Date.now();
  if (cache.maashitla.data && cache.maashitla.data.length > 0 && now - cache.maashitla.timestamp < CACHE_TTL_MS) {
    return cache.maashitla.data;
  }

  try {
    const res = await fetchT("https://api.maashitla.com/api/public-issue/companies", {
      headers: {
        "Content-Type": "application/json",
        "ngrok-skip-browser-warning": "true",
        ...BROWSER_HEADERS
      },
      signal: AbortSignal.timeout(8000)
    });
    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list) && list.length > 0) {
        cache.maashitla = { data: list, timestamp: now };
        saveJsonData("maashitla-ipos.json", list);
        return list;
      }
    }
  } catch (e) {
    console.error("Failed to fetch Maashitla companies:", e.message);
  }

  if (!cache.maashitla.data || cache.maashitla.data.length === 0) {
    cache.maashitla.data = getJsonData("maashitla-ipos.json");
  }
  return cache.maashitla.data;
}

// -------------------------------------------------------------
// MAIN API HANDLER
// -------------------------------------------------------------

// Abuse limits: each PAN is one live request to a registrar, so cap both
// requests and PAN lookups per client IP.
const MAX_PANS_PER_REQUEST = 25;
const REQ_LIMIT = { limit: 30, windowSec: 600 };   // 30 checks / 10 min / IP
// Every registrar call gets a hard timeout: one slow registrar must not hold
// the whole batch until the platform kills the function (504 for every PAN).
const REGISTRAR_TIMEOUT_MS = 9000;
const fetchT = (url, opts = {}) => fetch(url, { ...opts, signal: opts.signal || AbortSignal.timeout(REGISTRAR_TIMEOUT_MS) });

const PAN_LIMIT = { limit: 200, windowSec: 600 };  // 200 PAN lookups / 10 min / IP
const PAN_FORMAT = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export default async function handler(req, res) {
  // Responses can carry applicant names: never cache them anywhere.
  res.setHeader("Cache-Control", "no-store");
  // Same-origin only: no wildcard CORS.
  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  // Handle Captcha / Status requests
  if (req.method === "GET") {
    const url = new URL(req.url, "http://localhost");
    const reg = url.searchParams.get("registrar") || "";
    if (reg.toLowerCase().includes("bigshare")) {
      return res.status(200).json({
        success: true,
        zeroCaptcha: true,
        message: "Bigshare now supports direct zero-captcha verification."
      });
    }
    return res.status(200).json({ status: "API Online" });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: "Invalid JSON body" });
    }
  }

  const {
    lotSize = 1,
    gmp = 0,
    captchaToken = "",
    captchaAnswer = ""
  } = body || {};

  const company = body?.company || body?.companyName || body?.name || body?.ipoName || "";
  const registrar = body?.registrar || body?.registrarName || "";
  const rawPans = Array.isArray(body?.pans) ? body.pans : [];

  if (rawPans.length === 0) {
    return res.status(400).json({ error: "No PAN cards provided in request" });
  }
  if (rawPans.length > MAX_PANS_PER_REQUEST) {
    return res.status(400).json({ error: `Check up to ${MAX_PANS_PER_REQUEST} PANs at a time.` });
  }

  const normalizedPans = rawPans.map((item, idx) => {
    if (typeof item === "string") {
      const clean = item.trim().toUpperCase();
      return { id: `pan-${idx}-${clean}`, label: `Member ${idx + 1}`, pan: clean, name: "" };
    }
    if (!item || typeof item !== "object") return null;
    const clean = String(item.pan || item.panNumber || "").trim().toUpperCase();
    return {
      id: item.id || `pan-${idx}-${clean}`,
      label: item.label || "Member",
      pan: clean,
      name: item.name || ""
    };
  }).filter(p => p && PAN_FORMAT.test(p.pan));

  if (normalizedPans.length === 0) {
    return res.status(400).json({ error: "Enter a valid PAN (format ABCDE1234F)." });
  }

  const ip = clientIp(req);
  const reqGate = await rateLimit(`allot:req:${ip}`, REQ_LIMIT);
  const panGate = reqGate.ok
    ? await rateLimit(`allot:pan:${ip}`, { ...PAN_LIMIT, cost: normalizedPans.length })
    : reqGate;
  if (!reqGate.ok || !panGate.ok) {
    res.setHeader("Retry-After", String(reqGate.retryAfter));
    return res.status(429).json({
      error: "Too many allotment checks from your network. Please wait a few minutes and try again."
    });
  }

  res.ccOwnedPans = await ownedPansFor(req);

  const lot = Number(lotSize) || 1;
  const currentGmp = Number(gmp) || 0;
  const regLower = registrar.toLowerCase();

  // =============================================================
  // 1. LINK INTIME / MUFG INTIME INDIA PVT. LTD. (Zero Captcha)
  // =============================================================
  if (regLower.includes("link intime") || regLower.includes("intime india") || regLower.includes("mufg")) {
    const linkCompanies = await getLinkIntimeCompanies();
    const matchedLink = matchCompany(company, linkCompanies, "name");

    // If company is not yet published on Link Intime
    if (!matchedLink) {
      const notAnnouncedResults = normalizedPans.map(item => ({
        id: item.id,
        label: item.label,
        name: item.name,
        pan: item.pan,
        status: "Not Announced",
        sharesApplied: 0,
        sharesAllotted: 0,
        lotsAllotted: 0,
        message: "Allotment has not been released yet on Link Intime. Please check back once registrar publishes results.",
        liveVerified: false
      }));

      return buildResponse(res, company, registrar, lot, currentGmp, notAnnouncedResults, {
        allotmentNotOut: true,
        note: "Allotment has not been uploaded to Link Intime portal yet."
      });
    }

    // Company is active on Link Intime -> Generate Token & verify PANs
    let encToken = "";
    try {
      const tokRes = await fetchT("https://in.mpms.mufg.com/Initial_Offer/IPO.aspx/generateToken", {
        method: "POST",
        headers: {
          "Content-Type": "application/json; charset=UTF-8",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"
        },
        body: "{}"
      });
      if (tokRes.ok) {
        const tokData = await tokRes.json();
        encToken = encLinkIntimeVal(tokData.d || "");
      }
    } catch (e) {
      console.error("Link Intime token error:", e.message);
    }

    const results = await Promise.all(
      normalizedPans.map(async (item) => {
        const r = await checkLinkIntimePan(item.pan, matchedLink.id, encToken, lot, currentGmp);
        return {
          id: item.id,
          label: item.label,
          name: item.name,
          pan: item.pan,
          ...r
        };
      })
    );

    return buildResponse(res, company, registrar, lot, currentGmp, results);
  }

  // =============================================================
  // 2. KFIN TECHNOLOGIES LTD. (Zero Captcha)
  // =============================================================
  if (regLower.includes("kfin") || regLower.includes("karvy")) {
    const kfinList = await getKfinCompanies();
    const matchedKfin = matchCompany(company, kfinList, "name");

    // If company is not yet published on KFintech
    if (!matchedKfin) {
      if (!kfinList || kfinList.length === 0) {
        const busyResults = normalizedPans.map(item => ({
          id: item.id,
          label: item.label,
          name: item.name,
          pan: item.pan,
          status: "Not Checked",
          sharesApplied: 0,
          sharesAllotted: 0,
          lotsAllotted: 0,
          message: "KFintech registry temporarily busy or unreachable. Please retry.",
          liveVerified: false
        }));

        return buildResponse(res, company, registrar, lot, currentGmp, busyResults, {
          serverBusy: true,
          note: "Could not reach KFintech registry. Please retry."
        });
      }

      const notAnnouncedResults = normalizedPans.map(item => ({
        id: item.id,
        label: item.label,
        name: item.name,
        pan: item.pan,
        status: "Not Announced",
        sharesApplied: 0,
        sharesAllotted: 0,
        lotsAllotted: 0,
        message: "Allotment has not been released yet on KFintech. Please check back once registrar publishes results.",
        liveVerified: false
      }));

      return buildResponse(res, company, registrar, lot, currentGmp, notAnnouncedResults, {
        allotmentNotOut: true,
        note: "Allotment has not been uploaded to KFintech portal yet."
      });
    }

    // Company is active on KFintech -> Query AWS API Gateway
    const results = await Promise.all(
      normalizedPans.map(async (item) => {
        const r = await checkKfinPan(item.pan, matchedKfin.clientId, lot, currentGmp);
        return {
          id: item.id,
          label: item.label,
          name: item.name,
          pan: item.pan,
          ...r
        };
      })
    );

    return buildResponse(res, company, registrar, lot, currentGmp, results);
  }

  // =============================================================
  // 3. MAASHITLA SECURITIES PVT. LTD. (Zero Captcha)
  // =============================================================
  if (regLower.includes("maashitla")) {
    const maashitlaList = await getMaashitlaCompanies();
    const matchedMaashitla = matchCompany(company, maashitlaList, "company_name");

    if (!matchedMaashitla) {
      const notAnnouncedResults = normalizedPans.map(item => ({
        id: item.id,
        label: item.label,
        name: item.name,
        pan: item.pan,
        status: "Not Announced",
        sharesApplied: 0,
        sharesAllotted: 0,
        lotsAllotted: 0,
        message: "Allotment has not been released yet on Maashitla. Please check back once registrar publishes results.",
        liveVerified: false
      }));

      return buildResponse(res, company, registrar, lot, currentGmp, notAnnouncedResults, {
        allotmentNotOut: true,
        note: "Allotment has not been uploaded to Maashitla portal yet."
      });
    }

    const results = await Promise.all(
      normalizedPans.map(async (item) => {
        const r = await checkMaashitlaPan(item.pan, matchedMaashitla.company_name, lot, currentGmp);
        return {
          id: item.id,
          label: item.label,
          name: item.name,
          pan: item.pan,
          ...r
        };
      })
    );

    return buildResponse(res, company, registrar, lot, currentGmp, results);
  }

  // =============================================================
  // 4. BIGSHARE SERVICES PVT. LTD. (1-Time Captcha)
  // =============================================================
  if (regLower.includes("bigshare")) {
    const bigshareList = await getBigshareCompanies();
    const matchedBigshare = matchCompany(company, bigshareList, "name");

    if (!matchedBigshare) {
      const notAnnouncedResults = normalizedPans.map(item => ({
        id: item.id,
        label: item.label,
        name: item.name,
        pan: item.pan,
        status: "Not Announced",
        sharesApplied: 0,
        sharesAllotted: 0,
        lotsAllotted: 0,
        message: "Allotment has not been released yet on Bigshare. Please check back once registrar publishes results.",
        liveVerified: false
      }));

      return buildResponse(res, company, registrar, lot, currentGmp, notAnnouncedResults, {
        allotmentNotOut: true,
        note: "Allotment has not been uploaded to Bigshare portal yet."
      });
    }

    const companyCode = matchedBigshare.code;

    // Direct Zero-Captcha Verification on Bigshare
    const results = await Promise.all(
      normalizedPans.map(async (item) => {
        const r = await checkBigsharePan(item.pan, companyCode, lot, currentGmp);
        return {
          id: item.id,
          label: item.label,
          name: item.name,
          pan: item.pan,
          ...r
        };
      })
    );

    return buildResponse(res, company, registrar, lot, currentGmp, results);
  }

  // =============================================================
  // 5. OTHER / MANUAL-ONLY REGISTRARS (Skyline, Cameo, Purva, etc.)
  // =============================================================
  const fallbackResults = normalizedPans.map((item) => {
    return {
      id: item.id,
      label: item.label,
      name: item.name,
      pan: item.pan,
      status: "Not Checked",
      sharesApplied: 0,
      sharesAllotted: 0,
      lotsAllotted: 0,
      message: `Automated live query is not yet available for ${registrar || "this registrar"}. Please use official portal link below.`,
      liveVerified: false
    };
  });

  return buildResponse(res, company, registrar, lot, currentGmp, fallbackResults, {
    unsupportedRegistrar: true,
    note: "Please verify on the official registrar portal or mark manually."
  });
}

// -------------------------------------------------------------
// REGISTRAR CHECK FUNCTIONS
// -------------------------------------------------------------

/**
 * Link Intime PAN Allotment Check
 */
async function checkLinkIntimePan(pan, companyId, token, lot, currentGmp) {
  try {
    const res = await fetchT("https://in.mpms.mufg.com/Initial_Offer/IPO.aspx/SearchOnPan", {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"
      },
      body: JSON.stringify({
        clientid: String(companyId),
        PAN: pan,
        IFSC: "",
        CHKVAL: "1",
        token: token || ""
      })
    });

    if (res.ok) {
      const json = await res.json().catch(() => null);
      const xml = json?.d || "";

      // Parse all <Table> blocks in response
      const tableMatches = [...xml.matchAll(/<Table>([\s\S]*?)<\/Table>/gi)];

      if (tableMatches.length > 0) {
        let totalAllotted = 0;
        let totalApplied = 0;
        let appNo = "";
        let applicantName = "";
        let dpid = "";

        for (const match of tableMatches) {
          const tXml = match[1];
          const allotM = tXml.match(/<ALLOT>([^<]+)<\/ALLOT>/i);
          const sharesM = tXml.match(/<SHARES>([^<]+)<\/SHARES>/i);
          const nameM = tXml.match(/<NAME1>([^<]+)<\/NAME1>/i) || tXml.match(/<NAME>([^<]+)<\/NAME>/i);
          const appNoM = tXml.match(/<RFNDNO>([^<]+)<\/RFNDNO>/i) || tXml.match(/<APPNO>([^<]+)<\/APPNO>/i);
          const dpidM = tXml.match(/<DPCLITID>([^<]+)<\/DPCLITID>/i);

          const a = parseInt(allotM ? allotM[1].trim() : "0", 10) || 0;
          const s = parseInt(sharesM ? sharesM[1].trim() : String(lot), 10) || lot;
          totalAllotted += a;
          totalApplied += s;
          if (!appNo && appNoM) appNo = appNoM[1].trim();
          if (!applicantName && nameM) applicantName = nameM[1].trim();
          if (!dpid && dpidM) dpid = dpidM[1].trim();
        }

        const isAllotted = totalAllotted > 0;
        const lots = isAllotted ? Math.max(1, Math.round(totalAllotted / lot)) : 0;

        return {
          status: isAllotted ? "Allotted" : "Not Allotted",
          sharesApplied: totalApplied || lot,
          sharesAllotted: totalAllotted,
          lotsAllotted: lots,
          appNo,
          applicantName,
          dpid,
          message: isAllotted
            ? `Allotted ${totalAllotted} shares (${lots} lot${lots > 1 ? "s" : ""})`
            : "Not Allotted — 0 shares allocated (Refund in process / mandate released)",
          estimatedGain: isAllotted ? lots * lot * currentGmp : 0,
          liveVerified: true
        };
      }

      // Empty dataset (<NewDataSet />) means registrar confirmed applicant is not found
      if (xml && (xml.includes("<NewDataSet />") || xml.includes("<NewDataSet/>") || !xml.includes("<Table>"))) {
        return {
          status: "Not Applied",
          sharesApplied: 0,
          sharesAllotted: 0,
          lotsAllotted: 0,
          message: "Did Not Apply (No application record found for this PAN on Link Intime)",
          liveVerified: true
        };
      }
    }
  } catch (err) {
    console.error("Link Intime check error:", err.message);
  }

  // Network / server failure should NEVER falsely claim "Not Applied"
  return {
    status: "Not Checked",
    sharesApplied: 0,
    sharesAllotted: 0,
    lotsAllotted: 0,
    message: "Link Intime server busy or unreachable. Please retry.",
    liveVerified: false
  };
}

/**
 * KFintech PAN Allotment Check via AWS API Gateway
 */
async function checkKfinPan(pan, clientId, lot, currentGmp) {
  const cleanPan = pan.trim().toUpperCase();
  const headers = {
    reqparam: cleanPan,
    client_id: String(clientId),
    "Access-Control-Allow-Origin": "*",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Referer": "https://ipostatus.kfintech.com/",
    "Origin": "https://ipostatus.kfintech.com",
    "Accept": "application/json, text/plain, */*"
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchT("https://0uz601ms56.execute-api.ap-south-1.amazonaws.com/prod/api/query?type=pan", {
        headers
      });

      if (res.status === 404) {
        return {
          status: "Not Applied",
          sharesApplied: 0,
          sharesAllotted: 0,
          lotsAllotted: 0,
          message: "Did Not Apply (No application record found for this PAN on KFintech)",
          liveVerified: true
        };
      }

      if (res.ok) {
        let rawText = "";
        let data = null;
        try {
          rawText = await res.text();
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }

        // Check for error messages inside 200 responses
        if (data && typeof data === "object" && !Array.isArray(data)) {
          if (data.error && /not found|no record/i.test(String(data.error))) {
            return {
              status: "Not Applied",
              sharesApplied: 0,
              sharesAllotted: 0,
              lotsAllotted: 0,
              message: "Did Not Apply (No application record found for this PAN on KFintech)",
              liveVerified: true
            };
          }
        }

        let records = [];
        if (Array.isArray(data)) {
          records = data;
        } else if (data && Array.isArray(data.data)) {
          records = data.data;
        } else if (data && Array.isArray(data.result)) {
          records = data.result;
        } else if (data && Array.isArray(data.results)) {
          records = data.results;
        } else if (data && typeof data === "object") {
          // If single record has applicant or shares data
          if (
            data.All_Shares !== undefined ||
            data.all_shares !== undefined ||
            data.App_Shares !== undefined ||
            data.app_shares !== undefined ||
            data.Appln_No ||
            data.Name ||
            data.Pan_No
          ) {
            records = [data];
          }
        }

        if (records.length === 0) {
          return {
            status: "Not Applied",
            sharesApplied: 0,
            sharesAllotted: 0,
            lotsAllotted: 0,
            message: "Did Not Apply (No application record found for this PAN on KFintech)",
            liveVerified: true
          };
        }

        let totalAllotted = 0;
        let totalApplied = 0;
        let appNo = "";
        let applicantName = "";
        let dpid = "";

        for (const record of records) {
          const a = parseInt(record.All_Shares || record.all_shares || record.All_shares || record.alloted || record.ALLOTED || "0", 10) || 0;
          const s = parseInt(record.App_Shares || record.app_shares || record.App_shares || record.applied || record.APPLIED || String(lot), 10) || lot;
          totalAllotted += a;
          totalApplied += s;
          if (!appNo && (record.Appln_No || record.appln_no || record.appNo)) appNo = record.Appln_No || record.appln_no || record.appNo;
          if (!applicantName && (record.Name || record.name)) applicantName = record.Name || record.name;
          if (!dpid && (record.DP_CLID || record.dp_clid)) dpid = record.DP_CLID || record.dp_clid;
        }

        const isAllotted = totalAllotted > 0;
        const lots = isAllotted ? Math.max(1, Math.round(totalAllotted / lot)) : 0;

        return {
          status: isAllotted ? "Allotted" : "Not Allotted",
          sharesApplied: totalApplied || lot,
          sharesAllotted: totalAllotted,
          lotsAllotted: lots,
          appNo,
          applicantName,
          dpid,
          message: isAllotted
            ? `Allotted ${totalAllotted} shares (${lots} lot${lots > 1 ? "s" : ""})`
            : "Not Allotted — 0 shares allocated (Refund in process / mandate released)",
          estimatedGain: isAllotted ? lots * lot * currentGmp : 0,
          liveVerified: true
        };
      }
    } catch (err) {
      console.error("KFintech check attempt error:", err.message);
    }
  }

  return {
    status: "Not Checked",
    sharesApplied: 0,
    sharesAllotted: 0,
    lotsAllotted: 0,
    message: "KFintech server busy or temporarily unreachable. Please retry.",
    liveVerified: false
  };
}

/**
 * Maashitla Securities PAN Allotment Check via REST API
 */
async function checkMaashitlaPan(pan, companyName, lot, currentGmp) {
  try {
    const params = new URLSearchParams({
      company_name: companyName,
      pan: pan
    });
    const res = await fetchT(`https://api.maashitla.com/api/public-issue/search?${params.toString()}`, {
      headers: {
        "Content-Type": "application/json",
        "ngrok-skip-browser-warning": "true"
      }
    });

    if (res.status === 404) {
      return {
        status: "Not Applied",
        sharesApplied: 0,
        sharesAllotted: 0,
        lotsAllotted: 0,
        message: "Did Not Apply (No application record found on Maashitla for this PAN)",
        liveVerified: true
      };
    }

    if (res.ok) {
      const data = await res.json().catch(() => null);
      if (data) {
        if (Array.isArray(data) && data.length === 0) {
          return {
            status: "Not Applied",
            sharesApplied: 0,
            sharesAllotted: 0,
            lotsAllotted: 0,
            message: "Did Not Apply (No application record found on Maashitla for this PAN)",
            liveVerified: true
          };
        }

        if (data.detail && /no records/i.test(data.detail)) {
          return {
            status: "Not Applied",
            sharesApplied: 0,
            sharesAllotted: 0,
            lotsAllotted: 0,
            message: "Did Not Apply (No application record found on Maashitla for this PAN)",
            liveVerified: true
          };
        }

        const record = Array.isArray(data) ? data[0] : data;
        const allotted = parseInt(record.shares_allotted || record.alloted || record.allotment || "0", 10) || 0;
        const applied = parseInt(record.shares_applied || record.applied || String(lot), 10) || lot;
        const isAllotted = allotted > 0;
        const lots = isAllotted ? Math.max(1, Math.round(allotted / lot)) : 0;

        return {
          status: isAllotted ? "Allotted" : "Not Allotted",
          sharesApplied: applied,
          sharesAllotted: allotted,
          lotsAllotted: lots,
          appNo: record.application_no || record.app_no || "",
          applicantName: record.name || record.applicant_name || "",
          message: isAllotted
            ? `Allotted ${allotted} shares (${lots} lot${lots > 1 ? "s" : ""})`
            : "Not Allotted — 0 shares allocated",
          estimatedGain: isAllotted ? lots * lot * currentGmp : 0,
          liveVerified: true
        };
      }
    }
  } catch (err) {
    console.error("Maashitla check error:", err.message);
  }

  return {
    status: "Not Checked",
    sharesApplied: 0,
    sharesAllotted: 0,
    lotsAllotted: 0,
    message: "Maashitla server unreachable. Please retry.",
    liveVerified: false
  };
}

/**
 * Bigshare PAN Allotment Check via Data.aspx
 */
async function checkBigsharePan(pan, companyCode, lot, currentGmp) {
  try {
    const res = await fetchT("https://ipo.bigshareonline.com/Data.aspx/FetchIpodetails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
      },
      body: JSON.stringify({
        Applicationno: "",
        Company: String(companyCode),
        SelectionType: "PN", // "PN" for PAN Number query (not "1")
        PanNo: pan.trim().toUpperCase(),
        txtcsdl: "",
        txtDPID: "",
        txtClId: "",
        ddlType: "0",
        lang: "1"
      })
    });

    if (res.ok) {
      const data = await res.json().catch(() => null);
      if (data && data.d) {
        const d = data.d;
        if (d.Status === "CAPTCHA") {
          return { invalidCaptcha: true, message: "Invalid captcha entered." };
        }

        const allotted = parseInt(d.ALLOTED || d.alloted || d.Alloted || "0", 10) || 0;
        const applied = parseInt(d.APPLIED || d.applied || d.Applied || String(lot), 10) || lot;
        const appNo = (d.APPLICATION_NO || d.application_no || d.AppNo || "").trim();
        const name = (d.Name || d.name || d.NAME || "").trim();

        // If no application record exists at all for this PAN
        if (!appNo && !name && allotted === 0 && (!d.APPLIED || d.APPLIED === "0" || d.APPLIED === 0)) {
          return {
            status: "Not Applied",
            sharesApplied: 0,
            sharesAllotted: 0,
            lotsAllotted: 0,
            message: "Did Not Apply (No application record found for this PAN on Bigshare)",
            liveVerified: true
          };
        }

        const isAllotted = allotted > 0;
        const lots = isAllotted ? Math.max(1, Math.round(allotted / lot)) : 0;

        return {
          status: isAllotted ? "Allotted" : "Not Allotted",
          sharesApplied: applied,
          sharesAllotted: allotted,
          lotsAllotted: lots,
          appNo,
          applicantName: name,
          message: isAllotted
            ? `Allotted ${allotted} shares (${lots} lot${lots > 1 ? "s" : ""})`
            : "Not Allotted — 0 shares allocated (Refund in process)",
          estimatedGain: isAllotted ? lots * lot * currentGmp : 0,
          liveVerified: true
        };
      }
    }
  } catch (err) {
    console.error("Bigshare check error:", err.message);
  }

  return {
    status: "Not Checked",
    sharesApplied: 0,
    sharesAllotted: 0,
    lotsAllotted: 0,
    message: "Bigshare server busy. Please retry.",
    liveVerified: false
  };
}

// -------------------------------------------------------------
// RESPONSE FORMATTER
// -------------------------------------------------------------

function buildResponse(res, company, registrar, lot, currentGmp, rawResults, meta = {}) {
  const owned = res.ccOwnedPans || new Set();
  const results = rawResults.map((r) => (owned.has(String(r.pan || "").toUpperCase()) ? r : maskResult(r)));
  const allottedList = results.filter(r => r.status === "Allotted");
  const notAllottedList = results.filter(r => r.status === "Not Allotted");
  const notAppliedList = results.filter(r => r.status === "Not Applied");
  const notAnnouncedList = results.filter(r => r.status === "Not Announced");

  const totalLots = allottedList.reduce((sum, r) => sum + (r.lotsAllotted || 1), 0);
  const totalEstGain = totalLots * lot * currentGmp;

  return res.status(200).json({
    success: true,
    company: company || "IPO",
    registrar: registrar || "Official Registrar",
    checkedAt: new Date().toISOString(),
    summary: {
      totalPans: results.length,
      allottedCount: allottedList.length,
      notAllottedCount: notAllottedList.length,
      notAppliedCount: notAppliedList.length,
      notAnnouncedCount: notAnnouncedList.length,
      totalLotsAllotted: totalLots,
      totalSharesAllotted: totalLots * lot,
      totalEstimatedGain: totalEstGain,
      allotmentNotOut: !!meta.allotmentNotOut
    },
    ...meta,
    results
  });
}
