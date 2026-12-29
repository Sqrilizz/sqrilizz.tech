import { kv } from "@vercel/kv";
import { wishlist } from "../../src/config/wishlist.js";

export const RESERVATIONS_KEY = "wishlist:reservations";
export const PLEDGES_KEY = "wishlist:pledges";
export const GOT_KEY = "wishlist:got";
export const RESERVATION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

const items = new Map(wishlist.map((item) => [item.id, item]));

export const wishById = (id) => items.get(id);
export const pledgeField = (id, pledgeId) => `${id}:${pledgeId}`;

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

export async function readState() {
  const [rawReservations, rawPledges, got] = await Promise.all([
    kv.hgetall(RESERVATIONS_KEY),
    kv.hgetall(PLEDGES_KEY),
    readGot(),
  ]);
  const now = Date.now();
  const isLive = (id, record) =>
    record && items.has(id) && !got.has(id) && record.expiresAt > now;

  const reservations = new Map();
  const staleReservations = [];
  for (const [id, value] of Object.entries(rawReservations || {})) {
    const record = parseRecord(value);
    if (isLive(id, record)) reservations.set(id, record);
    else staleReservations.push(id);
  }

  const pledges = new Map();
  const stalePledges = [];
  for (const [field, value] of Object.entries(rawPledges || {})) {
    const separator = field.lastIndexOf(":");
    const id = field.slice(0, separator);
    const record = parseRecord(value);
    if (!isLive(id, record)) {
      stalePledges.push(field);
      continue;
    }
    if (!pledges.has(id)) pledges.set(id, []);
    pledges.get(id).push({ ...record, pledgeId: field.slice(separator + 1) });
  }
  for (const list of pledges.values()) list.sort((a, b) => a.at - b.at);

  await Promise.all([
    staleReservations.length > 0
      ? kv.hdel(RESERVATIONS_KEY, ...staleReservations)
      : null,
    stalePledges.length > 0 ? kv.hdel(PLEDGES_KEY, ...stalePledges) : null,
  ]);

  return { reservations, pledges, got };
}

export const pledgedTotal = (list = []) =>
  list.reduce((sum, pledge) => sum + pledge.amount, 0);

export async function getReservation(id) {
  const record = parseRecord(await kv.hget(RESERVATIONS_KEY, id));
  if (!record || record.expiresAt <= Date.now()) return null;
  return record;
}

export async function getPledge(id, pledgeId) {
  const record = parseRecord(
    await kv.hget(PLEDGES_KEY, pledgeField(id, pledgeId)),
  );
  if (!record || record.expiresAt <= Date.now()) return null;
  return record;
}

export async function releaseReservation(id) {
  return (await kv.hdel(RESERVATIONS_KEY, id)) > 0;
}

export async function releasePledge(id, pledgeId) {
  return (await kv.hdel(PLEDGES_KEY, pledgeField(id, pledgeId))) > 0;
}

export async function markGot(id) {
  const fields = Object.keys((await kv.hgetall(PLEDGES_KEY)) || {}).filter(
    (field) => field.slice(0, field.lastIndexOf(":")) === id,
  );
  await kv.hset(GOT_KEY, { [id]: Date.now() });
  await kv.hdel(RESERVATIONS_KEY, id);
  if (fields.length > 0) await kv.hdel(PLEDGES_KEY, ...fields);
}

export async function unmarkGot(id) {
  await kv.hdel(GOT_KEY, id);
}
