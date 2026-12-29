import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { startFakeKv } from "./helpers/fake-kv.js";

let kv;
let wishlist;
let webhook;
let telegramCalls;
let ipCounter = 0;

const OWNER_CHAT = "42";
const HOOK_SECRET = "hook-secret";

before(async () => {
  kv = await startFakeKv();
  Object.assign(process.env, {
    KV_REST_API_URL: kv.url,
    KV_REST_API_TOKEN: "test",
    TELEGRAM_BOT_TOKEN: "test-token",
    TELEGRAM_CHAT_ID: OWNER_CHAT,
    TELEGRAM_WEBHOOK_SECRET: HOOK_SECRET,
  });
  delete process.env.TURNSTILE_SECRET_KEY;
  delete process.env.WISHLIST_LOCKED;

  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith("https://api.telegram.org/")) {
      telegramCalls.push({
        method: String(url).split("/").pop(),
        body: JSON.parse(init.body),
      });
      return Response.json({ ok: true, result: {} });
    }
    return realFetch(url, init);
  };

  wishlist = (await import("../api/wishlist.js")).default;
  webhook = (await import("../api/telegram-webhook.js")).default;
});

after(() => kv.close());

beforeEach(() => {
  kv.store.clear();
  telegramCalls = [];
  delete process.env.WISHLIST_LOCKED;
});

const freshIp = () => {
  ipCounter += 1;
  return `10.${Math.floor(ipCounter / 250)}.${ipCounter % 250}.1`;
};

