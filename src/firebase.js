// Firebase Authentication & Firestore Cloud Engine
import { initializeApp, getApps } from "firebase/app";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  onAuthStateChanged, signOut as fbSignOut
} from "firebase/auth";

const OWN_AUTH_HOSTS = new Set(["calmcapital.space"]);

function getFirebaseConfig() {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyDYbryWRXXfOMZu64dXhCsASffhDdLQY4A",
    // On our own domain the Google popup shows calmcapital.space: vercel.json
    // proxies /__/auth to Firebase, and that handler URL is an authorized
    // redirect URI on the OAuth client. Elsewhere (localhost, previews) use Firebase's.
    authDomain: OWN_AUTH_HOSTS.has(typeof location !== "undefined" ? location.hostname : "")
      ? location.hostname
      : import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "calmcapital-b6c7b.firebaseapp.com",
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "calmcapital-b6c7b",
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "calmcapital-b6c7b.firebasestorage.app",
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "13342434531",
    appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:13342434531:web:050a5b8dd4ea12e75911d6"
  };
}

let authInstance = null;
let googleProvider = null;

export function getFirebaseAuth() {
  if (authInstance) return authInstance;
  const config = getFirebaseConfig();
  if (config.apiKey && config.projectId) {
    const app = getApps().length ? getApps()[0] : initializeApp(config);
    authInstance = getAuth(app);
    googleProvider = new GoogleAuthProvider();
    googleProvider.setCustomParameters({ prompt: "select_account" });
  }
  return authInstance;
}

export function sanitizeUserKey(emailOrUid) {
  if (!emailOrUid || typeof emailOrUid !== "string") return "guest";
  return emailOrUid.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_");
}

/**
 * 1-Click Sign In with Google
 * Direct synchronous popup invocation to prevent mobile/desktop popup blockers.
 */
export async function signInWithFirebaseGoogle() {
  const auth = getFirebaseAuth();
  if (!auth || !googleProvider) {
    throw new Error("Firebase Authentication is not configured.");
  }

  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result?.user || null;
  } catch (err) {
    console.warn("[Firebase Auth] Google popup error:", err?.code, err?.message);
    // Phones and some browsers block popups: fall back to a full-page redirect.
    // The page reloads and completeRedirectSignIn() finishes the sign-in.
    if (err?.code === "auth/popup-blocked" || err?.code === "auth/operation-not-supported-in-this-environment" || err?.code === "auth/cancelled-popup-request") {
      try { sessionStorage.setItem("cc_google_redirect", "1"); } catch { /* ignore */ }
      await signInWithRedirect(auth, googleProvider);
      return null; // navigation in progress
    }
    throw err;
  }
}

/** Finish a redirect-based Google sign-in (returns the Firebase user or null). */
export async function completeRedirectSignIn() {
  try {
    const auth = getFirebaseAuth();
    if (!auth) return null;
    const result = await getRedirectResult(auth);
    return result?.user || null;
  } catch (err) {
    console.warn("[Firebase Auth] Redirect sign-in error:", err?.code, err?.message);
    return null;
  }
}

/** Subscribe to Firebase auth changes; callback receives the user (or null). */
export function onFirebaseAuthChange(callback) {
  const auth = getFirebaseAuth();
  if (!auth) { callback(null); return () => {}; }
  return onAuthStateChanged(auth, callback);
}

/**
 * Returns a Firebase ID token for the signed-in Google user, or null when there
 * is no live Firebase session (or it belongs to a different email than expected).
 * Server APIs verify this token, so cloud sync only works for real Google sessions.
 */
export async function getFirebaseIdToken(expectedEmail) {
  try {
    const auth = getFirebaseAuth();
    if (!auth) return null;
    if (typeof auth.authStateReady === "function") await auth.authStateReady();
    const current = auth.currentUser;
    if (!current) return null;
    if (expectedEmail && (current.email || "").toLowerCase() !== String(expectedEmail).toLowerCase()) {
      return null;
    }
    return await current.getIdToken();
  } catch (err) {
    console.warn("[Firebase Auth] Could not get ID token:", err?.code || err?.message);
    return null;
  }
}

