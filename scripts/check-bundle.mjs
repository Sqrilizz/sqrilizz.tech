import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const JS_MAX_BYTES = 180000;
const HTML_GZIP_MAX_BYTES = 80000;

if (!existsSync("dist/_astro")) {
  console.error("[bundle] dist/_astro not found — run npm run build first");
  process.exit(1);
}

function walkJs(dir) {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      total += walkJs(fullPath);
    } else if (entry.name.endsWith(".js")) {
      total += statSync(fullPath).size;
    }
  }
  return total;
}

const jsBytes = walkJs("dist/_astro");
const htmlPath = "dist/index.html";
const htmlGzipBytes = existsSync(htmlPath)
  ? gzipSync(readFileSync(htmlPath)).length
  : 0;

console.log(
  `[bundle] site JS: ${jsBytes} bytes (max ${JS_MAX_BYTES}), index.html gzip: ${htmlGzipBytes} bytes (max ${HTML_GZIP_MAX_BYTES})`,
);

let failed = false;
if (jsBytes > JS_MAX_BYTES) {
  console.error("[bundle] JS budget exceeded");
  failed = true;
}
if (htmlGzipBytes > HTML_GZIP_MAX_BYTES) {
  console.error("[bundle] index.html gzip budget exceeded");
  failed = true;
}

process.exit(failed ? 1 : 0);