async function api(body, ip = freshIp()) {
  const response = await wishlist(
    new Request("http://local/api/wishlist", {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", "x-real-ip": ip },
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
  return { status: response.status, ...(await response.json()) };
}

async function hook(update, secret = HOOK_SECRET) {
  const response = await webhook(
    new Request("http://local/api/telegram-webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-telegram-bot-api-secret-token": secret,
      },
      body: JSON.stringify(update),
    }),
  );
  return response.status;
}

const press = (data, chat = OWNER_CHAT) =>
  hook({
    callback_query: {
      id: "cb",
      data,
      message: { chat: { id: Number(chat) }, message_id: 1, text: "msg" },
    },
  });

const sentMessages = () =>
  telegramCalls.filter((call) => call.method === "sendMessage");

describe("reservations", () => {
  test("reserve, notify the owner, release with the secret", async () => {
    const reserved = await api({
      action: "reserve",
      id: "vxe-r1-pro",
      name: "Даня",
      contact: "@danya_tg",
    });
    assert.equal(reserved.success, true);
    assert.ok(reserved.secret);
    const days = (reserved.expiresAt - Date.now()) / 86_400_000;
    assert.ok(days > 13.9 && days <= 14);

    const [message] = sentMessages();
    assert.match(message.body.text, /Даня.*@danya_tg.*VXE Dragonfly R1 Pro/s);
    assert.deepEqual(
      message.body.reply_markup.inline_keyboard[0].map((b) => b.callback_data),
      ["wl:release:vxe-r1-pro", "wl:got:vxe-r1-pro"],
    );

    const state = await api();
    assert.deepEqual(
      state.reserved.map((r) => [r.id, r.name]),
      [["vxe-r1-pro", null]],
    );

    assert.equal(
      (await api({ action: "release", id: "vxe-r1-pro", secret: "nope" }))
        .error,
      "forbidden",
    );
    assert.equal(
      (
        await api({
          action: "release",
          id: "vxe-r1-pro",
          secret: reserved.secret,
        })
      ).success,
      true,
    );
    assert.deepEqual((await api()).reserved, []);
  });

  test("public names are shown, private ones are not", async () => {
    await api({
      action: "reserve",
      id: "vxe-r1-pro",
      name: "Петя",
      public: true,
    });
    await api({ action: "reserve", id: "usb-c-hub", name: "Вася" });
    const names = Object.fromEntries(
      (await api()).reserved.map((r) => [r.id, r.name]),
    );
    assert.deepEqual(names, { "vxe-r1-pro": "Петя", "usb-c-hub": null });
  });

  test("rejects bad names and contacts", async () => {
    for (const name of [
      "",
      "a",
      "user123",
      "go to site.com",
      "<b>x</b>",
      "x".repeat(31),
    ]) {
      assert.equal(
        (await api({ action: "reserve", id: "usb-c-hub", name })).error,
        "name",
        name,
      );
    }
    for (const contact of ["t.me/x y", "@a", "has space"]) {
      assert.equal(
        (
          await api({
            action: "reserve",
            id: "usb-c-hub",
            name: "Даня",
            contact,
          })
        ).error,
        "contact",
        contact,
      );
    }
  });

  test("an item can be reserved only once", async () => {
    await api({ action: "reserve", id: "usb-c-hub", name: "Даня" });
    assert.equal(
      (await api({ action: "reserve", id: "usb-c-hub", name: "Петя" })).error,
      "taken",
    );
  });

  test("cooldown and per-subnet limit", async () => {
    const ip = "192.168.5.10";
    assert.equal(
      (await api({ action: "reserve", id: "usb-c-hub", name: "Даня" }, ip))
        .success,
      true,
    );
    assert.equal(
      (await api({ action: "reserve", id: "vxe-r1-pro", name: "Даня" }, ip))
        .error,
      "cooldown",
    );

    assert.equal(
      (
        await api(
          { action: "reserve", id: "vxe-r1-pro", name: "Даня" },
          "192.168.5.11",
        )
      ).success,
      true,
    );
    assert.equal(
      (
        await api(
          { action: "reserve", id: "moondrop-chu-ii", name: "Даня" },
          "192.168.5.12",
        )
      ).error,
      "limit",
    );
  });

  test("expired reservations free the item", async () => {
    await api({ action: "reserve", id: "usb-c-hub", name: "Даня" });
    const record = JSON.parse(
      kv.store.get("wishlist:reservations").get("usb-c-hub"),
    );
    record.expiresAt = Date.now() - 1;
    kv.store
      .get("wishlist:reservations")
      .set("usb-c-hub", JSON.stringify(record));
    assert.deepEqual((await api()).reserved, []);
    assert.equal(
      (await api({ action: "reserve", id: "usb-c-hub", name: "Петя" })).success,
      true,
    );
  });

  test("unknown ids, unknown actions and prototype keys are rejected", async () => {
    assert.equal(
      (await api({ action: "reserve", id: "nope", name: "Даня" })).error,
      "not_found",
    );
    for (const action of ["toString", "constructor", "__proto__", "hack"]) {
      assert.equal(
        (await api({ action, id: "usb-c-hub" })).error,
        "bad_request",
        action,
      );
    }
  });

  test("WISHLIST_LOCKED stops new reservations", async () => {
    process.env.WISHLIST_LOCKED = "1";
    assert.equal(
      (await api({ action: "reserve", id: "usb-c-hub", name: "Даня" })).error,
      "locked",
    );
  });
});

describe("pooled gifts", () => {
  test("pledges add up and lock out a whole reservation", async () => {
    const first = await api({
      action: "pledge",
      id: "nuphy-node75",
      amount: 60,
      name: "Даня",
      public: true,
    });
    assert.equal(first.success, true);
    assert.match(first.pledgeId, /^[a-f0-9-]{8}$/);
    assert.match(sentMessages().at(-1).body.text, /60 €.*собрано 60 из 119/s);

    assert.equal(
      (await api({ action: "reserve", id: "nuphy-node75", name: "Петя" }))
        .error,
      "pooling",
    );
    assert.equal(
      (
        await api({
          action: "pledge",
          id: "nuphy-node75",
          amount: 60,
          name: "Петя",
        })
      ).error,
      "amount",
    );

    await api({
      action: "pledge",
      id: "nuphy-node75",
      amount: 59,
      name: "Петя",
    });
    const [pool] = (await api()).pools;
    assert.deepEqual(pool, {
      id: "nuphy-node75",
      pledged: 119,
      count: 2,
      names: ["Даня"],
    });
    assert.equal(
      (
        await api({
          action: "pledge",
          id: "nuphy-node75",
          amount: 5,
          name: "Вася",
        })
      ).error,
      "funded",
    );
  });

  test("amount rules and pool-only items", async () => {
    for (const amount of [0, 4, 2.5, "10", -5]) {
      assert.equal(
        (
          await api({
            action: "pledge",
            id: "fifine-am8t",
            amount,
            name: "Даня",
          })
        ).error,
        "amount",
        String(amount),
      );
    }
    assert.equal(
      (
        await api({
          action: "pledge",
          id: "vxe-r1-pro",
          amount: 10,
          name: "Даня",
        })
      ).error,
      "bad_request",
    );
  });

  test("the last few euros below the minimum can still close a pool", async () => {
    await api({
      action: "pledge",
      id: "aula-win60-he",
      amount: 47,
      name: "Даня",
    });
    assert.equal(
      (
        await api({
          action: "pledge",
          id: "aula-win60-he",
          amount: 2,
          name: "Петя",
        })
      ).error,
      "amount",
    );
    assert.equal(
      (
        await api({
          action: "pledge",
          id: "aula-win60-he",
          amount: 3,
          name: "Петя",
        })
      ).success,
      true,
    );
  });

  test("one pledge per visitor per item; unpledge needs the secret", async () => {
    const ip = "172.20.1.1";
    const pledge = await api(
      { action: "pledge", id: "aula-win60-he", amount: 20, name: "Даня" },
      ip,
    );
    for (const key of [...kv.store.keys()])
      if (key.startsWith("wishlist:cooldown:")) kv.store.delete(key);
    assert.equal(
      (
        await api(
          { action: "pledge", id: "aula-win60-he", amount: 10, name: "Даня" },
          ip,
        )
      ).error,
      "already_pledged",
    );

    assert.equal(
      (
        await api({
          action: "unpledge",
          id: "aula-win60-he",
          pledgeId: pledge.pledgeId,
          secret: "x",
        })
      ).error,
      "forbidden",
    );
    assert.equal(
      (
        await api({
          action: "unpledge",
          id: "aula-win60-he",
          pledgeId: pledge.pledgeId,
          secret: pledge.secret,
        })
      ).success,
      true,
    );
    assert.deepEqual((await api()).pools, []);
  });
});

describe("telegram webhook", () => {
  test("rejects a wrong secret and ignores other chats", async () => {
    assert.equal(await hook({}, "wrong"), 403);
    await api({ action: "reserve", id: "usb-c-hub", name: "Даня" });
    assert.equal(await press("wl:got:usb-c-hub", "999"), 200);
    assert.deepEqual((await api()).got, []);
  });

  test("got / ungot / release / unpledge buttons", async () => {
    await api({ action: "reserve", id: "usb-c-hub", name: "Даня" });
    const pledge = await api({
      action: "pledge",
      id: "fifine-am8t",
      amount: 30,
      name: "Петя",
    });

    await press("wl:release:usb-c-hub");
    assert.deepEqual((await api()).reserved, []);

    await press(`wl:unpledge:fifine-am8t:${pledge.pledgeId}`);
    assert.deepEqual((await api()).pools, []);

    await api({
      action: "pledge",
      id: "fifine-am8t",
      amount: 30,
      name: "Петя",
    });
    await press("wl:got:fifine-am8t");
    const state = await api();
    assert.deepEqual(state.got, ["fifine-am8t"]);
    assert.deepEqual(state.pools, []);

    await press("wl:ungot:fifine-am8t");
    assert.deepEqual((await api()).got, []);
  });

  test("prototype keys in callback data are ignored", async () => {
    await press("wl:constructor:usb-c-hub");
    await press("wl:toString:usb-c-hub");
    const answers = telegramCalls.filter(
      (call) => call.method === "answerCallbackQuery",
    );
    assert.ok(
      answers.every((call) => call.body.text === "неизвестное действие"),
    );
  });

  test("/wishlist lists reservations and pools", async () => {
    await api({
      action: "reserve",
      id: "usb-c-hub",
      name: "Даня",
      contact: "@danya_tg",
    });
    await api({
      action: "pledge",
      id: "nuphy-node75",
      amount: 40,
      name: "Петя",
    });
    await hook({ message: { chat: { id: 42 }, text: "/wishlist" } });
    const text = sentMessages().at(-1).body.text;
    assert.match(text, /USB-C hub: <b>Даня<\/b> \(@danya_tg\)/);
    assert.match(
      text,
      /NuPhy Node75 Low-profile: 40 из 119 € \(<b>Петя<\/b> 40 €\)/,
    );
    assert.match(text, /VXE Dragonfly R1 Pro: свободно/);
  });
});

describe("notification throttling", () => {
  test("after 5 messages per hour one warning is sent, then silence", async () => {
    const ids = ["usb-c-hub", "vxe-r1-pro", "moondrop-chu-ii"];
    for (let round = 0; round < 3; round += 1) {
      for (const id of ids) {
        const reserved = await api({ action: "reserve", id, name: "Даня" });
        await api({ action: "release", id, secret: reserved.secret });
      }
    }
    const messages = sentMessages();
    assert.equal(messages.length, 6);
    assert.match(messages[5].body.text, /уведомления приглушены/);
  });
});
