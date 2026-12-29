import { kv } from "@vercel/kv";
import { getClientIp, subnetOf } from "./_lib/client-ip.js";
import {
  BOT_NAME_PATTERN,
  containsBannedContent,
  containsSlur,
  looksLikeToken,
} from "./_lib/moderation.js";
import {
  buttons,
  escapeHtml,
  ownerChatId,
  telegram,
  telegramConfigured,
} from "./_lib/telegram.js";
import { verifyTurnstile } from "./_lib/turnstile.js";
import {
  PLEDGES_KEY,
  RESERVATIONS_KEY,
  RESERVATION_TTL_MS,
  getPledge,
  getReservation,
  pledgeField,
  pledgedTotal,
  readState,
  releasePledge,
  releaseReservation,
  wishById,
} from "./_lib/wishlist-store.js";

export const config = { runtime: "edge" };

const COOLDOWN_SECONDS = 60;
const MAX_ACTIVE_PER_VISITOR = 2;
const MIN_PLEDGE = 5;
const NOTIFY_PER_HOUR = 5;
const TURNSTILE_ACTION = "wishlist";
const CONTACT_PATTERN = /^@?[A-Za-z0-9_.]{2,32}$/;

const cooldownKey = (visitor) => `wishlist:cooldown:${visitor}`;
const notifyKey = () => `wishlist:notify:${Math.floor(Date.now() / 3600000)}`;

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

const fail = (status, error) => json(status, { success: false, error });

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function visitorHash(value) {
  const salt = process.env.IP_HASH_SALT || "sqrilizz-wishlist";
  return (await sha256Hex(`${salt}:${value}`)).slice(0, 20);
}

function cleanName(value) {
  if (typeof value !== "string") return null;
  const name = value.replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 30) return null;
  if (/[<>]/.test(name)) return null;
  if (BOT_NAME_PATTERN.test(name) || looksLikeToken(name)) return null;
  if (containsBannedContent(name)) return null;
  return name;
}

function cleanContact(value) {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value !== "string") return null;
  const contact = value.trim();
  if (contact === "") return "";
  if (!CONTACT_PATTERN.test(contact) || containsSlur(contact)) return null;
  return contact;
}

const formatDate = (ms) =>
  new Date(ms).toLocaleDateString("ru-RU", { timeZone: "Europe/Tallinn" });

function describeWish(item) {
  const price = item.price !== undefined ? ` (~${item.price} €)` : "";
  return `<b>${escapeHtml(item.title)}</b>${price}`;
}

function describeGifter(record) {
  const contact = record.contact ? ` (${escapeHtml(record.contact)})` : "";
  return `<b>${escapeHtml(record.name)}</b>${contact}`;
}

async function notifyOwner(text, replyMarkup) {
  if (!telegramConfigured()) return;
  try {
    const key = notifyKey();
    const count = await kv.incr(key);
    if (count === 1) await kv.expire(key, 3600);
    if (count > NOTIFY_PER_HOUR + 1) return;

    const message =
      count === NOTIFY_PER_HOUR + 1
        ? `⚠️ Больше ${NOTIFY_PER_HOUR} событий в вишлисте за час, уведомления приглушены до конца часа. /wishlist покажет все брони. Если это атака, поставь WISHLIST_LOCKED=1 в Vercel.`
        : text;

    await telegram("sendMessage", {
      chat_id: ownerChatId(),
      text: message,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...(count <= NOTIFY_PER_HOUR && replyMarkup
        ? { reply_markup: replyMarkup }
        : {}),
    });
  } catch (error) {
    console.error("wishlist notify failed:", error.message);
  }
}

async function admit(body, ip) {
  if (process.env.WISHLIST_LOCKED === "1")
    return { error: fail(503, "locked") };

  if (!(await verifyTurnstile(body.turnstileToken, ip, TURNSTILE_ACTION))) {
    return { error: fail(403, "verification") };
  }

  const name = cleanName(body.name);
  if (!name) return { error: fail(400, "name") };
  const contact = cleanContact(body.contact);
  if (contact === null) return { error: fail(400, "contact") };

  const [visitor, network] = await Promise.all([
    visitorHash(ip),
    visitorHash(subnetOf(ip)),
  ]);
  const state = await readState();
  const ownedBy = (record) => record.by === visitor || record.net === network;
  const active =
    [...state.reservations.values()].filter(ownedBy).length +
    [...state.pledges.values()].flat().filter(ownedBy).length;

  return { name, contact, visitor, network, state, ownedBy, active };
}

async function startCooldown(visitor) {
  return kv.set(cooldownKey(visitor), "1", { nx: true, ex: COOLDOWN_SECONDS });
}

async function newSecret() {
  const secret = crypto.randomUUID();
  return { secret, hash: await sha256Hex(secret) };
}

