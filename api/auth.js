import fs from "fs";
import path from "path";
import { requireFirebaseUser, AuthError } from "./_lib/verifyFirebaseToken.js";
import { rateLimit } from "./_lib/rateLimit.js";

/**
 * Calm Capital - Family PAN Vault cloud sync
 *
 * Every request must carry a Firebase ID token (Authorization: Bearer <token>).
 * The vault key is derived from the token's verified Google email, never from
 * the request body, so a user can only read or write their own vault.
 *
 * Storage: Upstash / Vercel KV (cc:user:eml_<email>), with an in-memory and
 * local-file fallback for development.
 */

// In-memory cache across lambdas during execution
const memStore = new Map();

/**
 * Robustly normalizes and unwraps user data from cloud stores.
 * Handles nested stringifications, legacy array-wrapped accounts, and missing fields.
 */
function normalizeUserData(raw) {
  if (!raw) return null;
  let parsed = raw;

  // 1. Unwrap all nested JSON strings (handles double or triple stringification from KV)
  while (typeof parsed === "string") {
    const trimmed = parsed.trim();
    if (
      (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
      (trimmed.startsWith("[") && trimmed.endsWith("]"))
    ) {
      try {
        const next = JSON.parse(trimmed);
        if (next === parsed) break;
        parsed = next;
      } catch {
        break;
      }
    } else {
      break;
    }
  }

  // 2. If it was stored as an array (e.g. accounts array backup), extract the user object
  if (Array.isArray(parsed)) {
    const found = parsed.find(
      (item) => item && typeof item === "object" && !Array.isArray(item)
    );
    parsed = found || null;
  }

  // 3. Must be a plain object
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }

  // 4. Ensure array fields are actually arrays and objects are objects
  if (!Array.isArray(parsed.savedPans)) {
    if (typeof parsed.savedPans === "string") {
      try {
        parsed.savedPans = JSON.parse(parsed.savedPans);
      } catch {
        parsed.savedPans = [];
      }
    }
    if (!Array.isArray(parsed.savedPans)) {
      parsed.savedPans = [];
    }
  }

  if (!parsed.savedAllotments || typeof parsed.savedAllotments !== "object" || Array.isArray(parsed.savedAllotments)) {
    if (typeof parsed.savedAllotments === "string") {
      try {
        parsed.savedAllotments = JSON.parse(parsed.savedAllotments);
      } catch {
        parsed.savedAllotments = {};
      }
    }
    if (!parsed.savedAllotments || typeof parsed.savedAllotments !== "object" || Array.isArray(parsed.savedAllotments)) {
      parsed.savedAllotments = {};
    }
  }

  return parsed;
}

// Helper: Upstash / Vercel KV store
async function getKvClient() {
  // Dynamically find Redis REST URL and Token under any prefix (STORAGE, KV, UPSTASH, etc.)
  let url =
    process.env.KV_REST_API_URL ||
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.STORAGE_REST_API_URL ||
    process.env.STORAGE_URL;

  let token =
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.STORAGE_REST_API_TOKEN ||
    process.env.STORAGE_TOKEN;

  // If not found by known names, scan process.env for any matching REST API pair
  if (!url || !token) {
    for (const key of Object.keys(process.env)) {
      if (key.endsWith("_REST_API_URL") && !url) {
        url = process.env[key];
        const prefix = key.replace(/_REST_API_URL$/, "");
        token = token || process.env[`${prefix}_REST_API_TOKEN`];
      }
    }
  }

  if (url && token) {
    return {
      async get(key) {
        try {
          const res = await fetch(`${url}/get/${encodeURIComponent(key)}`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(8000)
          });
          // A failed read must not look like "no vault yet" (that would let a
          // device overwrite the real vault). Surface it as an error instead.
          if (!res.ok) throw new Error("KV get HTTP " + res.status);
          const data = await res.json();
          if (!data || data.result === null || data.result === undefined) return null;
          return normalizeUserData(data.result);
        } catch (e) {
          console.error("[KV GET Error]:", e.message);
          throw e;
        }
      },
      async set(key, val) {
        try {
          const clean = normalizeUserData(val) || val;
          const payload = typeof clean === "string" ? clean : JSON.stringify(clean);
          const res = await fetch(`${url}/set/${encodeURIComponent(key)}`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: payload,
            signal: AbortSignal.timeout(8000)
          });
          if (!res.ok) throw new Error("KV set HTTP " + res.status);
          return true;
        } catch (e) {
          console.error("[KV SET Error]:", e.message);
          return false;
        }
      }
    };
  }
  return null;
}

// Local filesystem fallback for dev or persistent container
function getLocalFileStore() {
  const filePath = path.resolve(process.cwd(), ".accounts-vault.json");
  return {
    read() {
      try {
        if (fs.existsSync(filePath)) {
          return JSON.parse(fs.readFileSync(filePath, "utf8"));
        }
      } catch {}
      return {};
    },
    write(data) {
      try {
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
      } catch {}
    }
  };
}

