// Shared date helpers for scrapers.

const pad = (n) => String(n).padStart(2, "0");

/**
 * Many IPO sites print dates without a year ("5-Jan", "Jan 5").
 * Pick the year that puts the date closest to `now`, so in December a
 * "5-Jan" becomes next year and in January a "28-Dec" stays last year.
 * IPO calendars only ever look a few months forward/back, so the nearest
 * candidate is always the right one.
 *
 * @param {number} month 1-12
 * @param {number} day 1-31
 * @param {Date} [now]
 * @returns {string} YYYY-MM-DD
 */
export function nearestYearDate(month, day, now = new Date()) {
  const y = now.getFullYear();
  let best = null;
  for (const year of [y - 1, y, y + 1]) {
    const t = Date.UTC(year, month - 1, day);
    const dist = Math.abs(t - now.getTime());
    if (!best || dist < best.dist) best = { year, dist };
  }
  return `${best.year}-${pad(month)}-${pad(day)}`;
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** Month name/abbreviation → 1-12, or null. */
export function monthIndex(name) {
  return MONTHS[String(name || "").slice(0, 3).toLowerCase()] || null;
}
