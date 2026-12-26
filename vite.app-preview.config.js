// Local preview for the /app/ interface ONLY (not used by the website build).
// Run: npx vite --config vite.app-preview.config.js
//
// Safety:
// - None of the website's local API handlers run here (vite.config.js runs
//   the scraper on /api/refresh and writes api/*.json on /api/check-allotment).
// - Public data and read-only APIs come from production calmcapital.space so the
//   preview shows live figures and the signed-in user's real membership.
// - POST /api/refresh (starts the production scraper workflow) is blocked.
// - Requests that act on the signed-in owner's account (vault sync, allotment
//   check) only happen when the owner taps those buttons.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const PROD = "https://calmcapital.space";
const toProd = { target: PROD, changeOrigin: true, secure: true };

export default defineConfig({
  plugins: [
    react(),
    {
      name: "block-production-refresh",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url?.startsWith("/api/refresh") && !(req.method === "GET" && req.url.includes("action=live-sub"))) {
            res.writeHead(403, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Blocked in app preview" }));
            return;
          }
          next();
        });
      },
    },
  ],
  server: {
    port: 5199,
    strictPort: true,
    proxy: {
      "/api": toProd,
      "/ipos.json": toProd,
      "/live-data.json": toProd,
      "/financials.json": toProd,
      "/forex-news.json": toProd,
      "/listing-model.json": toProd,
    },
  },
});
