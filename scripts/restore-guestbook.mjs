import { randomUUID } from "node:crypto";

const url = process.env.KV_REST_API_URL;
const token = process.env.KV_REST_API_TOKEN;

const NOTES_KEY = "guestbook:notes";
const ORDER_KEY = "guestbook:order";
const LIKES_KEY = "guestbook:likes";

const args = process.argv.slice(2);
const source = args.find((arg) => !arg.startsWith("--"));
const clear = args.includes("--clear");

const call = async (command) => {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
  });
  const payload = await response.json();
  if (payload.error) throw new Error(payload.error);
  return payload.result;
};

const readSource = async (location) => {
  if (/^https?:\/\//.test(location)) {
    const response = await fetch(location);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }
  const { readFile } = await import("node:fs/promises");
  return JSON.parse(await readFile(location, "utf8"));
};

const chunk = (list, size) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, index) =>
    list.slice(index * size, index * size + size),
  );

const main = async () => {
  if (!url || !token) {
    console.error(
      "KV_REST_API_URL / KV_REST_API_TOKEN are missing.\n" +
        "Run: npx vercel env pull .env.local\n" +
        "Then: node --env-file=.env.local scripts/restore-guestbook.mjs <file-or-url>",
    );
    process.exit(1);
  }

  if (!source) {
    console.error(
      "Usage: node --env-file=.env.local scripts/restore-guestbook.mjs <dump.json|https://blob…> [--clear]",
    );
    process.exit(1);
  }

  const dump = await readSource(source);
  const notes = Array.isArray(dump.notes) ? dump.notes : [];
  if (notes.length === 0) {
    console.error("Nothing to restore: the dump has no notes.");
    process.exit(1);
  }

  if (clear) {
    await call(["DEL", NOTES_KEY, ORDER_KEY, LIKES_KEY]);
    console.log("cleared the current board");
  }

  const likes = dump.likes && typeof dump.likes === "object" ? dump.likes : {};

  for (const note of notes) {
    if (!note?.id) continue;
    const field = String(note.id);
    // Dumps never contain the original edit secret, so restored notes get a
    // throwaway one: content is back, ownership is not.
    const restored = { ...note, secret: randomUUID() };
    await call(["HSET", NOTES_KEY, field, JSON.stringify(restored)]);
    await call(["ZADD", ORDER_KEY, String(note.id), field]);
    await call([
      "HSET",
      LIKES_KEY,
      field,
      String(Number(likes[field] || note.likes || 0)),
    ]);
  }

  for (const batch of chunk(Object.keys(likes), 50)) {
    if (batch.length) {
      await call([
        "HSET",
        LIKES_KEY,
        ...batch.flatMap((id) => [id, String(Number(likes[id]) || 0)]),
      ]);
    }
  }

  console.log(`restored ${notes.length} note(s) from ${source}`);
  console.log(`board size: ${await call(["ZCARD", ORDER_KEY])}`);
};

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
