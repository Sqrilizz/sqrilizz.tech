import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import guestbookHandler from "./api/guestbook.js";

function localApiPlugin() {
  return {
    name: "local-api",
    configureServer(server) {
      server.middlewares.use("/api/guestbook", async (req, res) => {
        try {
          const protocol = req.socket?.encrypted ? "https" : "http";
          const host = req.headers.host || "localhost:5173";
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

          const webRes = await guestbookHandler(webReq);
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
    },
  };
}

function playDirectoryPlugin() {
  return {
    name: "play-directory-index",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url === "/play" || req.url === "/play/game") {
          res.statusCode = 301;
          res.setHeader(
            "Location",
            req.url === "/play" ? "/play/" : "/play/game/",
          );
          res.end();
          return;
        }
        if (req.url === "/play/" || req.url === "/play/game/") {
          req.url = `${req.url}index.html`;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localApiPlugin(), playDirectoryPlugin()],
  server: {
    // temporary public previews via cloudflared quick tunnels
    allowedHosts: [".trycloudflare.com"],
  },
  build: {
    sourcemap: false,
  },
});
