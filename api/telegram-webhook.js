import { wishlist } from "../src/config/wishlist.js";
import { buttons, escapeHtml, ownerChatId, telegram } from "./_lib/telegram.js";
import {
  markGot,
  readReservations,
  releaseReservation,
  unmarkGot,
  wishById,
} from "./_lib/wishlist-store.js";

export const config = { runtime: "edge" };

const ok = () => new Response("ok", { status: 200 });

const formatDate = (ms) =>
  new Date(ms).toLocaleDateString("ru-RU", { timeZone: "Europe/Tallinn" });

async function listWishlist() {
  const { active, got } = await readReservations();
  const lines = wishlist.map((item) => {
    if (got.has(item.id)) return `✅ ${escapeHtml(item.title)}: подарено`;
    const record = active.get(item.id);
    if (!record) return `▫️ ${escapeHtml(item.title)}: свободно`;
    const contact = record.contact ? ` (${escapeHtml(record.contact)})` : "";
    return `🎁 ${escapeHtml(item.title)}: <b>${escapeHtml(record.name)}</b>${contact}, до ${formatDate(record.expiresAt)}`;
  });
  return lines.join("\n");
}

const ACTIONS = {
  async release(id) {
    const released = await releaseReservation(id);
    return {
      toast: released ? "бронь снята" : "брони уже нет",
      status: "🚫 бронь снята",
      markup: undefined,
    };
  },
  async got(id) {
    await markGot(id);
    return {
      toast: "отмечено подаренным",
      status: "✅ подарено, на сайте показано как «уже есть»",
      markup: buttons([[["отменить «подарено»", `wl:ungot:${id}`]]]),
    };
  },
  async ungot(id) {
    await unmarkGot(id);
    return {
      toast: "снова в вишлисте",
      status: "↩️ «подарено» отменено, желание снова свободно",
      markup: undefined,
    };
  },
};

async function handleCallback(query) {
  const [scope, action, id] = String(query.data || "").split(":");
  const handler = scope === "wl" ? ACTIONS[action] : undefined;

  if (!handler || !wishById(id)) {
    await telegram("answerCallbackQuery", {
      callback_query_id: query.id,
      text: "неизвестное действие",
    });
    return;
  }

  const result = await handler(id);
  await telegram("answerCallbackQuery", {
    callback_query_id: query.id,
    text: result.toast,
  });

  const original = (query.message.text || "").split("\n\n")[0];
  await telegram("editMessageText", {
    chat_id: query.message.chat.id,
    message_id: query.message.message_id,
    text: `${original}\n\n${result.status}`,
    ...(result.markup ? { reply_markup: result.markup } : {}),
  });
}

export default async function handler(request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || !process.env.TELEGRAM_BOT_TOKEN || !ownerChatId()) {
    return new Response("not configured", { status: 503 });
  }
  if (request.headers.get("x-telegram-bot-api-secret-token") !== secret) {
    return new Response("forbidden", { status: 403 });
  }
  if (request.method !== "POST") return ok();

  let update;
  try {
    update = await request.json();
  } catch {
    return ok();
  }

  try {
    const query = update.callback_query;
    if (query) {
      if (String(query.message?.chat?.id) === ownerChatId()) {
        await handleCallback(query);
      }
      return ok();
    }

    const message = update.message;
    if (
      message &&
      String(message.chat?.id) === ownerChatId() &&
      /^\/wishlist(@\w+)?$/.test((message.text || "").trim())
    ) {
      await telegram("sendMessage", {
        chat_id: ownerChatId(),
        text: await listWishlist(),
        parse_mode: "HTML",
      });
    }
  } catch (error) {
    console.error("telegram webhook failed:", error.message);
  }
  return ok();
}
