import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CLIENT_ICON_NAMES } from "../lib/client-icons.js";

const SYMBOL = /<symbol id="icon-([a-z0-9-]+)"[^>]*>[\s\S]*?<\/symbol>/g;
const USE = /href="#icon-([a-z0-9-]+)"/g;

async function* htmlFiles(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(path);
    else if (entry.name.endsWith(".html")) yield path;
  }
}

export default function pruneIconSprite() {
  return {
    name: "prune-icon-sprite",
    hooks: {
      "astro:build:done": async ({ dir, logger }) => {
        let removedBytes = 0;
        for await (const file of htmlFiles(fileURLToPath(dir))) {
          const html = await readFile(file, "utf8");
          const used = new Set(CLIENT_ICON_NAMES);
          for (const [, name] of html.matchAll(USE)) used.add(name);
          const pruned = html.replace(SYMBOL, (symbol, name) =>
            used.has(name) ? symbol : "",
          );
          if (pruned === html) continue;
          removedBytes += html.length - pruned.length;
          await writeFile(file, pruned);
        }
        logger.info(
          `removed ${(removedBytes / 1024).toFixed(1)} KB of unused icon symbols`,
        );
      },
    },
  };
}
