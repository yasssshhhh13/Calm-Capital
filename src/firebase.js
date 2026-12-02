// Firebase Authentication & Firestore Cloud Engine
import { initializeApp, getApps } from "firebase/app";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  onAuthStateChanged, signOut as fbSignOut
} from "firebase/auth";

function getFirebaseConfig() {
  return {
    apiKey: (typeof import.meta !== "undefined" && import.meta.env?.VITE_FIREBASE_API_KEY) || "AIzaSyDYbryWRXXfOMZu64dXhCsASffhDdLQY4A",
    authDomain: (typeof import.meta !== "undefined" && import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN) || "calmcapital-b6c7b.firebaseapp.com",
    projectId: (typeof import.meta !== "undefined" && import.meta.env?.VITE_FIREBASE_PROJECT_ID) || "calmcapital-b6c7b",
    storageBucket: (typeof import.meta !== "undefined" && import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET) || "calmcapital-b6c7b.firebasestorage.app",
    messagingSenderId: (typeof import.meta !== "undefined" && import.meta.env?.VITE_FIREBASE_MESSAGING_SENDER_ID) || "13342434531",
    appId: (typeof import.meta !== "undefined" && import.meta.env?.VITE_FIREBASE_APP_ID) || "1:13342434531:web:050a5b8dd4ea12e75911d6"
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

function journalDocUrl(config, userKey) {
  return `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/(default)/documents/forex_journals/${encodeURIComponent(userKey)}?key=${config.apiKey}`;
}

/**
 * Firestore rules (firestore.rules) only let a signed-in user read/write the
 * document whose id is their own sanitized email, so every request carries the
 * user's Firebase ID token. Returns null when there is no live Google session.
 */
async function journalAuthHeaders(emailOrUid) {
  const token = await getFirebaseIdToken(emailOrUid);
  return token ? { Authorization: `Bearer ${token}` } : null;
}

/**
 * Save user trading journal data to Google Cloud Firestore (via REST API).
 * Keyed by Gmail / UID. Persists accounts, trades, and rules across all devices.
 */
export async function saveUserForexJournal(emailOrUid, data) {
  const userKey = sanitizeUserKey(emailOrUid);
  const config = getFirebaseConfig();

  // Save to localStorage as instant offline cache
  try {
    localStorage.setItem(`calm_capital_forex_journal_${userKey}`, JSON.stringify(data));
  } catch { /* ignore */ }

  if (!config.apiKey || !config.projectId) {
    return true;
  }

  const authHeaders = await journalAuthHeaders(emailOrUid);
  if (!authHeaders) return false; // no live Google session: keep local only

  try {
    const url = journalDocUrl(config, userKey);
    const payloadString = JSON.stringify(data);
    const body = {
      fields: {
        payload: { stringValue: payloadString },
        userKey: { stringValue: userKey },
        updatedAt: { stringValue: new Date().toISOString() }
      }
    };

    const res = await fetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...authHeaders },
      body: JSON.stringify(body)
    });

    return res.ok;
  } catch (err) {
    console.warn("[Firestore REST] Save warning:", err?.message);
    return false;
  }
}

/**
 * Load user trading journal from Google Cloud Firestore (via REST API).
 */
export async function loadUserForexJournal(emailOrUid) {
  const userKey = sanitizeUserKey(emailOrUid);
  const config = getFirebaseConfig();

  // Try cloud first if keys exist and the user has a live Google session
  const authHeaders = config.apiKey && config.projectId ? await journalAuthHeaders(emailOrUid) : null;
  if (authHeaders) {
    try {
      const res = await fetch(journalDocUrl(config, userKey), { headers: authHeaders });
      if (res.ok) {
        const doc = await res.json();
        const rawPayload = doc?.fields?.payload?.stringValue;
        if (rawPayload) {
          const parsed = JSON.parse(rawPayload);
          try {
            localStorage.setItem(`calm_capital_forex_journal_${userKey}`, JSON.stringify(parsed));
          } catch { /* ignore */ }
          return parsed;
        }
      }
    } catch (err) {
      console.warn("[Firestore REST] Load warning:", err?.message);
    }
  }

  // Fallback to local cache
  try {
    const cached = localStorage.getItem(`calm_capital_forex_journal_${userKey}`);
    if (cached) return JSON.parse(cached);
  } catch { /* ignore */ }

  return null;
}

/**
 * Real-time cross-device listener: Polling sync for multi-device harmony
 */
export async function subscribeUserForexJournal(emailOrUid, callback) {
  const userKey = sanitizeUserKey(emailOrUid);
  const config = getFirebaseConfig();

  if (!config.apiKey || !config.projectId) {
    return () => {};
  }

  let lastUpdated = "";
  const interval = setInterval(async () => {
    try {
      const authHeaders = await journalAuthHeaders(emailOrUid);
      if (!authHeaders) return;
      const res = await fetch(journalDocUrl(config, userKey), { headers: authHeaders });
      if (res.ok) {
        const doc = await res.json();
        const updatedAt = doc?.fields?.updatedAt?.stringValue || "";
        if (updatedAt && updatedAt !== lastUpdated) {
          lastUpdated = updatedAt;
          const raw = doc?.fields?.payload?.stringValue;
          if (raw) {
            callback(JSON.parse(raw));
          }
        }
      }
    } catch { /* ignore */ }
  }, 20000); // 20s poll

  return () => clearInterval(interval);
}
