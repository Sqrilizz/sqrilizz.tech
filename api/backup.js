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

// Node.js function: Vercel passes (req, res) here. @vercel/blob does not work
// in the Edge runtime, and the backup only runs once a day, so Node is fine.
export default async function handler(request, response) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return response
      .status(500)
      .json({ success: false, error: "CRON_SECRET is not configured" });
  }

  const header = request.headers?.authorization;
  const query = request.query?.secret;
  if (header !== `Bearer ${secret}` && query !== secret) {
    return response
      .status(401)
      .json({ success: false, error: "Unauthorized" });
  }

  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    return response
      .status(500)
      .json({ success: false, error: "BLOB_READ_WRITE_TOKEN is not configured" });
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

    return response.status(200).json({
      success: true,
      notes: notes.length,
      url: blob.url,
      removed: stale.length,
      kept: Math.min(sorted.length, KEEP),
    });
  } catch (error) {
    return response
      .status(500)
      .json({ success: false, error: error?.message || "Backup failed" });
  }
}
