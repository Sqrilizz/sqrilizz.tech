import { kv } from "@vercel/kv";

export const config = { runtime: "edge" };

const NOTES_KEY = "guestbook:notes";
const ORDER_KEY = "guestbook:order";
const LIKES_KEY = "guestbook:likes";
const LEGACY_KEY = "guestbook:messages";
const MIGRATED_KEY = "guestbook:migrated:v2";
const MAX_NOTES = 40;
const POST_COOLDOWN_SECONDS = 15;
const POST_SUBNET_LIMIT = 3;
const POST_SUBNET_WINDOW_SECONDS = 600;
const LIKED_TTL_SECONDS = 60 * 60 * 24 * 30;

const ALLOWED_COLORS = ["yellow", "mint", "sky", "rose", "lavender"];

const memory = {
  notes: new Map(),
  likes: new Map(),
  liked: new Set(),
  posts: new Map(),
};

let migrationAttempted = false;

const likedKey = (id) => `guestbook:liked:${id}`;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const BOT_NAME_PATTERN = /^(?:request|test|user|guest|admin|nick|bot)\d{2,}$/i;

const BANNED_PATTERNS = [
  /n+[i1!|l]+g+[e3a4r]+/i,
  /n+[i1!|l]+g+a+/i,
  /н+[ие1!]+г+[еаэ]+р*/i,
  /н+[ие1!]+г+а+/i,
  /п+[ие1!]+д+[оае]+р/i,
  /х+[оа]+х+[оа]+л/i,
  /ч+[уе]+р+[кk]+/i,
  /х+[ае]+ч/i,
  /f+[a4]+g+[o0]+t/i,
  /f+[a4]+g/i,
  /k+[y1]+s/i,
];

const URL_PATTERN =
  /https?:\/\/|www\.|(?:\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,8}\b)|(t\.me|discord\.gg|discord\.com\/invite)/i;

function getClientIp(request) {
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) return forwardedFor.split(",")[0].trim();
  return "127.0.0.1";
}

const IP_SALT = process.env.IP_HASH_SALT || "sqrilizz-guestbook";

