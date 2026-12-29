const url = process.env.KV_REST_API_URL;
const token = process.env.KV_REST_API_TOKEN;

const NOTES_KEY = "guestbook:notes";
const ORDER_KEY = "guestbook:order";
const LIKES_KEY = "guestbook:likes";
const LEGACY_KEY = "guestbook:messages";
const MIGRATED_KEY = "guestbook:migrated:v2";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const wipe = args.includes("--all");
const matchArg = args.find((arg) => arg.startsWith("--match="));
const parsePattern = (raw) => {
  if (!raw) return null;
  const literal = raw.match(/^\/(.*)\/([a-z]*)$/i);
  return literal ? new RegExp(literal[1], literal[2]) : new RegExp(raw, "i");
};

const match = matchArg ? parsePattern(matchArg.slice("--match=".length)) : null;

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

const scan = async (pattern) => {
  const keys = [];
  let cursor = "0";
  do {
    const [next, batch] = await call([
      "SCAN",
      cursor,
      "MATCH",
      pattern,
      "COUNT",
      200,
    ]);
    cursor = next;
    keys.push(...batch);
  } while (cursor !== "0");
  return keys;
};

const chunk = (list, size) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, i * size + size),
  );

const main = async () => {
  if (!url || !token) {
    console.error(
      "KV_REST_API_URL / KV_REST_API_TOKEN are missing.\n" +
        "Run: npx vercel env pull .env.local\n" +
        "Then: node --env-file=.env.local scripts/clean-guestbook.mjs",
    );
    process.exit(1);
  }

  const ids = await call(["ZRANGE", ORDER_KEY, "0", "-1"]);
  const raws = ids.length ? await call(["HMGET", NOTES_KEY, ...ids]) : [];
  const notes = ids
    .map((id, index) => {
      try {
        return { id: String(id), note: JSON.parse(raws[index]) };
      } catch {
        return null;
      }
    })
    .filter(Boolean);

  console.log(`notes on the board: ${notes.length}`);

  const matched = notes.filter(({ note }) => {
    if (wipe) return true;
    if (!match) return false;
    return match.test(note.name || "") || match.test(note.text || "");
  });

  if (!match && !wipe) {
    for (const { id, note } of notes) {
      console.log(
        `${id}  ${note.name}  "${String(note.text).slice(0, 40)}"  ${note.date}`,
      );
    }
    console.log(
      "\nDry run. Use --match=/pattern/i for spam, or --all to wipe, then --apply.",
    );
    return;
  }

  console.log(
    `${apply ? "deleting" : "would delete"} ${matched.length} note(s)`,
  );

  if (!apply) return;

  for (const { id } of matched) {
    await call(["HDEL", NOTES_KEY, id]);
    await call(["ZREM", ORDER_KEY, id]);
  }

  if (wipe) {
    await call(["DEL", NOTES_KEY, ORDER_KEY, LIKES_KEY, LEGACY_KEY]);
    await call(["SET", MIGRATED_KEY, String(Date.now())]);

    const liked = await scan("guestbook:liked:*");
    const oldLikes = await scan("guestbook:likes:*");
    const extra = [...liked, ...oldLikes];

    for (const batch of chunk(extra, 50)) {
      await call(["DEL", ...batch]);
    }

    console.log(`wiped board, removed ${extra.length} like keys`);
  }

  console.log("done");
};

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
