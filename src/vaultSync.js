// ---------------------------------------------------------------------------
// Family PAN vault sync (cross-device, delete-safe)
//
// Each device keeps, per email:
//   calmcapital_family_pans_<email>  - the list shown on this device
//   calmcapital_vault_base_<email>   - {v, pans}: the last list this device
//                                      agreed on with the cloud, and its version
// Every sync is a three-way merge (base, local, cloud), so a device can tell
// "I deleted this PAN" from "another device added it" and vice versa. The
// server only accepts a PAN write based on the current vault version (409
// otherwise), so a stale device can never overwrite newer changes.
//
// Pure module (no React): tested by scripts/test-vault-sync.mjs.
// ---------------------------------------------------------------------------
const DUMMY_PANS = new Set(["AAACB1234F", "BNZPD5678K", "CPYPS9012L"]);
const PAN_FIELDS = ["id", "label", "name", "boid", "relation", "dpId", "clientId"];
const panOf = (p) => String(p?.pan || "").trim().toUpperCase();
const panSig = (p) => PAN_FIELDS.map((f) => (p?.[f] == null ? "" : String(p[f]).slice(0, 120))).join("\u0001");
const defaultStorage = () => (typeof localStorage !== "undefined" ? localStorage : null);

export function cleanPanList(list) {
  const out = [];
  const seen = new Set();
  for (const p of Array.isArray(list) ? list : []) {
    const pan = panOf(p);
    if (!pan || DUMMY_PANS.has(pan) || seen.has(pan)) continue;
    seen.add(pan);
    out.push({ ...p, pan });
  }
  return out;
}

export const samePans = (a, b) => {
  const x = cleanPanList(a);
  const y = cleanPanList(b);
  return x.length === y.length && x.every((p, i) => p.pan === y[i].pan && panSig(p) === panSig(y[i]));
};

export function mergeVault(basePans, localPans, cloudPans) {
  const B = new Map(cleanPanList(basePans).map((p) => [p.pan, p]));
  const L = cleanPanList(localPans);
  const C = cleanPanList(cloudPans);
  const Lm = new Map(L.map((p) => [p.pan, p]));
  const Cm = new Map(C.map((p) => [p.pan, p]));
  const out = [];
  for (const p of L) {
    const base = B.get(p.pan);
    const cloud = Cm.get(p.pan);
    if (cloud) {
      // On both sides: keep this device's version only if it edited it.
      out.push(base && panSig(base) === panSig(p) ? cloud : p);
    } else if (!base || panSig(base) !== panSig(p)) {
      out.push(p); // added (or edited) here, not in the cloud yet
    } // else: deleted on another device -> drop
  }
  for (const p of C) {
    if (Lm.has(p.pan)) continue;
    const base = B.get(p.pan);
    if (!base || panSig(base) !== panSig(p)) out.push(p); // added/edited elsewhere
    // else: deleted on this device -> drop
  }
  return out;
}

export const localPansKey = (email) => `calmcapital_family_pans_${String(email).toLowerCase()}`;
export const vaultBaseKey = (email) => `calmcapital_vault_base_${String(email).toLowerCase()}`;

export function readJson(key, fallback, storage = defaultStorage()) {
  try {
    const raw = storage?.getItem(key);
    if (!raw) return fallback;
    const v = JSON.parse(raw);
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key, value, storage = defaultStorage()) {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full / private mode */
  }
}

export const readLocalPans = (email, storage = defaultStorage()) =>
  cleanPanList(readJson(localPansKey(email), [], storage));

export function readVaultBase(email, storage = defaultStorage()) {
  const b = readJson(vaultBaseKey(email), null, storage);
  return b && Array.isArray(b.pans) && Number.isFinite(Number(b.v)) ? { v: Number(b.v), pans: b.pans } : null;
}

/**
 * A user edit on this device (add / edit / delete). `fn` gets the CURRENT
 * stored list (never a React copy that another tab may have made stale) and
 * returns the new one. If this device has never synced, the list it started
 * from becomes the base, so the merge knows these PANs were added here and
 * keeps them (without a base the first sync lets the cloud win, which used to
 * drop PANs added before that first sync finished).
 * Returns the new list, or null when nothing changed.
 */
export function recordLocalEdit(email, fn, storage = defaultStorage()) {
  if (!email) return null;
  const current = readLocalPans(email, storage);
  const next = cleanPanList(fn(current.map((p) => ({ ...p }))));
  if (samePans(current, next)) return null;
  if (!readVaultBase(email, storage)) writeJson(vaultBaseKey(email), { v: 0, pans: current }, storage);
  writeJson(localPansKey(email), next, storage);
  return next;
}

/**
 * One sync pass for `email`.
 * deps: fetchCloud(email) -> {status:"ok",user}|{status:"missing"}|{status:"error"}
 *       pushCloud(email, pans, baseVersion) -> {status:"ok"|"conflict", user}|{status:"error"}
 *       storage (localStorage-like), isActive(email) -> bool, apply(email, pans, cloudUser)
 */
export async function reconcileVaultOnce(email, { fetchCloud, pushCloud, storage, isActive, apply }) {
  if (!email) return "skip";
  const fetched = await fetchCloud(email);
  if (fetched.status === "error") return "offline"; // keep local; retried on next focus/interval
  let cloudUser = fetched.user || null;

  // Versions only go up. A cloud copy OLDER than one this device already
  // agreed on is a stale read (e.g. a lagging replica): merging against it
  // would look like "deleted elsewhere" and wipe PANs. Keep local, retry later.
  const knownBase = readVaultBase(email, storage);
  if (cloudUser && knownBase && (Number(cloudUser.vaultVersion) || 0) < knownBase.v) return "stale";

  for (let attempt = 0; attempt < 5; attempt++) {
    if (!isActive(email)) return "inactive"; // signed out or switched account
    const local = readLocalPans(email, storage);
    const localJson = JSON.stringify(local);
    const cloudPans = cleanPanList(cloudUser?.savedPans);
    const version = Number(cloudUser?.vaultVersion) || 0;
    const base = readVaultBase(email, storage);

    let merged;
    if (!cloudUser) merged = local; // no vault yet: this device's list becomes the vault
    else if (base) merged = mergeVault(base.pans, local, cloudPans);
    else merged = cloudPans; // first sync on this device: the cloud is the truth

    if (cloudUser && samePans(merged, cloudPans)) {
      writeJson(vaultBaseKey(email), { v: version, pans: cloudPans }, storage);
    } else if (!cloudUser && merged.length === 0) {
      // Nothing on either side.
    } else {
      const r = await pushCloud(email, merged, version);
      if (r.status === "error") return "offline";
      cloudUser = r.user;
      if (r.status === "conflict") continue; // another device saved first: merge again on top
      merged = cleanPanList(r.user.savedPans);
      writeJson(vaultBaseKey(email), { v: Number(r.user.vaultVersion) || 0, pans: merged }, storage);
    }

    // The user edited the list while we were on the network: merge that in too.
    if (JSON.stringify(readLocalPans(email, storage)) !== localJson) continue;
    if (!isActive(email)) return "inactive";
    apply(email, merged, cloudUser);
    return "synced";
  }
  return "gave-up";
}