async function hashKey(value) {
  const bytes = new TextEncoder().encode(`${IP_SALT}:${value}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .slice(0, 10)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function subnetOf(ip) {
  if (ip.includes(".")) {
    const parts = ip.split(".");
    return parts.length === 4 ? `${parts[0]}.${parts[1]}.${parts[2]}.0` : ip;
  }
  if (ip.includes(":")) {
    return `${ip.split(":").slice(0, 4).join(":")}::`;
  }
  return ip;
}

function containsBannedContent(name, text) {
  const combined = `${name} ${text}`.toLowerCase();
  if (URL_PATTERN.test(combined)) return true;
  for (const pattern of BANNED_PATTERNS) {
    if (pattern.test(combined)) return true;
  }
  return false;
}

const TROLL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="420" viewBox="0 0 800 420">
  <rect width="800" height="420" fill="#09090b"/>
  <rect x="1" y="1" width="798" height="418" fill="none" stroke="#27272a"/>
  <text x="64" y="196" font-family="Georgia, 'Times New Roman', serif" font-size="76" fill="#fafafa">not today</text>
  <text x="64" y="246" font-family="ui-monospace, Menlo, monospace" font-size="16" fill="#71717a">the guestbook has standards</text>
  <text x="64" y="352" font-family="ui-monospace, Menlo, monospace" font-size="13" fill="#3f3f46">403 · sqrilizz.tech</text>
  <circle cx="726" cy="66" r="5" fill="#34d399"/>
</svg>`;

const RAID_ASSETS = [{ path: "/raid.jpg", type: "image/jpeg" }];

const raidCache = new Map();

function raidAsset(origin, asset) {
  if (!raidCache.has(asset.path)) {
    raidCache.set(
      asset.path,
      fetch(new URL(asset.path, origin))
        .then((response) => (response.ok ? response.arrayBuffer() : null))
        .catch(() => null),
    );
  }
  return raidCache.get(asset.path);
}

async function trollResponse(status = 403, origin) {
  const headers = {
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex",
  };

  if (origin) {
    for (const asset of RAID_ASSETS) {
      const body = await raidAsset(origin, asset);
      if (body && body.byteLength > 0) {
        return new Response(body, {
          status,
          headers: { ...headers, "Content-Type": asset.type },
        });
      }
    }
  }

  return new Response(TROLL_SVG, {
    status,
    headers: { ...headers, "Content-Type": "image/svg+xml; charset=utf-8" },
  });
}

const TURNSTILE_SECRET = process.env.TURNSTILE_SECRET_KEY;
const TURNSTILE_ACTION = "guestbook";
const TURNSTILE_HOSTNAMES = new Set(
  (process.env.TURNSTILE_HOSTNAMES || "")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean),
);
const TURNSTILE_VERIFY =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

async function verifyTurnstile(token, ip) {
  if (!TURNSTILE_SECRET) return true;
  if (typeof token !== "string" || token.length < 10) return false;

  try {
    const body = new URLSearchParams({
      secret: TURNSTILE_SECRET,
      response: token,
      remoteip: ip,
    });
    const response = await fetch(TURNSTILE_VERIFY, { method: "POST", body });
    if (!response.ok) return false;
    const result = await response.json();
    if (result.success !== true) return false;
    if (result.action && result.action !== TURNSTILE_ACTION) return false;
    if (
      TURNSTILE_HOSTNAMES.size > 0 &&
      !TURNSTILE_HOSTNAMES.has(result.hostname)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function looksLikeToken(value) {
  const clean = String(value || "").trim();
  if (clean.length < 6 || /\s/.test(clean)) return false;
  if (!/^[A-Za-z0-9]+$/.test(clean)) return false;
  const hasDigit = /\d/.test(clean);
  const hasUpper = /[A-Z]/.test(clean);
  const hasLower = /[a-z]/.test(clean);
  return hasDigit && hasUpper && hasLower;
}

function isSpam(name, text) {
  if (typeof name !== "string" || typeof text !== "string") return true;
  const cleanName = name.trim();
  const cleanText = text.trim();
  if (cleanName.length < 2 || cleanName.length > 30) return true;
  if (cleanText.length < 2 || cleanText.length > 160) return true;
  if (BOT_NAME_PATTERN.test(cleanName)) return true;
  if (looksLikeToken(cleanName) || looksLikeToken(cleanText)) return true;
  if (/<[^>]*>/.test(cleanText)) return true;
  if (/^(.)\1{4,}$/.test(cleanText.replace(/\s+/g, ""))) return true;
  const uniqueChars = new Set(cleanText.toLowerCase().replace(/\s/g, ""));
  if (uniqueChars.size < 2 && cleanText.length > 4) return true;
  return false;
}

function sanitizeNoteForPublic(note) {
  const { secret: _secret, ...publicData } = note;
  return publicData;
}

function parseNote(value) {
  if (!value) return null;
  if (typeof value === "object") return { ...value };
  if (typeof value !== "string") return null;

  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function fallbackPosition(index, id) {
  const seed = Math.abs(Number(id) || index + 1);
  const column = index % 3;
  const row = Math.floor(index / 3);
  const jitterX = (seed % 9) - 4;
  const jitterY = (Math.floor(seed / 4) % 7) - 3;

  return {
    x: clamp(6 + column * 24 + jitterX, 3, 68),
    y: clamp(8 + (row % 3) * 24 + jitterY, 4, 64),
    rotation: (seed % 11) - 5,
  };
}

function memoryOrderedNotes() {
  return [...memory.notes.values()]
    .sort((a, b) => Number(b.id) - Number(a.id))
    .slice(0, MAX_NOTES)
    .map((note) => ({
      ...note,
      likes: Math.max(
        0,
        Number(
          memory.likes.get(String(note.id)) ?? note.likes ?? 0,
        ) || 0,
      ),
    }));
}

function memoryAddNote(note) {
  const field = String(note.id);
  memory.notes.set(field, note);
  if (!memory.likes.has(field)) {
    memory.likes.set(field, Math.max(0, Number(note.likes) || 0));
  }

  const ordered = [...memory.notes.keys()].sort(
    (a, b) => Number(b) - Number(a),
  );

  ordered.slice(MAX_NOTES).forEach((id) => {
    memory.notes.delete(id);
    memory.likes.delete(id);
    for (const key of memory.liked) {
      if (key.endsWith(`:${id}`)) memory.liked.delete(key);
    }
  });
}

async function ensureMigration() {
  if (migrationAttempted) return;
  migrationAttempted = true;

  try {
    const marker = await kv.get(MIGRATED_KEY);
    if (marker) return;

    const legacy = await kv.lrange(LEGACY_KEY, 0, MAX_NOTES - 1);
    if (Array.isArray(legacy)) {
      const notes = legacy
        .map((raw) => parseNote(raw))
        .filter((note) => note && note.id !== undefined && note.id !== null);

      await Promise.all(
        notes.map((note) => {
          const field = String(note.id);
          return Promise.all([
            kv.hsetnx(NOTES_KEY, field, JSON.stringify(note)),
            kv.zadd(ORDER_KEY, {
              score: Number(note.id),
              member: field,
            }),
            kv.hsetnx(
              LIKES_KEY,
              field,
              Math.max(0, Number(note.likes) || 0),
            ),
          ]);
        }),
      );
    }

    await kv.set(MIGRATED_KEY, Date.now());
  } catch {}
}

async function getLikeCount(id, fallback = 0) {
  const field = String(id);
  try {
    const value = await kv.hget(LIKES_KEY, field);
    return Math.max(0, Number(value ?? fallback) || 0);
  } catch {
    return Math.max(
      0,
      Number(memory.likes.get(field) ?? fallback) || 0,
    );
  }
}

async function getNote(id) {
  const field = String(id);
  try {
    const note = parseNote(await kv.hget(NOTES_KEY, field));
    if (!note) return null;
    note.likes = await getLikeCount(field, note.likes);
    return note;
  } catch {
    const note = memory.notes.get(field);
    if (!note) return null;
    return {
      ...note,
      likes: Math.max(
        0,
        Number(memory.likes.get(field) ?? note.likes ?? 0) || 0,
      ),
    };
  }
}

async function listNotes() {
  await ensureMigration();

  try {
    const ids = await kv.zrange(ORDER_KEY, 0, MAX_NOTES - 1, {
      rev: true,
    });
    if (!Array.isArray(ids) || ids.length === 0) return [];

    const rawNotes = await kv.hmget(NOTES_KEY, ...ids);
    let likeCounts = {};

    try {
      likeCounts = (await kv.hgetall(LIKES_KEY)) || {};
    } catch {}

    const notes = [];

    for (const id of ids) {
      const note = parseNote(rawNotes?.[id]);
      if (!note) continue;

      const storedLikes = likeCounts[id];
      note.likes = Math.max(
        0,
        Number(storedLikes ?? note.likes ?? 0) || 0,
      );
      notes.push(note);
    }

    return notes;
  } catch {
    return memoryOrderedNotes();
  }
}

async function saveNote(note) {
  const field = String(note.id);
  try {
    await kv.hset(NOTES_KEY, { [field]: JSON.stringify(note) });
  } catch {
    memory.notes.set(field, note);
  }
}

async function createNoteRecord(note) {
  const field = String(note.id);

  try {
    await kv.hset(NOTES_KEY, { [field]: JSON.stringify(note) });
    await kv.zadd(ORDER_KEY, {
      score: Number(note.id),
      member: field,
    });
    await kv.hsetnx(LIKES_KEY, field, 0);

    const overflow = await kv.zrange(ORDER_KEY, 0, -(MAX_NOTES + 1));
    if (Array.isArray(overflow) && overflow.length > 0) {
      await kv.zremrangebyrank(ORDER_KEY, 0, -(MAX_NOTES + 1));
      await kv.hdel(NOTES_KEY, ...overflow);
      await kv.hdel(LIKES_KEY, ...overflow);
      await Promise.all(overflow.map((id) => kv.del(likedKey(id))));
    }
  } catch {
    memoryAddNote(note);
  }
}

async function removeNoteRecord(id) {
  const field = String(id);

  try {
    await kv.hdel(NOTES_KEY, field);
    await kv.zrem(ORDER_KEY, field);
    await kv.hdel(LIKES_KEY, field);
    await kv.del(likedKey(field));
  } catch {
    memory.notes.delete(field);
    memory.likes.delete(field);
    for (const key of memory.liked) {
      if (key.endsWith(`:${field}`)) memory.liked.delete(key);
    }
  }
}

async function addLike(noteId, actor) {
  const note = await getNote(noteId);
  if (!note) return { status: 404, error: "Note not found" };

  const field = String(noteId);
  const fallback = Math.max(0, Number(note.likes) || 0);

  try {
    await kv.hsetnx(LIKES_KEY, field, fallback);
    const added = await kv.sadd(likedKey(field), actor);
    if (added) {
      try {
        await kv.expire(likedKey(field), LIKED_TTL_SECONDS);
      } catch {}
    }
    const likes = added
      ? await kv.hincrby(LIKES_KEY, field, 1)
      : await kv.hget(LIKES_KEY, field);

    return { likes: Math.max(0, Number(likes ?? fallback) || 0) };
  } catch {
    const key = `${actor}:${field}`;
    if (!memory.liked.has(key)) {
      memory.liked.add(key);
      memory.likes.set(field, fallback + 1);
    }

    return {
      likes: Math.max(
        0,
        Number(memory.likes.get(field) ?? fallback) || 0,
      ),
    };
  }
}

async function removeLike(noteId, actor) {
  const note = await getNote(noteId);
  if (!note) return { status: 404, error: "Note not found" };

  const field = String(noteId);
  const fallback = Math.max(0, Number(note.likes) || 0);

  try {
    await kv.hsetnx(LIKES_KEY, field, fallback);
    const removed = await kv.srem(likedKey(field), actor);
    const likes = removed
      ? await kv.hincrby(LIKES_KEY, field, -1)
      : await kv.hget(LIKES_KEY, field);

    const normalized = Math.max(0, Number(likes ?? fallback) || 0);
    if (Number(likes) < 0) {
      await kv.hset(LIKES_KEY, { [field]: 0 });
    }

    return { likes: normalized };
  } catch {
    const key = `${actor}:${field}`;
    if (memory.liked.has(key)) {
      memory.liked.delete(key);
      memory.likes.set(field, Math.max(0, fallback - 1));
    }

    return {
      likes: Math.max(
        0,
        Number(memory.likes.get(field) ?? fallback) || 0,
      ),
    };
  }
}

async function takePostSlot(actor) {
  try {
    const allowed = await kv.set(`guestbook:post:${actor}`, "1", {
      nx: true,
      ex: POST_COOLDOWN_SECONDS,
    });
    return Boolean(allowed);
  } catch {
    const now = Date.now();
    const until = memory.posts.get(actor) || 0;
    if (until > now) return false;
    memory.posts.set(actor, now + POST_COOLDOWN_SECONDS * 1000);
    return true;
  }
}

async function takeSubnetSlot(subnet) {
  const key = `guestbook:postnet:${subnet}`;
  try {
    const count = await kv.incr(key);
    if (count === 1) {
      await kv.expire(key, POST_SUBNET_WINDOW_SECONDS);
    }
    return count <= POST_SUBNET_LIMIT;
  } catch {
    return true;
  }
}

export default async function handler(request) {
  try {
    if (request.method === "GET") {
      const allNotes = await listNotes();
      const updates = {};
      const publicNotes = [];

      allNotes.forEach((note, index) => {
        if (!note || !note.name || !note.text) return;
        if (containsBannedContent(note.name, note.text)) return;

        const fallback = fallbackPosition(index, note.id);
        let changed = false;

        let x = Number(note.x);
        let y = Number(note.y);
        if (!Number.isFinite(x)) {
          x = fallback.x;
          changed = true;
        }
        if (!Number.isFinite(y)) {
          y = fallback.y;
          changed = true;
        }

        const nextX = clamp(Math.round(x), 2, 70);
        const nextY = clamp(Math.round(y), 2, 66);
        if (nextX !== note.x || nextY !== note.y) {
          note.x = nextX;
          note.y = nextY;
          changed = true;
        }

        let rotation = Number(note.rotation);
        if (!Number.isFinite(rotation)) {
          rotation = fallback.rotation;
          changed = true;
        }
        const nextRotation = clamp(Math.round(rotation), -8, 8);
        if (nextRotation !== note.rotation) {
          note.rotation = nextRotation;
          changed = true;
        }

        if (!note.date) {
          note.date = new Date().toISOString();
          changed = true;
        }

        if (changed) updates[String(note.id)] = JSON.stringify(note);
        publicNotes.push(sanitizeNoteForPublic(note));
      });

      if (Object.keys(updates).length > 0) {
        try {
          await kv.hset(NOTES_KEY, updates);
        } catch {}
      }

      return Response.json(
        { success: true, messages: publicNotes },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    if (request.method !== "POST") {
      return Response.json(
        { success: false, error: "Method not allowed" },
        { status: 405 },
      );
    }

    await ensureMigration();

    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json(
        { success: false, error: "Invalid request body" },
        { status: 400 },
      );
    }

    if (!body || typeof body !== "object") {
      return Response.json(
        { success: false, error: "Invalid request body" },
        { status: 400 },
      );
    }

    const ip = getClientIp(request);
    const actor = await hashKey(ip);
    const subnet = await hashKey(subnetOf(ip));

    if (body.action === "move") {
      const id = Number(body.id);
      const secret = body.secret;
      const x = Number(body.x);
      const y = Number(body.y);

      if (
        !Number.isFinite(id) ||
        !secret ||
        !Number.isFinite(x) ||
        !Number.isFinite(y)
      ) {
        return Response.json(
          { success: false, error: "Missing required fields" },
          { status: 400 },
        );
      }

      const note = await getNote(id);
      if (!note) {
        return Response.json(
          { success: false, error: "Note not found" },
          { status: 404 },
        );
      }

      if (note.secret && note.secret !== secret) {
        return Response.json(
          { success: false, error: "Unauthorized" },
          { status: 403 },
        );
      }

      note.x = clamp(Math.round(x), 2, 70);
      note.y = clamp(Math.round(y), 2, 66);
      await saveNote(note);

      return Response.json({
        success: true,
        id,
        x: note.x,
        y: note.y,
      });
    }

    if (body.action === "like" || body.action === "unlike") {
      const id = Number(body.id);
      if (!Number.isFinite(id)) {
        return Response.json(
          { success: false, error: "Invalid note ID" },
          { status: 400 },
        );
      }

      const result =
        body.action === "like"
          ? await addLike(id, actor)
          : await removeLike(id, actor);

      if (result.error) {
        return Response.json(
          { success: false, error: result.error },
          { status: result.status || 400 },
        );
      }

      return Response.json({ success: true, likes: result.likes });
    }

    if (body.action === "delete") {
      const id = Number(body.id);
      const secret = body.secret;

      if (!Number.isFinite(id) || !secret) {
        return Response.json(
          { success: false, error: "Missing note ID or secret" },
          { status: 400 },
        );
      }

      const note = await getNote(id);
      if (!note) {
        return Response.json(
          { success: false, error: "Note not found" },
          { status: 404 },
        );
      }

      if (note.secret && note.secret !== secret) {
        return Response.json(
          { success: false, error: "Unauthorized" },
          { status: 403 },
        );
      }

      await removeNoteRecord(id);
      return Response.json({ success: true, id });
    }

    if (body.action === "edit") {
      const id = Number(body.id);
      const secret = body.secret;
      const newText = (body.text || "").trim();
      const newColor = ALLOWED_COLORS.includes(body.color)
        ? body.color
        : "yellow";

      if (!Number.isFinite(id) || !secret) {
        return Response.json(
          { success: false, error: "Missing note ID or secret" },
          { status: 400 },
        );
      }

      if (newText.length < 2 || newText.length > 160) {
        return Response.json(
          { success: false, error: "Invalid text length" },
          { status: 400 },
        );
      }

      if (containsBannedContent("", newText) || isSpam("user", newText)) {
        return Response.json(
          { success: false, error: "Content not allowed" },
          { status: 400 },
        );
      }

      const note = await getNote(id);
      if (!note) {
        return Response.json(
          { success: false, error: "Note not found" },
          { status: 404 },
        );
      }

      if (note.secret && note.secret !== secret) {
        return Response.json(
          { success: false, error: "Unauthorized" },
          { status: 403 },
        );
      }

      note.text = newText;
      note.color = newColor;
      note.editedAt = new Date().toISOString();

      await saveNote(note);

      return Response.json({
        success: true,
        message: sanitizeNoteForPublic(note),
      });
    }

    if (body.honeypot || looksLikeToken(body.name) || looksLikeToken(body.text)) {
      return trollResponse(400, request.url);
    }

    if (isSpam(body.name, body.text) || containsBannedContent(body.name, body.text)) {
      return Response.json(
        { success: false, error: "Content not allowed" },
        { status: 400 },
      );
    }

    if (!(await verifyTurnstile(body.turnstileToken, ip))) {
      return trollResponse(403, request.url);
    }

    if (!(await takePostSlot(actor))) {
      return Response.json(
        {
          success: false,
          error: "Please wait before posting again",
        },
        { status: 429 },
      );
    }

    if (!(await takeSubnetSlot(subnet))) {
      return trollResponse(429, request.url);
    }

    const normalizedText = body.text.trim().toLowerCase().replace(/\s+/g, " ");
    if (normalizedText.length >= 12) {
      try {
        const fresh = await kv.set(`guestbook:text:${await hashKey(normalizedText)}`, "1", {
          nx: true,
          ex: 3600,
        });
        if (!fresh) {
          return trollResponse(429, request.url);
        }
      } catch {}
    }

    let id = Date.now() * 100 + Math.floor(Math.random() * 100);
    try {
      while (await kv.hexists(NOTES_KEY, String(id))) id += 1;
    } catch {
      while (memory.notes.has(String(id))) id += 1;
    }

    // Edit/delete token: must come from a CSPRNG, not Math.random.
    const noteSecret =
      typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : Array.from(crypto.getRandomValues(new Uint8Array(16)))
            .map((byte) => byte.toString(16).padStart(2, "0"))
            .join("");
    const color = ALLOWED_COLORS.includes(body.color)
      ? body.color
      : "yellow";
    const x = clamp(
      Number.isFinite(Number(body.x))
        ? Math.round(Number(body.x))
        : Math.floor(Math.random() * 60) + 6,
      2,
      70,
    );
    const y = clamp(
      Number.isFinite(Number(body.y))
        ? Math.round(Number(body.y))
        : Math.floor(Math.random() * 50) + 8,
      2,
      66,
    );
    const rotation = clamp(
      Number.isFinite(Number(body.rotation))
        ? Math.round(Number(body.rotation))
        : Math.floor(Math.random() * 10) - 5,
      -8,
      8,
    );

    const newNote = {
      id,
      name: body.name.trim(),
      text: body.text.trim(),
      color,
      x,
      y,
      rotation,
      date: new Date().toISOString(),
      likes: 0,
      secret: noteSecret,
    };

    await createNoteRecord(newNote);

    return Response.json(
      {
        success: true,
        message: sanitizeNoteForPublic(newNote),
        secret: noteSecret,
      },
      { status: 201 },
    );
  } catch {
    return Response.json(
      { success: false, error: "Unable to save note" },
      { status: 500 },
    );
  }
}
