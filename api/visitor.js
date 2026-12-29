import { kv } from "@vercel/kv";

export const config = {
  runtime: "edge",
};

const VISITOR_EXPIRATION_SECONDS = 86400;

const IP_SALT = process.env.IP_HASH_SALT || "sqrilizz-visitor";

async function hashKey(value) {
  const bytes = new TextEncoder().encode(`${IP_SALT}:${value}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .slice(0, 10)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function getClientIp(request) {
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) return forwardedFor.split(",")[0].trim();
  return "unknown";
}

export default async function handler(request) {
  try {
    const ip = getClientIp(request);
    // Never store raw addresses: the dedupe key is a salted hash.
    const visitorKey = `visitor:${await hashKey(ip)}`;

    const isNewVisitor = await kv.set(visitorKey, "1", {
      nx: true,
      ex: VISITOR_EXPIRATION_SECONDS,
    });

    if (isNewVisitor) {
      await kv.incr("visitor_count");
    }

    const count = (await kv.get("visitor_count")) || 0;

    return new Response(
      JSON.stringify({
        success: true,
        totalCount: count,
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
      },
    );
  } catch (error) {
    console.error("visitor counter failed:", error.message);
    return new Response(
      JSON.stringify({
        success: false,
        error: "Visitor counter unavailable",
      }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json",
        },
      },
    );
  }
}
