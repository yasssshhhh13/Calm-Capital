import { requireFirebaseUser, AuthError } from "./_lib/verifyFirebaseToken.js";
import { rateLimit } from "./_lib/rateLimit.js";
import {
  ensureSyncKey, getUserLink, uidForKey, getInbox, storePost,
  cleanAccount, cleanTrade, MAX_TRADES_PER_POST,
} from "./_lib/mtSync.js";

/**
 * MT4 / MT5 → Forex journal sync (free; no third-party service).
 *
 *   POST {action:"push", key, account, trades}   from the Calm Capital Sync EA
 *   GET  ?action=pull                            signed in: synced accounts + trades
 *   POST {action:"key"} / {action:"rotate"}      signed in: show / replace my sync key
 */
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const body = req.method === "POST" && req.body && typeof req.body === "object" ? req.body : {};
  const action = req.query?.action || body.action || "";

  try {
    // ── From the EA (no Google session; the sync key identifies the user) ──
    if (action === "push") {
      if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
      const key = String(body.key || req.headers["x-calm-key"] || "");
      const uid = await uidForKey(key);
      if (!uid) return res.status(401).json({ error: "Unknown sync key. Copy it again from your Calm Capital journal." });
      const gate = await rateLimit(`mtp:${uid}`, { limit: 60, windowSec: 600 });
      if (!gate.ok) return res.status(429).json({ error: "Too many requests." });

      const account = cleanAccount(body.account);
      if (!account) return res.status(400).json({ error: "Bad account." });
      const raw = Array.isArray(body.trades) ? body.trades : [];
      if (raw.length > MAX_TRADES_PER_POST) return res.status(413).json({ error: `Send at most ${MAX_TRADES_PER_POST} trades per request.` });
      const trades = raw.map((t) => cleanTrade(t, account.login)).filter(Boolean);
      const out = await storePost(uid, account, trades);
      return res.status(200).json({ ok: true, accepted: trades.length, rejected: raw.length - trades.length, ...out });
    }

    // ── Everything else: signed-in Google user ──
    let user;
    try {
      user = await requireFirebaseUser(req);
    } catch (err) {
      const status = err instanceof AuthError ? err.status : 401;
      return res.status(status).json({ error: err.message || "Sign in with Google to continue." });
    }

    if (action === "pull") {
      const link = await getUserLink(user.uid);
      if (!link?.key) return res.status(200).json({ linked: false, accounts: {}, trades: [] });
      const inbox = await getInbox(user.uid);
      return res.status(200).json({ linked: true, accounts: inbox.accounts || {}, trades: inbox.trades || [], updatedAt: inbox.updatedAt || null });
    }

    if (action === "key" || action === "rotate") {
      if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
      const gate = await rateLimit(`mtk:${user.uid}`, { limit: 10, windowSec: 600 });
      if (!gate.ok) return res.status(429).json({ error: "Too many attempts. Please wait a few minutes." });
      const key = await ensureSyncKey(user.uid, user.email, action === "rotate");
      return res.status(200).json({ key });
    }

    return res.status(400).json({ error: "Unknown action." });
  } catch (err) {
    console.error("[API journal-sync]", err?.message || err);
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }
}
