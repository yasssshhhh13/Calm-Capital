/**
 * Loss-free sync for the Forex journal.
 *
 * The journal lives in two places: this browser (localStorage) and the
 * signed-in user's Firestore document. Neither copy may simply overwrite the
 * other — a refresh right after logging a trade used to load the older cloud
 * copy over the newer local one and lose the trade.
 *
 * Instead both copies are MERGED:
 *  - trades / accounts are unioned by id; when both sides have the same id,
 *    the one with the later `updatedAt` wins;
 *  - deletions are remembered as tombstones (deletedTradeIds / deletedAccountIds)
 *    so a deleted trade doesn't come back from the other copy;
 *  - checklist rules come from whichever copy changed most recently.
 */

const MAX_TOMBSTONES = 1000;

const createdMs = (t) => {
  const m = /(\d{10,})/.exec(String(t?.id || ""));
  return m ? Number(m[1]) : 0;
};

export function mergeById(a = [], b = [], deleted = new Set()) {
  const map = new Map();
  for (const item of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!item || item.id == null || deleted.has(item.id)) continue;
    const prev = map.get(item.id);
    if (!prev || (item.updatedAt || 0) > (prev.updatedAt || 0)) map.set(item.id, item);
  }
  return [...map.values()];
}

/** Newest first, matching how the journal adds trades. */
export function sortTrades(trades) {
  return [...trades].sort((x, y) => {
    const d = String(y.date || "").localeCompare(String(x.date || ""));
    return d !== 0 ? d : createdMs(y) - createdMs(x);
  });
}

/**
 * @param {object} local  { trades, accounts, checklistRules, deletedTradeIds, deletedAccountIds, updatedAt }
 * @param {object} remote same shape (from Firestore), may be null
 */
export function mergeJournals(local, remote) {
  if (!remote) return { ...local };
  const deletedTradeIds = [...new Set([...(local.deletedTradeIds || []), ...(remote.deletedTradeIds || [])])].slice(-MAX_TOMBSTONES);
  const deletedAccountIds = [...new Set([...(local.deletedAccountIds || []), ...(remote.deletedAccountIds || [])])].slice(-MAX_TOMBSTONES);
  // Rules have their own timestamp: logging a trade must not make an old
  // copy of the rules win. Older copies without it fall back to updatedAt.
  const rulesTs = (j) => j.rulesUpdatedAt || 0;
  const remoteNewer = rulesTs(local) || rulesTs(remote)
    ? rulesTs(remote) > rulesTs(local)
    : (remote.updatedAt || 0) > (local.updatedAt || 0);
  const rulesFrom = remoteNewer ? remote : local;
  const otherRules = remoteNewer ? local : remote;
  const accounts = mergeById(local.accounts, remote.accounts, new Set(deletedAccountIds));
  return {
    trades: sortTrades(mergeById(local.trades, remote.trades, new Set(deletedTradeIds))),
    accounts: accounts.length ? accounts : local.accounts || [],
    checklistRules:
      Array.isArray(rulesFrom.checklistRules) && rulesFrom.checklistRules.length
        ? rulesFrom.checklistRules
        : otherRules.checklistRules,
    deletedTradeIds,
    deletedAccountIds,
    updatedAt: Math.max(local.updatedAt || 0, remote.updatedAt || 0),
    rulesUpdatedAt: Math.max(rulesTs(local), rulesTs(remote)),
  };
}

/** Stable comparison so we only re-render / re-save when something really changed. */
export function sameJournal(a, b) {
  const pick = (j) => JSON.stringify([j?.trades || [], j?.accounts || [], j?.checklistRules || []]);
  return pick(a) === pick(b);
}
