// Display helpers for /app/. Formatting only: no figures are derived here
// beyond simple products the website also shows (one lot = price × lot).
export const STATUS = ["Open", "Upcoming", "Closed", "Listed"];
export const BOARDS = ["All", "Mainboard", "SME"];
export const num = (v) => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

export function fmt(n, unit = "", digits = 2) {
  const v = num(n);
  return v == null ? "—" : v.toLocaleString("en-IN", { maximumFractionDigits: digits }) + unit;
}
export function ru(n, digits = 2) {
  const v = num(n);
  if (v == null) return "—";
  const s = Math.abs(v).toLocaleString("en-IN", { maximumFractionDigits: digits });
  return (v < 0 ? "−₹" : "₹") + s;
}
export const signedRu = (n) => (num(n) == null ? "—" : (n > 0 ? "+" : "") + ru(n));
export const times = (n) => (num(n) == null ? "—" : fmt(n, "×"));
export const crore = (n) => (num(n) == null ? "—" : "₹" + fmt(n) + " Cr");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function day(s) {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s || ""));
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : "—";
}
export function dayFull(s) {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s || ""));
  if (!m) return "—";
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 6));
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}
export const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
export function daysFromToday(s) {
  const m = /^(\d{4}-\d\d-\d\d)/.exec(String(s || ""));
  if (!m) return null;
  return Math.round((Date.parse(m[1]) - Date.parse(istToday())) / 864e5);
}
export function relDay(s) {
  const d = daysFromToday(s);
  if (d == null) return "";
  if (d === 0) return "today";
  if (d === 1) return "tomorrow";
  if (d === -1) return "yesterday";
  return d > 0 ? `in ${d} days` : `${-d} days ago`;
}

export const price = (i) => num(i?.priceMax) || num(i?.priceMin);
export function band(i) {
  const lo = num(i?.priceMin), hi = num(i?.priceMax);
  if (lo && hi && lo !== hi) return `${ru(lo)}–${ru(hi)}`;
  return ru(hi || lo);
}
export const lotValue = (i) => (price(i) && num(i?.lot) ? price(i) * num(i.lot) : null);
export const boardIndex = (i) => (i?.type === "SME" ? 2 : 1);
export const statusIndex = (i) => STATUS.indexOf(i?.status);
export const ipoName = (i) => i?.displayName || i?.company || i?.name || "IPO";

/** Subscription figures exactly as the website reads them (sub.hni ?? sub.nii etc.). */
export function subs(i) {
  const s = i?.sub || {};
  return { qib: num(s.qib), nii: num(s.hni ?? s.nii), snii: num(s.snii), bnii: num(s.bnii), retail: num(s.retail), employee: num(s.employee), total: num(s.overall ?? s.total) };
}
/** Listing price once listed (website: listedAt; listing-day gain vs issue price). */
export function listingGain(i) {
  const l = num(i?.listedAt), p = num(i?.priceMax);
  return l && p ? { price: l, pct: Math.round((l / p - 1) * 10000) / 100, perLot: num(i.lot) ? (l - p) * num(i.lot) : null } : null;
}

export function initials(name) {
  return String(name || "?").replace(/[^a-z0-9 ]/gi, " ").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
}
const PALETTE = ["#067e65", "#1663ae", "#59831d", "#be5540", "#7663bc", "#107891"];
export function tint(key) {
  let h = 0;
  for (const c of String(key || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
export const safeUrl = (u) => {
  try { const x = new URL(u); return x.protocol === "https:" || x.protocol === "http:" ? x.href : null; } catch { return null; }
};
