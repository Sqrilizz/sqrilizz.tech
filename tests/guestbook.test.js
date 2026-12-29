import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { startFakeKv } from "./helpers/fake-kv.js";

let kv;
let guestbook;
let realFetch;
let ipCounter = 0;

before(async () => {
  kv = await startFakeKv();
  Object.assign(process.env, {
    KV_REST_API_URL: kv.url,
    KV_REST_API_TOKEN: "test",
    IP_HASH_SALT: "test-salt",
  });
  delete process.env.TURNSTILE_SECRET_KEY;

  realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/raid.jpg")) {
      return new Response(null, { status: 404 });
    }
    return realFetch(url, init);
  };

  guestbook = (await import("../api/guestbook.js")).default;
});

after(async () => {
  globalThis.fetch = realFetch;
  await kv.close();
});

beforeEach(() => {
  kv.store.clear();
});

const freshIp = () => {
  ipCounter += 1;
  return `10.${Math.floor(ipCounter / 250)}.${ipCounter % 250}.1`;
};

async function api(method, body, ip = freshIp()) {
  const isPost = method === "POST";
  const response = await guestbook(
    new Request("http://local/api/guestbook", {
      method,
      headers: {
        "x-real-ip": ip,
        ...(isPost ? { "content-type": "application/json" } : {}),
      },
      body: isPost
        ? typeof body === "string"
          ? body
          : JSON.stringify(body)
        : undefined,
    }),
  );
  return {
    status: response.status,
    type: response.headers.get("content-type") || "",
    json: async () => response.json(),
    text: async () => response.text(),
  };
}

async function createNote(overrides = {}, ip = freshIp()) {
  const response = await api(
    "POST",
    {
      name: "Даня",
      text: "привет из теста",
      color: "mint",
      x: 20,
      y: 30,
      rotation: 2,
      ...overrides,
    },
    ip,
  );
  const data = response.type.includes("application/json")
    ? await response.json()
    : await response.text();
  return { response, data };
}

