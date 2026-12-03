// This week's economic calendar, fetched as soon as the site opens.
//
// It used to be bundled into the Forex code, but the data changes every 30
// minutes, so every data update renamed the Forex code file and any tab left
// open crashed the next time it opened Forex. Fetching it at start-up keeps the
// calendar instant (it is ready long before anyone opens Forex) while the code
// file name only changes when the code changes.

let data = null;

export const forexNewsReady =
  typeof window === "undefined"
    ? Promise.resolve(null)
    : fetch("/forex-news.json", { cache: "no-cache" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d) && d.length) data = d;
          return data;
        })
        .catch(() => null);

export const getPrefetchedForexNews = () => data;
