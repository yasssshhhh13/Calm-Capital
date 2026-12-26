import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from "react";
import { cleanPanList, samePans, readJson, writeJson, readLocalPans, readVaultBase, localPansKey, vaultBaseKey, reconcileVaultOnce, recordLocalEdit } from "./vaultSync.js";
import { signInWithFirebaseGoogle, signOutFirebase, getFirebaseIdToken, completeRedirectSignIn, onFirebaseAuthChange } from "./firebase.js";

/**
 * Calm Capital - Google & Firebase Authentication Engine
 * Sole Authentication Method: Official Google (Gmail) Sign-In
 * 
 * 100% Optional for users:
 * - Indian IPOs & Forex News: Fully public (no login required).
 * - Discipline Trading Journal: Gated with Google (Gmail) login.
 * - Family PAN Vault: Stored locally by default, syncs to Google account upon sign in.
 */

const SESSION_STORAGE_KEY = "calmcapital_user_session";

// Immediately eradicate all legacy non-Google local storage authentication keys on module import
try {
  localStorage.removeItem("calmcapital_accounts");
  localStorage.removeItem("calmcapital_users");
  const rawSession = localStorage.getItem(SESSION_STORAGE_KEY);
  if (rawSession) {
    try {
      const parsed = JSON.parse(rawSession);
      if (!parsed || parsed.authProvider !== "google" || !parsed.email) {
        localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  }
} catch {
  /* ignore */
}

export function cleanUserObj(u) {
  if (!u) return null;
  let parsed = u;
  while (typeof parsed === "string") {
    try {
      const next = JSON.parse(parsed);
      if (next === parsed) break;
      parsed = next;
    } catch {
      break;
    }
  }
  if (Array.isArray(parsed)) {
    parsed = parsed.find((item) => item && typeof item === "object" && !Array.isArray(item)) || parsed[0];
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  if (!Array.isArray(parsed.savedPans)) {
    if (typeof parsed.savedPans === "string") {
      try { parsed.savedPans = JSON.parse(parsed.savedPans); } catch { parsed.savedPans = []; }
    }
    if (!Array.isArray(parsed.savedPans)) parsed.savedPans = [];
  }
  return parsed;
}

function getStoredSession() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = cleanUserObj(JSON.parse(raw));
    // Strictly enforce Google / Gmail authentication only
    if (!parsed || parsed.authProvider !== "google" || !parsed.email) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    // The per-account list is the truth; the session copy can be older (another
    // tab may have saved its session after this one edited the list).
    const email = String(parsed.email).toLowerCase();
    if (localStorage.getItem(localPansKey(email)) != null) parsed.savedPans = readLocalPans(email);
    else writeJson(localPansKey(email), cleanPanList(parsed.savedPans));
    return parsed;
  } catch {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    return null;
  }
}

function saveStoredSession(session) {
  try {
    if (session && session.authProvider === "google") {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch (e) {
    console.error("Failed to persist session:", e);
  }
}


// Fetch this user's vault from the cloud.
// Returns {status: "ok", user} | {status: "missing"} (no vault yet) | {status: "error"}.
// Requires a live Firebase Google session; the server derives the vault from the token.
async function fetchCloudUser(email) {
  if (!email) return { status: "error" };
  const token = await getFirebaseIdToken(email);
  if (!token) return { status: "error" };
  try {
    const res = await fetch("/api/auth?action=get", { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 404) return { status: "missing" };
    if (!res.ok) return { status: "error" };
    const data = await res.json();
    return data?.user ? { status: "ok", user: data.user } : { status: "error" };
  } catch (err) {
    console.warn("[Cloud Sync] Failed to fetch vault:", err?.message || err);
    return { status: "error" };
  }
}

// Push the PAN list (versioned) and/or allotments.
// Returns {status: "ok", user} | {status: "conflict", user} | {status: "error"}.
async function pushCloudVault(email, { pans, baseVersion, allotments } = {}) {
  if (!email) return { status: "error" };
  const token = await getFirebaseIdToken(email);
  if (!token) return { status: "error" };
  const body = { action: "sync" };
  if (pans) { body.pans = pans; body.baseVersion = baseVersion; }
  if (allotments) body.allotments = allotments;
  try {
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (res.status === 409 && data?.user) return { status: "conflict", user: data.user };
    if (res.ok && data?.user) return { status: "ok", user: data.user };
    return { status: "error" };
  } catch (err) {
    console.warn("[Cloud Sync] Failed to save vault:", err?.message || err);
    return { status: "error" };
  }
}

// Asynchronously triggers the institutional welcome email upon user sign-in (Strictly 1-time ever per email)
function triggerWelcomeEmail(email, name) {
  if (!email) return;
  try {
    const cleanEmail = email.toLowerCase().trim();
    // v2: the old flag was set before sending, so a failed send was never retried.
    // The server keeps its own once-per-email record, so retries never send twice.
    const sentKey = `calmcapital_welcome_v2_${cleanEmail}`;
    const alreadySent = localStorage.getItem(sentKey);
    if (alreadySent) return;

    getFirebaseIdToken(cleanEmail).then((token) => {
      if (!token) return null; // only real Google sessions can trigger the email
      return fetch("/api/send-welcome-email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: "{}"
      });
    }).then(async (res) => {
      if (!res) return;
      const data = await res.json();
      if (data?.alreadySent || data?.success) {
        localStorage.setItem(sentKey, "true");
      }
    }).catch((err) => {
      console.warn("[Welcome Email Trigger]:", err?.message || err);
    });
  } catch {
    /* ignore */
  }
}


const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getStoredSession());
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalInitialTab, setAuthModalInitialTab] = useState("signin");

  const userRef = useRef(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // Keep session in sync locally
  useEffect(() => {
    if (user && user.authProvider === "google") {
      saveStoredSession(user);
    } else if (!user) {
      saveStoredSession(null);
    } else {
      setUser(null);
      saveStoredSession(null);
    }
  }, [user]);

  // ---- Family PAN vault sync engine (logic in ./vaultSync.js) ----
  // Jobs run one at a time so two syncs from this tab never race each other.
  const vaultQueueRef = useRef(Promise.resolve());
  const enqueueVault = useCallback((job) => {
    const run = vaultQueueRef.current
      .then(job, job)
      .catch((e) => console.warn("[Vault Sync]", e?.message || e));
    vaultQueueRef.current = run;
    return run;
  }, []);

  const applyVaultToState = useCallback((email, pans, cloudUser) => {
    writeJson(localPansKey(email), pans);
    setUser((prev) => {
      if (!prev || (prev.email || "").toLowerCase() !== email) return prev;
      let nextAllot = prev.savedAllotments;
      if (cloudUser?.savedAllotments && typeof cloudUser.savedAllotments === "object") {
        const merged = { ...cloudUser.savedAllotments, ...(prev.savedAllotments || {}) };
        if (JSON.stringify(merged) !== JSON.stringify(prev.savedAllotments || {})) nextAllot = merged;
      }
      if (samePans(prev.savedPans, pans) && nextAllot === prev.savedAllotments) return prev;
      return { ...prev, savedPans: pans, savedAllotments: nextAllot };
    });
  }, []);

  const reconcileVault = useCallback((rawEmail) => enqueueVault(() => reconcileVaultOnce(String(rawEmail || "").toLowerCase(), {
    fetchCloud: fetchCloudUser,
    pushCloud: (email, pans, baseVersion) => pushCloudVault(email, { pans, baseVersion }),
    storage: localStorage,
    isActive: (email) => (userRef.current?.email || "").toLowerCase() === email,
    apply: applyVaultToState,
  })), [enqueueVault, applyVaultToState]);

  // Sync on sign-in / page load, when the tab comes back into view, and every
  // 5 minutes while visible, so a change on another device shows up here.
  useEffect(() => {
    if (!user?.email) return;
    const email = user.email.toLowerCase();
    reconcileVault(email);
    let last = Date.now();
    const onFocus = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 30000) return;
      last = Date.now();
      reconcileVault(email);
    };
    const iv = setInterval(() => {
      if (document.visibilityState === "visible") { last = Date.now(); reconcileVault(email); }
    }, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    const onOnline = () => reconcileVault(email); // push edits made while offline
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [user?.email, reconcileVault]);

  const openAuthModal = useCallback((mode = "signin") => {
    setAuthModalInitialTab(mode);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  /**
   * 1-Click Sign In with Google / Gmail (Firebase Powered + Strict Account Isolation)
   */
  // Turn a verified Firebase Google user into the app session (popup or redirect).
  const finishGoogleAccount = useCallback(async (googleUser) => {
    if (!googleUser) return null;
    const cleanEmail = (googleUser.email || "").toLowerCase();
    const cleanName = googleUser.displayName || cleanEmail.split("@")[0] || "Trader";
    const photoURL = googleUser.photoURL || "";
    const now = new Date().toISOString();

    // Show this account's cached list at once; the vault sync (reconcileVault)
    // then merges in the cloud copy. Never mixes in another account's data.
    const cachedPans = readLocalPans(cleanEmail);
    const cachedAllotments = readJson(`calmcapital_family_allotments_${cleanEmail}`, {});

    const account = {
      id: googleUser.uid || ("google_" + Date.now()),
      uid: googleUser.uid || ("google_" + Date.now()),
      name: cleanName,
      email: cleanEmail,
      photoURL: photoURL,
      authProvider: "google",
      createdAt: now,
      lastLoginAt: now,
      savedPans: cachedPans,
      savedAllotments: cachedAllotments && typeof cachedAllotments === "object" ? cachedAllotments : {}
    };

    saveStoredSession(account);
    try { localStorage.removeItem("calmcapital_family_pans"); } catch { /* ignore */ }
    setUser(account);

    if (cleanEmail) {
      reconcileVault(cleanEmail);
      triggerWelcomeEmail(cleanEmail, cleanName);
    }

    return account;
  }, [reconcileVault]);

  const signInWithGoogle = useCallback(async () => {
    let googleUser = null;
    try {
      googleUser = await signInWithFirebaseGoogle();
    } catch (fbErr) {
      console.warn("Firebase Google login error:", fbErr?.message || fbErr);
      throw fbErr;
    }
    return finishGoogleAccount(googleUser); // null while a redirect is in progress
  }, [finishGoogleAccount]);

  // True only when a live Firebase Google session matches the signed-in email.
  // Without it nothing can reach the cloud (journal, PAN vault), so the UI must say so.
  const [cloudLinked, setCloudLinked] = useState(false);
  const [cloudChecked, setCloudChecked] = useState(false);
  useEffect(() => {
    const unsub = onFirebaseAuthChange((fbUser) => {
      const email = (userRef.current?.email || "").toLowerCase();
      setCloudLinked(!!fbUser && !!email && (fbUser.email || "").toLowerCase() === email);
      setCloudChecked(true);
    });
    return () => unsub && unsub();
  }, [user?.email]);

  // Complete a redirect sign-in after the page comes back from Google.
  useEffect(() => {
    let flagged = false;
    try { flagged = sessionStorage.getItem("cc_google_redirect") === "1"; sessionStorage.removeItem("cc_google_redirect"); } catch { /* ignore */ }
    if (!flagged) return;
    completeRedirectSignIn().then((fbUser) => { if (fbUser) finishGoogleAccount(fbUser); });
  }, [finishGoogleAccount]);

  /**
   * Direct Gmail Connect (REMOVED from the UI: it created a session with no
   * Google proof, so nothing could sync). Kept only so old callers don't crash. (In-Modal fallback + Strict Account Isolation)
   */
  const signInWithGmailAddress = useCallback(async () => {
    throw new Error("Please use “Continue with Google” — typed emails can't be verified or synced.");
  }, []);

  /**
   * Sign Out. Also removes this account's PAN cache from the device, so the
   * next person on a shared laptop/phone can't see it (the cloud keeps it).
   */
  const signOut = useCallback(() => {
    const email = (userRef.current?.email || "").toLowerCase();
    signOutFirebase();
    setUser(null);
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      localStorage.removeItem("calmcapital_accounts");
      localStorage.removeItem("calmcapital_family_pans");
      localStorage.removeItem("calmcapital_family_allotments");
      // Remove this account's cached PANs only when the cloud already has
      // them (local == last synced copy), so unsynced edits are never lost.
      if (email) {
        const base = readVaultBase(email);
        if (base && samePans(base.pans, readLocalPans(email))) {
          localStorage.removeItem(localPansKey(email));
          localStorage.removeItem(vaultBaseKey(email));
        }
      }
    } catch { /* ignore */ }
  }, []);

  /**
   * A local PAN edit (add / edit / delete / clear): save on this device at
   * once, then sync it to the cloud with the delete-safe merge.
   */
  const updatePans = useCallback((fn) => {
    const currentUser = userRef.current;
    if (!currentUser || currentUser.authProvider !== "google" || !currentUser.email) return;
    const email = currentUser.email.toLowerCase();
    // Built from the stored list, never from a possibly stale React copy.
    const next = recordLocalEdit(email, fn);
    if (!next) return;
    setUser((prev) => {
      if (!prev || (prev.email || "").toLowerCase() !== email) return prev;
      return { ...prev, savedPans: next, vaultUpdatedAt: new Date().toISOString() };
    });
    reconcileVault(email);
  }, [reconcileVault]);

  // Kept for older callers: replace the whole list.
  const syncPansToAccount = useCallback((newPans) => updatePans(() => newPans), [updatePans]);

  // Another tab changed this account's PAN list: show it here too, so this tab
  // never edits (and re-uploads) an older copy.
  useEffect(() => {
    if (!user?.email) return;
    const email = user.email.toLowerCase();
    const onStorage = (e) => {
      if (e.key !== localPansKey(email)) return;
      const list = readLocalPans(email);
      setUser((prev) => {
        if (!prev || (prev.email || "").toLowerCase() !== email || samePans(prev.savedPans, list)) return prev;
        return { ...prev, savedPans: list };
      });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [user?.email]);

  /**
   * Sync Allotments to active Google account (never touches the PAN list).
   */
  const syncAllotmentsToAccount = useCallback((newAllotments) => {
    const currentUser = userRef.current;
    if (!currentUser || currentUser.authProvider !== "google" || !currentUser.email) return;

    const oldAllotmentsJson = JSON.stringify(currentUser.savedAllotments || {});
    const newAllotmentsJson = JSON.stringify(newAllotments || {});
    if (oldAllotmentsJson === newAllotmentsJson) {
      return;
    }

    try {
      localStorage.setItem(`calmcapital_family_allotments_${currentUser.email.toLowerCase()}`, newAllotmentsJson);
    } catch { /* ignore */ }
    setUser((prev) => {
      if (!prev || prev.email !== currentUser.email) return prev;
      const updated = { ...prev, savedAllotments: newAllotments };
      saveStoredSession(updated);
      return updated;
    });

    pushCloudVault(currentUser.email, { allotments: newAllotments });
  }, []);

  const refreshFromCloud = useCallback(async () => {
    const currentUser = userRef.current;
    if (!currentUser?.email) return;
    await reconcileVault(currentUser.email);
  }, [reconcileVault]);

  const signIn = signInWithGoogle;
  const signUp = signInWithGoogle;

  const authValue = useMemo(() => ({
    user,
    isLoggedIn: !!(user && user.authProvider === "google"),
    authModalOpen,
    authModalInitialTab,
    openAuthModal,
    closeAuthModal,
    signInWithGoogle,
    signInWithGmailAddress,
    signIn,
    signUp,
    signOut,
    syncPansToAccount,
    updatePans,
    syncAllotmentsToAccount,
    refreshFromCloud,
    cloudLinked,
    cloudChecked
  }), [
    user,
    authModalOpen,
    authModalInitialTab,
    openAuthModal,
    closeAuthModal,
    signInWithGoogle,
    signInWithGmailAddress,
    signIn,
    signUp,
    signOut,
    syncPansToAccount,
    updatePans,
    syncAllotmentsToAccount,
    refreshFromCloud,
    cloudLinked,
    cloudChecked
  ]);

  return (
    <AuthContext.Provider value={authValue}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