/**
 * Sign Out from Firebase Session
 */
export async function signOutFirebase() {
  try {
    const auth = getFirebaseAuth();
    if (auth) await fbSignOut(auth);
  } catch (e) {
    console.warn("[Firebase Auth] Sign out error:", e);
  }
}

// ---------------------------------------------------------------------------
// Forex journal storage (Firestore REST + ID token).
//
// v2 (current): forex_journals_v2/{uid} - keyed by the Firebase account uid,
//   which is unique per Google account.
// legacy:       forex_journals/{sanitized email} - "john.doe@x" and
//   "john_doe@x" mapped to the same id, so two accounts could share a doc.
//
// Until the v2 rules are published (firestore.rules), Firestore answers 403
// for v2 and the app keeps using the legacy doc. Once they are live, a user's
// legacy journal is copied into v2 on first use - only if the email stored
// inside it is exactly theirs.
// ---------------------------------------------------------------------------
function docUrl(config, collection, key) {
  return `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/(default)/documents/${collection}/${encodeURIComponent(key)}?key=${config.apiKey}`;
}

const journalMode = new Map(); // uid -> "v2" | "legacy" (probed once per page load)

async function journalTarget(emailOrUid) {
  const config = getFirebaseConfig();
  if (!config.apiKey || !config.projectId) return null;
  const token = await getFirebaseIdToken(emailOrUid);
  if (!token) return null; // no live Google session: keep local only
  const headers = { Authorization: `Bearer ${token}` };
  const legacyKey = sanitizeUserKey(emailOrUid);
  const legacyUrl = docUrl(config, "forex_journals", legacyKey);
  const uid = getFirebaseAuth()?.currentUser?.uid;
  if (!uid) return { url: legacyUrl, key: legacyKey, headers, legacy: true };

  const v2Url = docUrl(config, "forex_journals_v2", uid);
  let mode = journalMode.get(uid);
  if (!mode) {
    try {
      const r = await fetch(v2Url, { headers });
      mode = r.status === 403 ? "legacy" : r.ok || r.status === 404 ? "v2" : null;
    } catch {
      mode = null;
    }
    if (!mode) return null; // network trouble: try again later
    journalMode.set(uid, mode);
  }
  return mode === "v2"
    ? { url: v2Url, key: uid, headers, legacy: false, legacyUrl }
    : { url: legacyUrl, key: legacyKey, headers, legacy: true };
}

const parsePayload = (doc) => {
  const raw = doc?.fields?.payload?.stringValue;
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
};

// One-time move: the legacy doc counts as this user's only if the email
// recorded inside it is exactly theirs (protects the collision case).
async function legacyJournalFor(target, emailOrUid) {
  if (target.legacy || !target.legacyUrl) return null;
  try {
    const r = await fetch(target.legacyUrl, { headers: target.headers });
    if (!r.ok) return null;
    const payload = parsePayload(await r.json());
    const want = String(emailOrUid || "").trim().toLowerCase();
    return payload && String(payload.email || "").trim().toLowerCase() === want ? payload : null;
  } catch {
    return null;
  }
}

const localJournalKey = (emailOrUid) => `calm_capital_forex_journal_${sanitizeUserKey(emailOrUid)}`;

/**
 * Load user trading journal (cloud first, local cache as fallback).
 */
