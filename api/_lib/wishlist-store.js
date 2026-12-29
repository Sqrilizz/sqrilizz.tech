import { kv } from "@vercel/kv";
import { wishlist } from "../../src/config/wishlist.js";

export const RESERVATIONS_KEY = "wishlist:reservations";
export const GOT_KEY = "wishlist:got";
export const RESERVATION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

const items = new Map(wishlist.map((item) => [item.id, item]));

export const wishById = (id) => items.get(id);

export function parseRecord(value) {
  if (value && typeof value === "object") return value;
  if (typeof value !== "string") return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export async function readGot() {
  const stored = (await kv.hkeys(GOT_KEY)) || [];
  const got = new Set(stored.filter((id) => items.has(id)));
  for (const item of wishlist) if (item.got) got.add(item.id);
  return got;
}

export async function readReservations() {
  const [raw, got] = await Promise.all([kv.hgetall(RESERVATIONS_KEY), readGot()]);
  const now = Date.now();
  const active = new Map();
  const stale = [];

  for (const [id, value] of Object.entries(raw || {})) {
    const record = parseRecord(value);
    if (!record || !items.has(id) || got.has(id) || record.expiresAt <= now) {
      stale.push(id);
      continue;
    }
    active.set(id, record);
  }

  if (stale.length > 0) await kv.hdel(RESERVATIONS_KEY, ...stale);
  return { active, got };
}

export async function getReservation(id) {
  const record = parseRecord(await kv.hget(RESERVATIONS_KEY, id));
  if (!record || record.expiresAt <= Date.now()) return null;
  return record;
}

export async function releaseReservation(id) {
  return (await kv.hdel(RESERVATIONS_KEY, id)) > 0;
}

export async function markGot(id) {
  await kv.hset(GOT_KEY, { [id]: Date.now() });
  await kv.hdel(RESERVATIONS_KEY, id);
}

export async function unmarkGot(id) {
  await kv.hdel(GOT_KEY, id);
}