describe("guestbook notes", () => {
  test("migrates legacy messages into the new store", async () => {
    const legacy = JSON.stringify({
      id: 123,
      name: "Старый гость",
      text: "привет из легаси",
      likes: 4,
    });
    kv.store.set("guestbook:messages", [legacy]);

    const response = await api("GET");
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.messages.length, 1);
    assert.equal(data.messages[0].id, 123);
    assert.equal(data.messages[0].likes, 4);
    assert.equal(data.messages[0].secret, undefined);
  });

  test("creates a note and returns it without the secret", async () => {
    const { response, data } = await createNote();
    assert.equal(response.status, 201);
    assert.equal(data.success, true);
    assert.ok(data.secret);
    assert.equal(data.message.secret, undefined);
    assert.equal(data.message.text, "привет из теста");
    assert.equal(data.message.color, "mint");

    const listed = await (await api("GET")).json();
    assert.equal(listed.messages.length, 1);
    assert.equal(listed.messages[0].id, data.message.id);
    assert.equal(listed.messages[0].likes, 0);
    assert.equal(listed.messages[0].secret, undefined);
  });

  test("rejects malformed bodies and spam", async () => {
    const invalid = await api("POST", "{");
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).error, "Invalid request body");

    const noBody = await api("POST", null);
    assert.equal(noBody.status, 400);

    const shortName = await api("POST", { name: "x", text: "норм текст" });
    assert.equal(shortName.status, 400);
    assert.equal((await shortName.json()).error, "Content not allowed");

    const url = await api("POST", {
      name: "Даня",
      text: "заходите на https://example.com",
    });
    assert.equal(url.status, 400);

    const token = await api("POST", {
      name: "Даня",
      text: "AbCdEf123456",
    });
    assert.equal(token.status, 400);
    assert.match(token.type, /^image\/svg\+xml/);
  });

  test("only the author can edit, move or delete a note", async () => {
    const { data } = await createNote();
    const id = data.message.id;

    const wrongEdit = await api("POST", {
      action: "edit",
      id,
      secret: "wrong",
      text: "новый текст заметки",
      color: "sky",
    });
    assert.equal(wrongEdit.status, 403);
    assert.equal((await wrongEdit.json()).error, "Unauthorized");

    const edit = await api("POST", {
      action: "edit",
      id,
      secret: data.secret,
      text: "новый текст заметки",
      color: "sky",
    });
    assert.equal(edit.status, 200);
    const edited = await edit.json();
    assert.equal(edited.message.text, "новый текст заметки");
    assert.equal(edited.message.color, "sky");
    assert.ok(edited.message.editedAt);

    const wrongMove = await api("POST", {
      action: "move",
      id,
      secret: "wrong",
      x: 50,
      y: 50,
    });
    assert.equal(wrongMove.status, 403);

    const move = await api("POST", {
      action: "move",
      id,
      secret: data.secret,
      x: 500,
      y: -10,
    });
    assert.equal(move.status, 200);
    assert.deepEqual(await move.json(), { success: true, id, x: 92, y: 2 });

    const wrongDelete = await api("POST", {
      action: "delete",
      id,
      secret: "wrong",
    });
    assert.equal(wrongDelete.status, 403);

    const del = await api("POST", {
      action: "delete",
      id,
      secret: data.secret,
    });
    assert.equal(del.status, 200);
    assert.deepEqual(await del.json(), { success: true, id });

    const listed = await (await api("GET")).json();
    assert.deepEqual(listed.messages, []);
  });

  test("likes are deduplicated per visitor and cannot go negative", async () => {
    const { data } = await createNote();
    const id = data.message.id;
    const first = freshIp();
    const second = freshIp();

    const like = await api("POST", { action: "like", id }, first);
    assert.deepEqual(await like.json(), { success: true, likes: 1 });

    const again = await api("POST", { action: "like", id }, first);
    assert.deepEqual(await again.json(), { success: true, likes: 1 });

    const other = await api("POST", { action: "like", id }, second);
    assert.deepEqual(await other.json(), { success: true, likes: 2 });

    const unlike = await api("POST", { action: "unlike", id }, first);
    assert.deepEqual(await unlike.json(), { success: true, likes: 1 });

    const extra = await api("POST", { action: "unlike", id }, first);
    assert.deepEqual(await extra.json(), { success: true, likes: 1 });

    const unknown = await api("POST", { action: "like", id: 999999 }, second);
    assert.equal(unknown.status, 404);
    assert.equal((await unknown.json()).error, "Note not found");

    const invalid = await api("POST", { action: "like", id: "no" });
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).error, "Invalid note ID");
  });

  test("enforces per-visitor cooldown and subnet posting limit", async () => {
    const first = await createNote(
      { text: "первый текст заметки" },
      "10.9.9.1",
    );
    assert.equal(first.response.status, 201);

    const cooldown = await createNote(
      { text: "второй текст заметки" },
      "10.9.9.1",
    );
    assert.equal(cooldown.response.status, 429);
    assert.equal(cooldown.data.error, "Please wait before posting again");

    const second = await createNote(
      { text: "третий текст заметки" },
      "10.9.9.2",
    );
    assert.equal(second.response.status, 201);
    const third = await createNote(
      { text: "четвёртый текст заметки" },
      "10.9.9.3",
    );
    assert.equal(third.response.status, 201);
    const fourth = await createNote(
      { text: "пятый текст заметки" },
      "10.9.9.4",
    );
    assert.equal(fourth.response.status, 429);
    assert.match(fourth.response.type, /^image\/svg\+xml/);
  });

  test("rejects duplicate text and unsupported methods", async () => {
    const text = "уникальный текст для проверки";
    const first = await createNote({ text });
    assert.equal(first.response.status, 201);

    const second = await createNote({ text }, freshIp());
    assert.equal(second.response.status, 429);
    assert.match(second.response.type, /^image\/svg\+xml/);

    const put = await api("PUT", {});
    assert.equal(put.status, 405);
    assert.equal((await put.json()).error, "Method not allowed");
  });
});