export async function loadUserForexJournal(emailOrUid) {
  const target = await journalTarget(emailOrUid);
  if (target) {
    try {
      const res = await fetch(target.url, { headers: target.headers });
      let parsed = null;
      if (res.ok) parsed = parsePayload(await res.json());
      else if (res.status === 404) parsed = await legacyJournalFor(target, emailOrUid);
      if (parsed) {
        try { localStorage.setItem(localJournalKey(emailOrUid), JSON.stringify(parsed)); } catch { /* ignore */ }
        return parsed;
      }
    } catch (err) {
      console.warn("[Firestore REST] Load warning:", err?.message);
    }
  }
  try {
    const cached = localStorage.getItem(localJournalKey(emailOrUid));
    if (cached) return JSON.parse(cached);
  } catch { /* ignore */ }
  return null;
}

/**
 * Loss-free save: read the cloud copy, merge this device's journal into it,
 * and write back ONLY if nobody else wrote in between (Firestore precondition
 * on updateTime). If another device saved first, re-read and merge again.
 * Plain overwriting let a stale device bring back deleted trades.
 * Returns { ok, merged } (merged = what the cloud now holds).
 */
export async function syncUserForexJournal(emailOrUid, localData, merge) {
  try { localStorage.setItem(localJournalKey(emailOrUid), JSON.stringify(localData)); } catch { /* ignore */ }
  const config = getFirebaseConfig();
  if (!config.apiKey || !config.projectId) return { ok: true, merged: localData };

  for (let attempt = 0; attempt < 4; attempt++) {
    const target = await journalTarget(emailOrUid);
    if (!target) return { ok: false };
    try {
      const getRes = await fetch(target.url, { headers: target.headers });
      let remote = null;
      let precondition;
      if (getRes.status === 404) {
        precondition = "currentDocument.exists=false";
        remote = await legacyJournalFor(target, emailOrUid); // first save after the move
      } else if (getRes.ok) {
        const doc = await getRes.json();
        remote = parsePayload(doc);
        precondition = `currentDocument.updateTime=${encodeURIComponent(doc.updateTime)}`;
      } else {
        return { ok: false }; // never write blind after a failed read
      }

      const merged = { ...merge(localData, remote), email: localData.email };
      const body = {
        fields: {
          payload: { stringValue: JSON.stringify(merged) },
          userKey: { stringValue: target.key },
          updatedAt: { stringValue: new Date().toISOString() },
        },
      };
      const putRes = await fetch(`${target.url}&${precondition}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...target.headers },
        body: JSON.stringify(body),
      });
      if (putRes.ok) {
        try { localStorage.setItem(localJournalKey(emailOrUid), JSON.stringify(merged)); } catch { /* ignore */ }
        return { ok: true, merged };
      }
      // 400 FAILED_PRECONDITION / 409 ALREADY_EXISTS: another device saved first -> retry.
      if (![400, 409, 412].includes(putRes.status)) return { ok: false };
    } catch (err) {
      console.warn("[Firestore REST] Sync warning:", err?.message);
      return { ok: false };
    }
  }
  return { ok: false };
}

/**
 * Cross-device updates: poll the journal doc once a minute while the tab is
 * visible (and right away when it becomes visible again). Hidden tabs don't
 * poll, which keeps Firestore reads well inside the quota at scale.
 */
export async function subscribeUserForexJournal(emailOrUid, callback) {
  const config = getFirebaseConfig();
  if (!config.apiKey || !config.projectId) return () => {};

  let lastUpdated = "";
  let lastPoll = 0;
  const poll = async () => {
    if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
    if (Date.now() - lastPoll < 15000) return;
    lastPoll = Date.now();
    try {
      const target = await journalTarget(emailOrUid);
      if (!target) return;
      const res = await fetch(target.url, { headers: target.headers });
      if (res.ok) {
        const doc = await res.json();
        const updatedAt = doc?.fields?.updatedAt?.stringValue || "";
        if (updatedAt && updatedAt !== lastUpdated) {
          lastUpdated = updatedAt;
          const payload = parsePayload(doc);
          if (payload) callback(payload);
        }
      }
    } catch { /* ignore */ }
  };
  const interval = setInterval(poll, 60000);
  const onVisible = () => poll();
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    clearInterval(interval);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
