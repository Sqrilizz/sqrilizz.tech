import { kv } from "@vercel/kv";
import { del, list, put } from "@vercel/blob";

const NOTES_KEY = "guestbook:notes";
const ORDER_KEY = "guestbook:order";
const LIKES_KEY = "guestbook:likes";
const PREFIX = "guestbook/";
const KEEP = 14;

const parse = (raw) => {
  try {
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
};

// @vercel/blob does not work on the Edge runtime, so this endpoint runs on
// Node. The handler accepts both Node (req, res) and Web (Request) signatures
// so it does not break if the runtime changes.
export default async function handler(request, response) {
  const isNode = Boolean(response && typeof response.status === "function");
  const hasFetchHeaders = typeof request?.headers?.get === "function";
  const header = hasFetchHeaders
    ? request.headers.get("authorization")
    : request?.headers?.authorization;
  const query = hasFetchHeaders
    ? new URL(request.url).searchParams.get("secret")
    : request?.query?.secret;
  const send = (status, body) =>
    isNode ? response.status(status).json(body) : Response.json(body, { status });

  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return send(500, { success: false, error: "CRON_SECRET is not configured" });
  }

  if (header !== `Bearer ${secret}` && query !== secret) {
    return send(401, {
      success: false,
      error: "Unauthorized",
      debug: {
        hasHeader: Boolean(header),
        headerLen: String(header || "").length,
        secretLen: String(secret || "").length,
        queryLen: String(query || "").length,
      },
    });
  }

  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    return send(500, {
      success: false,
      error: "BLOB_READ_WRITE_TOKEN is not configured",
    });
  }

  try {
    const ids = await kv.zrange(ORDER_KEY, 0, -1);
    const raws = ids.length ? await kv.hmget(NOTES_KEY, ...ids) : [];
    const likes = (await kv.hgetall(LIKES_KEY)) || {};

    const notes = ids
      .map((id, index) => {
        const note = parse(raws[index]);
        if (!note) return null;
        // The edit secret never leaves the database.
        const { secret: _secret, ...rest } = note;
        return rest;
      })
      .filter(Boolean);

    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const pathname = `${PREFIX}${stamp}.json`;

    const dump = {
      exportedAt: new Date().toISOString(),
      count: notes.length,
      notes,
      likes,
    };

    const blob = await put(pathname, JSON.stringify(dump, null, 2), {
      access: "public",
      contentType: "application/json",
      addRandomSuffix: false,
      token,
    });

    const { blobs } = await list({ prefix: PREFIX, token, limit: 1000 });
    const sorted = [...blobs].sort(
      (a, b) =>
        new Date(a.uploadedAt).getTime() - new Date(b.uploadedAt).getTime(),
    );
    const stale = sorted.slice(0, Math.max(0, sorted.length - KEEP));
    if (stale.length > 0) {
      await del(
        stale.map((item) => item.url),
        { token },
      );
    }

    return send(200, {
      success: true,
      notes: notes.length,
      url: blob.url,
      removed: stale.length,
      kept: Math.min(sorted.length, KEEP),
    });
  } catch (error) {
    return send(500, {
      success: false,
      error: error?.message || "Backup failed",
    });
  }
}
