import { kv } from "@vercel/kv";

export const config = { runtime: "edge" };

const TOTAL_KEY = "notfound:hits";
const VISITOR_PREFIX = "notfound:visitor:";
const TTL_SECONDS = 60 * 60 * 24 * 30;

const IP_SALT = process.env.IP_HASH_SALT || "sqrilizz-notfound";

async function hashKey(value) {
  const bytes = new TextEncoder().encode(`${IP_SALT}:${value}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .slice(0, 10)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function clientIp(request) {
  return (
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

export default async function handler(request) {
  if (request.method !== "GET" && request.method !== "POST") {
    return Response.json(
      { success: false, error: "Method not allowed" },
      { status: 405 },
    );
  }

  try {
    // One person = one increment, even if they refresh the dead page ten times.
    const visitorKey = VISITOR_PREFIX + (await hashKey(clientIp(request)));
    const isNew = await kv.set(visitorKey, "1", {
      nx: true,
      ex: TTL_SECONDS,
    });

    const hits = isNew ? await kv.incr(TOTAL_KEY) : await kv.get(TOTAL_KEY);

    return Response.json(
      { success: true, hits: Number(hits) || 0, counted: Boolean(isNew) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { success: false, error: "Counter unavailable" },
      { status: 503 },
    );
  }
}
