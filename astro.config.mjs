import { defineConfig } from "astro/config";
import svelte from "@astrojs/svelte";
import sitemap from "@astrojs/sitemap";
import guestbookHandler from "./api/guestbook.js";
import visitorHandler from "./api/visitor.js";
import notFoundHandler from "./api/not-found.js";
import githubProjectsHandler from "./api/github-projects.js";
import githubCommitsHandler from "./api/github-commits.js";

const LOCAL_API_HANDLERS = {
  "/api/guestbook": guestbookHandler,
  "/api/visitor": visitorHandler,
  "/api/not-found": notFoundHandler,
  "/api/github-projects": githubProjectsHandler,
  "/api/github-commits": githubCommitsHandler,
};

function localApiPlugin() {
  return {
    name: "local-api",
    configureServer(server) {
      for (const [route, handler] of Object.entries(LOCAL_API_HANDLERS)) {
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
              chunks.length > 0 ? Buffer.concat(chunks).toString("utf-8") : null;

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
              JSON.stringify({ success: false, error: "Internal server error" }),
            );
          }
        });
      }
    },
  };
}

export default defineConfig({
  site: "https://www.sqrilizz.tech",
  integrations: [svelte(), sitemap()],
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
