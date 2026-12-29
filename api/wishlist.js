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
  RESERVATIONS_KEY,
  RESERVATION_TTL_MS,
  getReservation,
  readReservations,
  releaseReservation,
  wishById,
} from "./_lib/wishlist-store.js";

export const config = { runtime: "edge" };

const COOLDOWN_SECONDS = 60;
const MAX_ACTIVE_PER_VISITOR = 2;
const NOTIFY_PER_HOUR = 5;
const TURNSTILE_ACTION = "wishlist";
const CONTACT_PATTERN = /^@?[A-Za-z0-9_.]{2,32}$/;

const cooldownKey = (visitor) => `wishlist:cooldown:${visitor}`;
const notifyKey = () =>
  `wishlist:notify:${Math.floor(Date.now() / 3600000)}`;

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

async function reserve(id, body, ip) {
  if (process.env.WISHLIST_LOCKED === "1") return fail(503, "locked");

  if (!(await verifyTurnstile(body.turnstileToken, ip, TURNSTILE_ACTION))) {
    return fail(403, "verification");
  }

  const name = cleanName(body.name);
  if (!name) return fail(400, "name");
  const contact = cleanContact(body.contact);
  if (contact === null) return fail(400, "contact");

  const [visitor, network] = await Promise.all([
    visitorHash(ip),
    visitorHash(subnetOf(ip)),
  ]);
  const { active, got } = await readReservations();

  if (got.has(id)) return fail(404, "not_found");
  if (active.has(id)) return fail(409, "taken");

  const mine = [...active.values()].filter(
    (record) => record.by === visitor || record.net === network,
  );
  if (mine.length >= MAX_ACTIVE_PER_VISITOR) return fail(429, "limit");

  const fresh = await kv.set(cooldownKey(visitor), "1", {
    nx: true,
    ex: COOLDOWN_SECONDS,
  });
  if (!fresh) return fail(429, "cooldown");

  const secret = crypto.randomUUID();
  const now = Date.now();
  const record = {
    at: now,
    expiresAt: now + RESERVATION_TTL_MS,
    by: visitor,
    net: network,
    secret: await sha256Hex(secret),
    name,
    contact,
    public: body.public === true,
  };

  const created = await kv.hsetnx(RESERVATIONS_KEY, id, JSON.stringify(record));
  if (!created) return fail(409, "taken");

  await notifyOwner(
    `🎁 ${describeGifter(record)} бронирует ${describeWish(wishById(id))}\nбронь до ${formatDate(record.expiresAt)}${record.public ? " · имя видно на сайте" : ""}`,
    buttons([
      [
        ["снять бронь", `wl:release:${id}`],
        ["подарено ✓", `wl:got:${id}`],
      ],
    ]),
  );

  return json(200, {
    success: true,
    id,
    secret,
    expiresAt: record.expiresAt,
  });
}

async function release(id, body) {
  if (typeof body.secret !== "string" || body.secret.length > 64) {
    return fail(400, "bad_request");
  }

  const record = await getReservation(id);
  if (!record) return json(200, { success: true, id });

  if (record.secret !== (await sha256Hex(body.secret))) {
    return fail(403, "forbidden");
  }

  await releaseReservation(id);
  await notifyOwner(
    `↩️ ${describeGifter(record)} снимает бронь с ${describeWish(wishById(id))}`,
  );
  return json(200, { success: true, id });
}

function publicView(active, got) {
  return {
    success: true,
    reserved: [...active].map(([id, record]) => ({
      id,
      name: record.public ? record.name : null,
      expiresAt: record.expiresAt,
    })),
    got: [...got],
  };
}

export default async function handler(request) {
  try {
    if (request.method === "GET") {
      const { active, got } = await readReservations();
      return json(200, publicView(active, got));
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

    if (body.action === "reserve") {
      return await reserve(id, body, getClientIp(request));
    }
    if (body.action === "release") return await release(id, body);

    return fail(400, "bad_request");
  } catch (error) {
    console.error("wishlist failed:", error.message);
    return fail(503, "unavailable");
  }
}
