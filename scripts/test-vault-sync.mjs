// Cross-device PAN vault sync test: two (or three) simulated devices against a
// simulated server that applies the same version rule as api/auth.js.
// Run: node scripts/test-vault-sync.mjs
import { reconcileVaultOnce, readLocalPans, writeJson, localPansKey, cleanPanList, recordLocalEdit } from "../src/vaultSync.js";

const EMAIL = "user@example.com";
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? "  PASS " : "  FAIL ") + msg); if (!cond) fails++; };
const P = (pan, name = "") => ({ id: "id-" + pan, label: "Self", name, pan });
const pans = (dev) => readLocalPans(EMAIL, dev.storage).map((p) => p.pan).sort().join(",");

function makeServer() {
  const s = { user: null, online: true };
  s.get = async () => (!s.online ? { status: "error" } : s.user ? { status: "ok", user: structuredClone(s.user) } : { status: "missing" });
  s.post = async (email, list, baseVersion) => {
    if (!s.online) return { status: "error" };
    const cur = Number(s.user?.vaultVersion) || 0;
    if (baseVersion !== cur) return { status: "conflict", user: structuredClone(s.user || { savedPans: [], vaultVersion: 0 }) };
    s.user = { email, savedPans: cleanPanList(list), vaultVersion: cur + 1 };
    return { status: "ok", user: structuredClone(s.user) };
  };
  return s;
}
function makeDevice(server) {
  const map = new Map();
  const storage = { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  const dev = { storage, active: true, applied: null };
  dev.edit = (fn) => writeJson(localPansKey(EMAIL), fn(readLocalPans(EMAIL, storage)), storage);
  dev.userEdit = (fn) => recordLocalEdit(EMAIL, fn, storage); // what the app does on add/edit/delete
  dev.sync = (hooks = {}) => reconcileVaultOnce(EMAIL, {
    fetchCloud: hooks.fetchCloud || server.get,
    pushCloud: hooks.pushCloud || server.post,
    storage, isActive: () => dev.active,
    apply: (e, list) => { writeJson(localPansKey(EMAIL), list, storage); dev.applied = list; },
  });
  return dev;
}

console.log("1. Delete on laptop must disappear on phone (the reported bug)");
{
  const srv = makeServer(); const laptop = makeDevice(srv); const phone = makeDevice(srv);
  laptop.edit(() => [P("ABCDE1234F"), P("BCDEF2345G")]); await laptop.sync();
  await phone.sync();
  ok(pans(phone) === "ABCDE1234F,BCDEF2345G", "phone receives both PANs");
  laptop.edit((l) => l.filter((p) => p.pan !== "BCDEF2345G")); await laptop.sync();
  await phone.sync(); // phone still has the deleted PAN locally
  ok(pans(phone) === "ABCDE1234F", "phone drops the PAN deleted on laptop");
  await laptop.sync();
  ok(pans(laptop) === "ABCDE1234F", "laptop does not get it back");
  ok(srv.user.savedPans.length === 1, "cloud has 1 PAN");
}

console.log("2. Delete the LAST PAN reaches the cloud");
{
  const srv = makeServer(); const a = makeDevice(srv); const b = makeDevice(srv);
  a.edit(() => [P("ABCDE1234F")]); await a.sync(); await b.sync();
  a.edit(() => []); await a.sync(); await b.sync();
  ok(srv.user.savedPans.length === 0 && pans(b) === "", "empty list synced to cloud and phone");
}

console.log("3. Concurrent offline edits on both devices are merged, nothing lost or resurrected");
{
  const srv = makeServer(); const a = makeDevice(srv); const b = makeDevice(srv);
  a.edit(() => [P("AAAAA1111A"), P("BBBBB2222B")]); await a.sync(); await b.sync();
  a.edit((l) => [...l.filter((p) => p.pan !== "AAAAA1111A"), P("CCCCC3333C")]); // laptop: delete A, add C
  b.edit((l) => [...l, P("DDDDD4444D")]); // phone (not yet synced): add D, still has A
  await a.sync(); await b.sync(); await a.sync();
  ok(pans(a) === "BBBBB2222B,CCCCC3333C,DDDDD4444D", "laptop: B,C,D (" + pans(a) + ")");
  ok(pans(b) === "BBBBB2222B,CCCCC3333C,DDDDD4444D", "phone: B,C,D (" + pans(b) + ")");
}

console.log("4. Name edit on one device wins over the untouched copy on the other");
{
  const srv = makeServer(); const a = makeDevice(srv); const b = makeDevice(srv);
  a.edit(() => [P("AAAAA1111A", "Old")]); await a.sync(); await b.sync();
  b.edit((l) => l.map((p) => ({ ...p, name: "New" }))); await b.sync(); await a.sync();
  ok(readLocalPans(EMAIL, a.storage)[0].name === "New", "laptop shows edited name");
}

console.log("5. Device with old cache and no sync history (existing users after deploy): cloud wins");
{
  const srv = makeServer(); const a = makeDevice(srv);
  a.edit(() => [P("AAAAA1111A")]); await a.sync();
  const stale = makeDevice(srv); stale.edit(() => [P("AAAAA1111A"), P("ZZZZZ9999Z")]); // old union-era cache
  await stale.sync();
  ok(pans(stale) === "AAAAA1111A" && srv.user.savedPans.length === 1, "stale deleted PAN not resurrected");
}

console.log("6. Offline: nothing lost, synced when back online");
{
  const srv = makeServer(); const a = makeDevice(srv); const b = makeDevice(srv);
  a.edit(() => [P("AAAAA1111A")]); await a.sync(); await b.sync();
  srv.online = false; a.edit((l) => [...l, P("BBBBB2222B")]);
  ok((await a.sync()) === "offline" && pans(a) === "AAAAA1111A,BBBBB2222B", "offline edit kept locally");
  srv.online = true; await a.sync(); await b.sync();
  ok(pans(b) === "AAAAA1111A,BBBBB2222B", "phone gets it after reconnect");
}

console.log("7. Race: other device saves between our read and our write (409 path)");
{
  const srv = makeServer(); const a = makeDevice(srv); const b = makeDevice(srv);
  a.edit(() => [P("AAAAA1111A")]); await a.sync(); await b.sync();
  a.edit((l) => [...l, P("BBBBB2222B")]);
  b.edit((l) => [...l, P("CCCCC3333C")]);
  let raced = false;
  await a.sync({ fetchCloud: async (e) => { const r = await srv.get(e); if (!raced) { raced = true; await b.sync(); } return r; } });
  await b.sync();
  ok(pans(a) === "AAAAA1111A,BBBBB2222B,CCCCC3333C" && pans(b) === pans(a), "both adds survive the race (" + pans(a) + ")");
}

console.log("8. Edit made while a sync is on the network is not overwritten");
{
  const srv = makeServer(); const a = makeDevice(srv);
  a.edit(() => [P("AAAAA1111A")]); await a.sync();
  let once = false;
  await a.sync({ fetchCloud: async (e) => { const r = await srv.get(e); if (!once) { once = true; a.edit((l) => [...l, P("EEEEE5555E")]); } return r; } });
  ok(pans(a) === "AAAAA1111A,EEEEE5555E" && srv.user.savedPans.length === 2, "mid-sync add kept and uploaded");
}

console.log("9. Signed out mid-sync: nothing applied");
{
  const srv = makeServer(); const a = makeDevice(srv);
  a.edit(() => [P("AAAAA1111A")]); await a.sync();
  a.applied = null; a.active = false;
  ok((await a.sync()) === "inactive" && a.applied === null, "no state applied after sign-out");
}

console.log("10. PANs added on a device BEFORE its first successful sync are kept (reported: 2 PANs gone after refresh)");
{
  const srv = makeServer(); const laptop = makeDevice(srv);
  laptop.edit(() => [P("AAAAA1111A")]); await laptop.sync();
  const phone = makeDevice(srv);
  srv.online = false; await phone.sync(); // first sync fails (no token yet / network)
  phone.userEdit((l) => [...l, P("BBBBB2222B")]); phone.userEdit((l) => [...l, P("CCCCC3333C")]);
  srv.online = true; await phone.sync(); // e.g. after refresh
  ok(pans(phone) === "AAAAA1111A,BBBBB2222B,CCCCC3333C", "phone keeps its 2 new PANs and gets the cloud one (" + pans(phone) + ")");
  ok(srv.user.savedPans.length === 3, "cloud has all 3");
}

console.log("11. A stale (older-version) cloud read never wipes local PANs");
{
  const srv = makeServer(); const a = makeDevice(srv);
  a.userEdit(() => [P("AAAAA1111A")]); await a.sync();
  const old = structuredClone(srv.user);
  a.userEdit((l) => [...l, P("BBBBB2222B"), P("CCCCC3333C")]); await a.sync();
  const r = await a.sync({ fetchCloud: async () => ({ status: "ok", user: structuredClone(old) }) });
  ok(r === "stale" && pans(a) === "AAAAA1111A,BBBBB2222B,CCCCC3333C", "stale read ignored (" + r + ", " + pans(a) + ")");
  await a.sync();
  ok(srv.user.savedPans.length === 3, "cloud still has all 3");
}

console.log("12. Two tabs on one device: each edit builds on the stored list, nothing overwritten");
{
  const srv = makeServer(); const a = makeDevice(srv);
  a.userEdit(() => [P("AAAAA1111A")]); await a.sync();
  a.userEdit((l) => [...l, P("BBBBB2222B")]); // tab 1
  a.userEdit((l) => [...l, P("CCCCC3333C")]); // tab 2 (its React copy was older; the stored list is not)
  await a.sync();
  ok(pans(a) === "AAAAA1111A,BBBBB2222B,CCCCC3333C" && srv.user.savedPans.length === 3, "both tabs' adds kept");
}

console.log("13. Delete still works after an edit-before-first-sync");
{
  const srv = makeServer(); const laptop = makeDevice(srv);
  laptop.edit(() => [P("AAAAA1111A"), P("BBBBB2222B")]); await laptop.sync();
  const phone = makeDevice(srv); await phone.sync();
  phone.userEdit((l) => l.filter((p) => p.pan !== "AAAAA1111A")); await phone.sync(); await laptop.sync();
  ok(pans(laptop) === "BBBBB2222B" && pans(phone) === "BBBBB2222B", "delete propagated");
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
