import { kv } from "@vercel/kv";

export const config = { runtime: "edge" };

const KEY = "notfound:hits";

export default async function handler(request) {
  if (request.method !== "GET" && request.method !== "POST") {
    return Response.json(
      { success: false, error: "Method not allowed" },
      { status: 405 },
    );
  }

  try {
    const hits = await kv.incr(KEY);
    return Response.json(
      { success: true, hits },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { success: false, error: "Counter unavailable" },
      { status: 503 },
    );
  }
}
