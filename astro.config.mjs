import { defineConfig } from "astro/config";
import svelte from "@astrojs/svelte";
import sitemap from "@astrojs/sitemap";
import { loadEnv } from "vite";
import pruneIconSprite from "./src/integrations/prune-icon-sprite.js";

const LOCAL_API_MODULES = {
  "/api/guestbook": "./api/guestbook.js",
  "/api/visitor": "./api/visitor.js",
  "/api/not-found": "./api/not-found.js",
  "/api/github-projects": "./api/github-projects.js",
  "/api/github-commits": "./api/github-commits.js",
  "/api/wishlist": "./api/wishlist.js",
  "/api/telegram-webhook": "./api/telegram-webhook.js",
  "/api/lyrics": "./api/lyrics.js",
};

function loadServerEnv(mode) {
  const env = loadEnv(mode, process.cwd(), "");
  for (const [key, value] of Object.entries(env)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function localApiPlugin() {
  return {
    name: "local-api",
    async configureServer(server) {
      if (process.env.LOCAL_KV === "1") {
        loadServerEnv(server.config.mode);
        server.config.logger.info(
          "[local-api] LOCAL_KV=1: /api/* uses .env.local and production KV/Blob",
        );
      }
      for (const [route, modulePath] of Object.entries(LOCAL_API_MODULES)) {
        const { default: handler } = await import(
          new URL(modulePath, import.meta.url).href
        );
        server.middlewares.use(route, async (req, res) => {
          try {
            const protocol = req.socket?.encrypted ? "https" : "http";
            const host = req.headers.host || "localhost:4321";
            const url = new URL(
              req.originalUrl || req.url,
              `${protocol}://${host}`,
            );
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const rawBody =
              chunks.length > 0
                ? Buffer.concat(chunks).toString("utf-8")
                : null;

            const webReq = new Request(url.toString(), {
              method: req.method,
              headers: req.headers,
              body:
                req.method !== "GET" && req.method !== "HEAD" ? rawBody : null,
            });

            const webRes = await handler(webReq);
            res.statusCode = webRes.status;
            webRes.headers.forEach((val, key) => res.setHeader(key, val));
            const bodyText = await webRes.text();
            res.end(bodyText);
          } catch {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json");
            res.end(
              JSON.stringify({
                success: false,
                error: "Internal server error",
              }),
            );
          }
        });
      }
    },
  };
}

export default defineConfig({
  site: "https://www.sqrilizz.tech",
  integrations: [svelte(), sitemap(), pruneIconSprite()],
  vite: {
    plugins: [localApiPlugin()],
    server: {
      allowedHosts: [".trycloudflare.com"],
    },
    build: {
      sourcemap: false,
      assetsInlineLimit: 0,
    },
  },
});