async function reserve(id, item, body, ip) {
  const gate = await admit(body, ip);
  if (gate.error) return gate.error;
  const { name, contact, visitor, network, state, active } = gate;

  if (state.got.has(id)) return fail(404, "not_found");
  if (state.reservations.has(id)) return fail(409, "taken");
  if (state.pledges.has(id)) return fail(409, "pooling");
  if (active >= MAX_ACTIVE_PER_VISITOR) return fail(429, "limit");
  if (!(await startCooldown(visitor))) return fail(429, "cooldown");

  const { secret, hash } = await newSecret();
  const now = Date.now();
  const record = {
    at: now,
    expiresAt: now + RESERVATION_TTL_MS,
    by: visitor,
    net: network,
    secret: hash,
    name,
    contact,
    public: body.public === true,
  };

  const created = await kv.hsetnx(RESERVATIONS_KEY, id, JSON.stringify(record));
  if (!created) return fail(409, "taken");

  await notifyOwner(
    `🎁 ${describeGifter(record)} бронирует ${describeWish(item)}\nбронь до ${formatDate(record.expiresAt)}${record.public ? " · имя видно на сайте" : ""}`,
    buttons([
      [
        ["снять бронь", `wl:release:${id}`],
        ["подарено ✓", `wl:got:${id}`],
      ],
    ]),
  );

  return json(200, { success: true, id, secret, expiresAt: record.expiresAt });
}

async function pledge(id, item, body, ip) {
  if (!item.pool || item.price === undefined) return fail(400, "bad_request");

  const amount = body.amount;
  if (!Number.isInteger(amount) || amount < 1) return fail(400, "amount");

  const gate = await admit(body, ip);
  if (gate.error) return gate.error;
  const { name, contact, visitor, network, state, ownedBy, active } = gate;

  if (state.got.has(id)) return fail(404, "not_found");
  if (state.reservations.has(id)) return fail(409, "taken");

  const existing = state.pledges.get(id) || [];
  const remaining = item.price - pledgedTotal(existing);
  if (remaining <= 0) return fail(409, "funded");
  if (amount < Math.min(MIN_PLEDGE, remaining) || amount > remaining) {
    return fail(400, "amount");
  }
  if (existing.some(ownedBy)) return fail(409, "already_pledged");
  if (active >= MAX_ACTIVE_PER_VISITOR) return fail(429, "limit");
  if (!(await startCooldown(visitor))) return fail(429, "cooldown");

  const { secret, hash } = await newSecret();
  const pledgeId = crypto.randomUUID().slice(0, 8);
  const now = Date.now();
  const record = {
    at: now,
    expiresAt: now + RESERVATION_TTL_MS,
    by: visitor,
    net: network,
    secret: hash,
    name,
    contact,
    amount,
    public: body.public === true,
  };

  const created = await kv.hsetnx(
    PLEDGES_KEY,
    pledgeField(id, pledgeId),
    JSON.stringify(record),
  );
  if (!created) return fail(409, "already_pledged");

  const total = pledgedTotal(existing) + amount;
  await notifyOwner(
    `💶 ${describeGifter(record)} скидывается <b>${amount} €</b> на ${describeWish(item)}\nсобрано ${total} из ${item.price} €${total >= item.price ? " · хватает целиком 🎉" : ""}`,
    buttons([
      [
        ["убрать взнос", `wl:unpledge:${id}:${pledgeId}`],
        ["подарено ✓", `wl:got:${id}`],
      ],
    ]),
  );

  return json(200, {
    success: true,
    id,
    pledgeId,
    secret,
    amount,
    expiresAt: record.expiresAt,
  });
}

async function verifySecret(record, secret) {
  return (
    typeof secret === "string" &&
    secret.length <= 64 &&
    record.secret === (await sha256Hex(secret))
  );
}

async function release(id, item, body) {
  const record = await getReservation(id);
  if (!record) return json(200, { success: true, id });
  if (!(await verifySecret(record, body.secret))) return fail(403, "forbidden");

  await releaseReservation(id);
  await notifyOwner(
    `↩️ ${describeGifter(record)} снимает бронь с ${describeWish(item)}`,
  );
  return json(200, { success: true, id });
}

async function unpledge(id, item, body) {
  const pledgeId = typeof body.pledgeId === "string" ? body.pledgeId : "";
  if (!/^[a-f0-9-]{8}$/.test(pledgeId)) return fail(400, "bad_request");

  const record = await getPledge(id, pledgeId);
  if (!record) return json(200, { success: true, id });
  if (!(await verifySecret(record, body.secret))) return fail(403, "forbidden");

  await releasePledge(id, pledgeId);
  await notifyOwner(
    `↩️ ${describeGifter(record)} убирает взнос ${record.amount} € с ${describeWish(item)}`,
  );
  return json(200, { success: true, id });
}

function publicView({ reservations, pledges, got }) {
  return {
    success: true,
    reserved: [...reservations].map(([id, record]) => ({
      id,
      name: record.public ? record.name : null,
      expiresAt: record.expiresAt,
    })),
    pools: [...pledges].map(([id, list]) => ({
      id,
      pledged: pledgedTotal(list),
      count: list.length,
      names: list
        .filter((record) => record.public)
        .map((record) => record.name),
    })),
    got: [...got],
  };
}

const ACTIONS = { reserve, pledge, release, unpledge };

export default async function handler(request) {
  try {
    if (request.method === "GET") {
      return json(200, publicView(await readState()));
    }

    if (request.method !== "POST") return fail(405, "method_not_allowed");

    let body;
    try {
      body = await request.json();
    } catch {
      return fail(400, "bad_request");
    }

    const id = typeof body?.id === "string" ? body.id : "";
    const item = wishById(id);
    if (!item || item.got) return fail(404, "not_found");

    if (!Object.hasOwn(ACTIONS, body.action)) return fail(400, "bad_request");
    const action = ACTIONS[body.action];
    return await action(id, item, body, getClientIp(request));
  } catch (error) {
    console.error("wishlist failed:", error.message);
    return fail(503, "unavailable");
  }
}
