const API = "https://api.telegram.org";

export const ownerChatId = () => process.env.TELEGRAM_CHAT_ID || "";

export const telegramConfigured = () =>
  Boolean(process.env.TELEGRAM_BOT_TOKEN && ownerChatId());

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export async function telegram(method, payload) {
  const response = await fetch(
    `${API}/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    },
  );
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.ok !== true) {
    throw new Error(
      `telegram ${method} failed: ${data?.description || response.status}`,
    );
  }
  return data.result;
}

export const buttons = (rows) => ({
  inline_keyboard: rows.map((row) =>
    row.map(([text, callback_data]) => ({ text, callback_data })),
  ),
});