async function getUser(key) {
  // 1. Try KV
  const kv = await getKvClient();
  if (kv) {
    const rawUser = await kv.get(`cc:user:${key}`);
    // KV is the single source of truth in production: never fall back to a
    // per-lambda memory copy, which could be an older vault version.
    return normalizeUserData(rawUser);
  }

  // 2. Dev only (no KV configured): memStore
  if (memStore.has(key)) {
    const normalized = normalizeUserData(memStore.get(key));
    if (normalized) return normalized;
  }

  // 3. Try Local file store
  const local = getLocalFileStore().read();
  if (local[key]) {
    const normalized = normalizeUserData(local[key]);
    if (normalized) {
      memStore.set(key, normalized);
      return normalized;
    }
  }

  return null;
}

async function saveUser(key, userData) {
  const cleanUser = normalizeUserData(userData) || userData;

  // 1. Save to KV (production)
  const kv = await getKvClient();
  if (kv) {
    if (!(await kv.set(`cc:user:${key}`, cleanUser))) throw new Error("Vault save failed");
    return true;
  }
  memStore.set(key, cleanUser);

  // 2. Save to local file store
  const localStore = getLocalFileStore();
  const all = localStore.read();
  all[key] = cleanUser;
  localStore.write(all);

  return true;
}

const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const MAX_PANS = 25;
const MAX_ALLOTMENTS_BYTES = 200_000;

function vaultKey(email) {
  return "eml_" + email;
}

function publicUser(user) {
  const { passwordHash: _ignored, ...safe } = user || {};
  return safe;
}

function sanitizePans(pans) {
  if (!Array.isArray(pans)) return null;
  const out = [];
  const seen = new Set();
  for (const p of pans) {
    if (!p || typeof p !== "object") continue;
    const pan = String(p.pan || "").trim().toUpperCase();
    if (!PAN_RE.test(pan) || seen.has(pan)) continue;
    seen.add(pan);
    const clean = { pan };
    for (const field of ["id", "label", "name", "boid", "relation", "dpId", "clientId"]) {
      if (p[field] != null && p[field] !== "") clean[field] = String(p[field]).slice(0, 120);
    }
    out.push(clean);
    if (out.length >= MAX_PANS) break;
  }
  return out;
}

function sanitizeAllotments(allotments) {
  if (!allotments || typeof allotments !== "object" || Array.isArray(allotments)) return null;
  if (JSON.stringify(allotments).length > MAX_ALLOTMENTS_BYTES) return null;
  return allotments;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  let authed;
  try {
    authed = await requireFirebaseUser(req);
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 401;
    return res.status(status).json({ error: err.message || "Unauthorized" });
  }

  // Per-account cap (normal use is a few calls per visit): stops one runaway
  // tab or script from burning the shared KV quota for everyone.
  const gate = await rateLimit(`vault:${authed.uid || authed.email}`, { limit: 120, windowSec: 600 });
  if (!gate.ok) {
    res.setHeader("Retry-After", String(gate.retryAfter || 60));
    return res.status(429).json({ error: "Too many requests. Please wait a moment." });
  }

  const action = req.query?.action || req.body?.action || "get";
  const key = vaultKey(authed.email);

  try {
    if (action === "get") {
      const user = await getUser(key);
      if (!user) return res.status(404).json({ error: "Account not found." });
      return res.status(200).json({ success: true, user: publicUser(user) });
    }

    if (action === "sync") {
      if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        return res.status(405).json({ error: "Use POST for sync." });
      }
      const body = req.body || {};
      const pans = sanitizePans(body.pans);
      const allotments = sanitizeAllotments(body.allotments);
      if (body.allotments != null && allotments === null) {
        return res.status(413).json({ error: "Allotment data is too large." });
      }

      const now = new Date().toISOString();
      const user = (await getUser(key)) || {
        id: authed.uid,
        name: authed.name || authed.email.split("@")[0],
        mobile: null,
        email: authed.email,
        savedPans: [],
        savedAllotments: {},
        createdAt: now,
      };

      // Optimistic concurrency for the PAN list: a device must say which vault
      // version its edit is based on. If another device saved since then, the
      // write is refused (409) with the current vault, and the client re-merges
      // its own adds/deletes on top. This is what stops a stale device from
      // resurrecting a PAN deleted elsewhere (or wiping one added elsewhere).
      const currentVersion = Number(user.vaultVersion) || 0;
      if (body.pans != null) {
        if (pans === null) return res.status(400).json({ error: "Invalid PAN list." });
        const base = Number(body.baseVersion);
        if (body.baseVersion == null || !Number.isFinite(base) || base !== currentVersion) {
          return res.status(409).json({ conflict: true, user: publicUser(user), vaultVersion: currentVersion });
        }
      }

      user.email = authed.email;
      user.uid = authed.uid;
      if (!user.name && authed.name) user.name = authed.name;
      delete user.passwordHash;
      if (body.pans != null) {
        user.savedPans = pans;
        user.vaultVersion = currentVersion + 1;
        user.vaultUpdatedAt = now;
      }
      if (allotments) user.savedAllotments = { ...(user.savedAllotments || {}), ...allotments };
      user.lastLoginAt = now;

      await saveUser(key, user);

      return res.status(200).json({
        success: true,
        user: publicUser(user),
        savedPans: user.savedPans,
        vaultVersion: Number(user.vaultVersion) || 0,
        vaultUpdatedAt: user.vaultUpdatedAt,
      });
    }

    return res.status(400).json({ error: "Unknown action." });
  } catch (err) {
    console.error("[API Auth Error]:", err?.message || err);
    return res.status(500).json({ error: "Internal error. Please try again." });
  }
}
