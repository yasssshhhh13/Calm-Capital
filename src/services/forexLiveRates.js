/**
 * Forex, gold and crypto reference rates.
 * 1. open.er-api.com: daily FX reference rates (EUR/USD, GBP/USD, USD/JPY, USD/INR, ...)
 * 2. CoinGecko, with Binance as fallback: gold (PAXG) and crypto, near real-time
 * Results are cached for 15 seconds. Pairs no source provides are simply absent.
 */

let cachedRates = null;
let lastFetchTime = 0;
const CACHE_TTL_MS = 15000; // 15 seconds cache


export async function fetchLiveForexRates() {
  const now = Date.now();
  if (cachedRates && now - lastFetchTime < CACHE_TTL_MS) {
    return cachedRates;
  }

  // Only values actually fetched are returned — never stale hard-coded prices
  // presented as current.
  const liveRates = {};

  // 1. Fetch live G10 + Emerging FX rates from Open Exchange Rates (Free, CORS-enabled, Global)
  try {
    const fxRes = await fetch("https://open.er-api.com/v6/latest/USD", { cache: "no-store" });
    if (fxRes.ok) {
      const fxData = await fxRes.json();
      const r = fxData.rates || {};

      if (r.EUR) liveRates["EUR/USD"] = Number((1 / r.EUR).toFixed(4));
      if (r.GBP) liveRates["GBP/USD"] = Number((1 / r.GBP).toFixed(4));
      if (r.JPY) liveRates["USD/JPY"] = Number(r.JPY.toFixed(2));
      if (r.CHF) liveRates["USD/CHF"] = Number(r.CHF.toFixed(4));
      if (r.CAD) liveRates["USD/CAD"] = Number(r.CAD.toFixed(4));
      if (r.AUD) liveRates["AUD/USD"] = Number((1 / r.AUD).toFixed(4));
      if (r.NZD) liveRates["NZD/USD"] = Number((1 / r.NZD).toFixed(4));
      if (r.INR) liveRates["USD/INR"] = Number(r.INR.toFixed(2));
      if (r.AED) liveRates["USD/AED"] = Number(r.AED.toFixed(4));

      // Crosses
      if (r.EUR && r.GBP) liveRates["EUR/GBP"] = Number((r.GBP / r.EUR).toFixed(4));
      if (r.EUR && r.JPY) liveRates["EUR/JPY"] = Number((r.JPY / r.EUR).toFixed(2));
      if (r.GBP && r.JPY) liveRates["GBP/JPY"] = Number((r.JPY / r.GBP).toFixed(2));
    }
  } catch (err) {
    console.warn("FX live rate fetch fallback:", err?.message);
  }

  // 2. Fetch Live Spot Gold (PAXG 1:1 Bullion) & Crypto from CoinGecko (Free, no key required, CORS enabled)
  let cryptoGoldFetched = false;
  try {
    const cgRes = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=pax-gold,tether-gold,bitcoin,ethereum&vs_currencies=usd",
      { cache: "no-store" }
    );
    if (cgRes.ok) {
      const data = await cgRes.json();
      const gold = data["pax-gold"]?.usd || data["tether-gold"]?.usd;
      if (gold && gold > 1000) {
        liveRates["XAU/USD"] = Number(gold.toFixed(2));
        cryptoGoldFetched = true;
      }
      if (data.bitcoin?.usd && data.bitcoin.usd > 10000) {
        liveRates["BTC/USD"] = Number(data.bitcoin.usd.toFixed(1));
      }
      if (data.ethereum?.usd && data.ethereum.usd > 500) {
        liveRates["ETH/USD"] = Number(data.ethereum.usd.toFixed(2));
      }
    }
  } catch (err) {
    console.warn("CoinGecko fetch fallback:", err?.message);
  }

  // 3. Failover: Binance Public API
  if (!cryptoGoldFetched) {
    try {
      const bRes = await fetch(
        'https://api.binance.com/api/v3/ticker/price?symbols=%5B%22BTCUSDT%22,%22PAXGUSDT%22%5D'
      );
      if (bRes.ok) {
        const items = await bRes.json();
        if (Array.isArray(items)) {
          for (const item of items) {
            const p = parseFloat(item.price);
            if (item.symbol === "BTCUSDT" && p > 0) liveRates["BTC/USD"] = Number(p.toFixed(1));
            if (item.symbol === "PAXGUSDT" && p > 0) {
              liveRates["XAU/USD"] = Number(p.toFixed(2));
              cryptoGoldFetched = true;
            }
          }
        }
      }
    } catch (err) {
      // expected in restricted environments
    }
  }

  // Every source failed: keep the last good values instead of wiping them.
  if (Object.keys(liveRates).length === 0 && cachedRates) return cachedRates;

  // Self-referencing rates property so both `data['EUR/USD']` and `data.rates['EUR/USD']` work
  Object.defineProperty(liveRates, "rates", {
    get() {
      return liveRates;
    },
    enumerable: false
  });

  cachedRates = liveRates;
  lastFetchTime = now;
  return liveRates;
}
