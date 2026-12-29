import { kv } from "@vercel/kv";

export const MAX_NOTES = 40;
export const ALLOWED_COLORS = ["yellow", "mint", "sky", "rose", "lavender"];

const NOTES_KEY = "guestbook:notes";
const ORDER_KEY = "guestbook:order";
const LIKES_KEY = "guestbook:likes";
const LEGACY_KEY = "guestbook:messages";
const MIGRATED_KEY = "guestbook:migrated:v2";
const POST_COOLDOWN_SECONDS = 15;
const POST_SUBNET_LIMIT = 3;
const POST_SUBNET_WINDOW_SECONDS = 600;
const LIKED_TTL_SECONDS = 60 * 60 * 24 * 30;

const memory = {
  notes: new Map(),
  likes: new Map(),
  liked: new Set(),
  posts: new Map(),
};

let migrationAttempted = false;

const likedKey = (id) => `guestbook:liked:${id}`;

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function parseNote(value) {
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

export function sanitizeNoteForPublic(note) {
  const { secret: _secret, ...publicData } = note;
  return publicData;
}

export function fallbackPosition(index, id) {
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
        Number(memory.likes.get(String(note.id)) ?? note.likes ?? 0) || 0,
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

export async function ensureMigration() {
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
            kv.hsetnx(LIKES_KEY, field, Math.max(0, Number(note.likes) || 0)),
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
    return Math.max(0, Number(memory.likes.get(field) ?? fallback) || 0);
  }
}

export async function getNote(id) {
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

export async function listNotes() {
  await ensureMigration();

  try {
    const ids = await kv.zrange(ORDER_KEY, 0, MAX_NOTES - 1, {
      rev: true,
    });
    if (!Array.isArray(ids) || ids.length === 0) return [];

    const rawNotes = await kv.hmget(NOTES_KEY, ...ids.map(String));
    let likeCounts = {};

    try {
      likeCounts = (await kv.hgetall(LIKES_KEY)) || {};
    } catch {}

    const notes = [];

    for (const id of ids) {
      const note = parseNote(rawNotes?.[id]);
      if (!note) continue;

      const storedLikes = likeCounts[id];
      note.likes = Math.max(0, Number(storedLikes ?? note.likes ?? 0) || 0);
      notes.push(note);
    }

    return notes;
  } catch {
    return memoryOrderedNotes();
  }
}

export async function saveNote(note) {
  const field = String(note.id);
  try {
    await kv.hset(NOTES_KEY, { [field]: JSON.stringify(note) });
  } catch {
    memory.notes.set(field, note);
  }
}

export async function saveNotesBatch(updates) {
  if (Object.keys(updates).length === 0) return;
  try {
    await kv.hset(NOTES_KEY, updates);
  } catch {}
}

export async function createNoteRecord(note) {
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
      await kv.hdel(NOTES_KEY, ...overflow.map(String));
      await kv.hdel(LIKES_KEY, ...overflow.map(String));
      await Promise.all(overflow.map((id) => kv.del(likedKey(id))));
    }
  } catch {
    memoryAddNote(note);
  }
}

export async function removeNoteRecord(id) {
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

export async function addLike(noteId, actor) {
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
      likes: Math.max(0, Number(memory.likes.get(field) ?? fallback) || 0),
    };
  }
}

export async function removeLike(noteId, actor) {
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
      likes: Math.max(0, Number(memory.likes.get(field) ?? fallback) || 0),
    };
  }
}

export async function takePostSlot(actor) {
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

export async function takeSubnetSlot(subnet) {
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

export async function nextNoteId() {
  let id = Date.now() * 100 + Math.floor(Math.random() * 100);
  try {
    while (await kv.hexists(NOTES_KEY, String(id))) id += 1;
  } catch {
    while (memory.notes.has(String(id))) id += 1;
  }
  return id;
}

export async function claimUniqueText(key) {
  try {
    const fresh = await kv.set(key, "1", { nx: true, ex: 3600 });
    return Boolean(fresh);
  } catch {
    return true;
  }
}
