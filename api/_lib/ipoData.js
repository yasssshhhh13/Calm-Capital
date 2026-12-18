/**
 * Loads the site's public IPO data (ipos.json + live-data.json + financials.json)
 * and merges it exactly like the website does (src/ipoCore.js). Cached for
 * 5 minutes per warm function. IPO_DATA_DIR (local tests) reads files instead.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { mergeIpos } from "../../src/ipoCore.js";

const ORIGIN = () => process.env.SITE_DATA_ORIGIN || "https://calmcapital.space";
let cache = null;

async function load(name) {
  if (process.env.IPO_DATA_DIR) return JSON.parse(await readFile(path.join(process.env.IPO_DATA_DIR, name), "utf8"));
  const r = await fetch(`${ORIGIN()}/${name}?t=${Math.floor(Date.now() / 300000)}`, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${name} HTTP ${r.status}`);
  return r.json();
}

export async function getIpos({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cache.at < 300000) return cache;
  const [base, live, fin] = await Promise.all([load("ipos.json"), load("live-data.json"), load("financials.json").catch(() => ({ items: {} }))]);
  const quiet = console.warn; console.warn = () => {}; // validateFinancials logs every rejected record
  let ipos;
  try { ipos = mergeIpos({ base: Array.isArray(base) ? base : [], overlay: live?.ipos || {}, finDocs: fin?.items || {} }); }
  finally { console.warn = quiet; }
  cache = { at: Date.now(), updatedAt: live?.updatedAt || null, ipos };
  return cache;
}
