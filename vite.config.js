import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { exec } from "child_process";
import path from "path";
import checkAllotmentHandler from "./api/check-allotment.js";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "api-refresh-middleware",
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (req.url && req.url.startsWith("/api/refresh") && req.url.includes("action=live-sub")) {
            try {
              const { getLiveSub } = await import("./api/_lib/liveSub.js");
              const data = await getLiveSub();
              res.writeHead(200, { "Content-Type": "application/json" });
              res.end(JSON.stringify(data));
            } catch (e) {
              res.writeHead(200, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ ipos: {}, error: "unavailable" }));
            }
            return;
          }
          if (req.url && req.url.startsWith("/api/refresh")) {
            console.log("[Vite Middleware] /api/refresh received. Starting scraper...");
            const scriptPath = path.resolve(process.cwd(), "scripts", "scrape-ipo-data.mjs");
            
            exec(`"${process.execPath}" "${scriptPath}"`, (error, stdout, stderr) => {
              if (error) {
                console.error("[Vite Middleware] Scraper execution failed:", error);
                console.error(stderr);
                res.writeHead(500, { "Content-Type": "application/json" });
                res.end(JSON.stringify({ error: "Scraper execution failed: " + error.message, stderr }));
                return;
              }
              console.log("[Vite Middleware] Scraper completed successfully.");
              res.writeHead(200, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ success: true, message: "Database refreshed successfully", updatedAt: new Date().toISOString() }));
            });
            return;
          }
          if (req.url && req.url.startsWith("/api/check-allotment")) {
            const handleRequest = async (bodyText) => {
              try {
                req.body = bodyText ? JSON.parse(bodyText) : {};
              } catch {
                req.body = {};
              }
              const mockRes = {
                setHeader: (k, v) => res.setHeader(k, v),
                status: (code) => ({
                  json: (data) => {
                    res.writeHead(code, { "Content-Type": "application/json" });
                    res.end(JSON.stringify(data));
                  },
                  end: () => res.end()
                })
              };
              try {
                await checkAllotmentHandler(req, mockRes);
              } catch (err) {
                console.error("[Vite Middleware] check-allotment failed:", err);
                res.writeHead(500, { "Content-Type": "application/json" });
                res.end(JSON.stringify({ error: err.message }));
              }
            };

            if (req.method === "GET") {
              handleRequest("");
            } else {
              let body = "";
              req.on("data", (chunk) => { body += chunk; });
              req.on("end", () => handleRequest(body));
            }
            return;
          }
          next();
        });
      }
    }
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("lucide-react")) return "icons";
          // React must live in its own chunk; otherwise Rollup folds it into the
          // charts chunk (a dependency of recharts) and every page loads the charts.
          if (/node_modules[/](react|react-dom|scheduler)[/]/.test(id)) return "react";
          // Charts + their drawing deps in their own chunk, loaded only by the pages
          // that draw charts (journal analytics, IPO allocation donut). Small shared
          // helpers (react-is, clsx, lodash) are deliberately NOT pulled in here, or
          // the main bundle would have to import this whole chunk at startup.
          if (/node_modules[\/](recharts|recharts-scale|react-smooth|victory-vendor|d3-[a-z-]+|internmap|decimal.js-light|eventemitter3|fast-equals|tiny-invariant)[\/]/.test(id)) return "charts";
          return undefined;
        }
      }
    },
    chunkSizeWarningLimit: 1000
  },
});
