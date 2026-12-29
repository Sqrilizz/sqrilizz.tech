import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { startFakeKv } from "./helpers/fake-kv.js";

let kv;
let realFetch;
let lyrics;
let calls;
let liriqoResponse;
let lrclibResponse;

const LIRIQO_SAMPLE = {
  primary: {
    provider: "apple_music_liriqo",
    upstreamProvider: "Apple Music",
    syncLevel: "word",
    timed: [
      {
        id: 0,
        text: "Look at the stars",
        start: 33522,
        end: 35789,
        words: [
          { text: "Look", start: 33522, end: 33838 },
          { text: "at", start: 33838, end: 34158 },
          { text: "the", start: 34158, end: 34457 },
          { text: "stars", start: 34457, end: 35789 },
        ],
      },
      {
        id: 1,
        text: "Детка ты любишь рваные джинсы",
        start: 16300,
        end: 20345,
        words: [
          { text: "Д", start: 16300, end: 16474 },
          { text: "е", start: 16474, end: 17014 },
          { text: "т", start: 17014, end: 17050 },
          { text: "к", start: 17050, end: 17086 },
          { text: "а ", start: 17086, end: 17121 },
          { text: "т", start: 17121, end: 17157 },
          { text: "ы ", start: 17157, end: 17193 },
          { text: "л", start: 17193, end: 17229 },
          { text: "ю", start: 17229, end: 17265 },
          { text: "б", start: 17265, end: 17301 },
          { text: "и", start: 17301, end: 17337 },
          { text: "ш", start: 17337, end: 17499 },
          { text: "ь ", start: 17499, end: 17535 },
          { text: "р", start: 17535, end: 17571 },
        ],
      },
    ],
  },
};

before(async () => {
  kv = await startFakeKv();
  Object.assign(process.env, {
    KV_REST_API_URL: kv.url,
    KV_REST_API_TOKEN: "test",
  });

  realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const target = String(url);
    calls.push({ url: target, headers: init?.headers || {} });
    if (target.startsWith("https://api.liriqo-alfarrizi.my.id/")) {
      if (typeof liriqoResponse === "function") return liriqoResponse();
      if (liriqoResponse instanceof Response) return liriqoResponse;
      return Response.json(liriqoResponse);
    }
    if (target.startsWith("https://lrclib.net/")) {
      if (typeof lrclibResponse === "function") return lrclibResponse();
      return Response.json(lrclibResponse);
    }
    return realFetch(url, init);
  };

  lyrics = (await import("../api/lyrics.js")).default;
});

after(async () => {
  globalThis.fetch = realFetch;
  await kv.close();
});

beforeEach(() => {
  kv.store.clear();
  calls = [];
  liriqoResponse = LIRIQO_SAMPLE;
  lrclibResponse = [];
});

async function get(query, method = "GET") {
  const response = await lyrics(
    new Request(`http://local/api/lyrics?${query}`, { method }),
  );
  return { status: response.status, data: await response.json() };
}

describe("lyrics API", () => {
  test("normalizes word-level LiriQo timings and caches them in KV", async () => {
    const result = await get("song=Yellow&artist=Coldplay&duration=266");
    assert.equal(result.status, 200);
    assert.equal(result.data.success, true);
    assert.equal(result.data.sync, "word");
    assert.equal(result.data.source, "Apple Music");
    assert.equal(result.data.lines.length, 2);

    const first = result.data.lines.find(
      (line) => line.text === "Look at the stars",
    );
    assert.equal(first.t, 33.522);
    assert.equal(first.end, 35.789);
    assert.deepEqual(
      first.words.map((word) => word.text),
      ["Look", "at", "the", "stars"],
    );

    const second = result.data.lines.find(
      (line) => line.text === "Детка ты любишь рваные джинсы",
    );
    assert.deepEqual(
      second.words.map((word) => word.text),
      ["Детка", "ты", "любишь", "р"],
    );
    assert.equal(second.words[0].start, 16.3);
    assert.equal(second.words[0].end, 17.121);

    const upstream = calls.find((call) => call.url.includes("liriqo"));
    assert.match(upstream.url, /title=Yellow/);
    assert.match(upstream.url, /artist=Coldplay/);
    assert.doesNotMatch(upstream.url, /duration=/);
    assert.equal(upstream.headers["X-Client-ID"], "sqrilizz-portfolio");
    assert.match(upstream.headers["User-Agent"], /sqrilizz\.tech/);

    const cached = await get("song=Yellow&artist=Coldplay&duration=266");
    assert.deepEqual(cached.data, result.data);
    assert.equal(calls.filter((call) => call.url.includes("liriqo")).length, 1);
  });

  test("falls back to LRCLIB line-synced lyrics", async () => {
    liriqoResponse = new Response("down", { status: 503 });
    lrclibResponse = [
      {
        trackName: "Yellow",
        artistName: "Coldplay",
        syncedLyrics: "[00:01.00] first line\n[00:03.50] second line\n",
      },
    ];

    const result = await get("song=Yellow&artist=Coldplay");
    assert.equal(result.status, 200);
    assert.equal(result.data.sync, "line");
    assert.equal(result.data.source, "LRCLIB");
    assert.deepEqual(
      result.data.lines.map((line) => [line.text, line.t, line.end]),
      [
        ["first line", 1, 3.5],
        ["second line", 3.5, null],
      ],
    );
    assert.equal(
      calls.filter((call) => call.url.includes("lrclib.net")).length,
      1,
    );
  });

  test("caches an empty result for a miss", async () => {
    liriqoResponse = { primary: null };
    lrclibResponse = [];
    const result = await get("song=Unknown&artist=Nobody");
    assert.equal(result.status, 200);
    assert.equal(result.data.success, true);
    assert.deepEqual(result.data.lines, []);

    const again = await get("song=Unknown&artist=Nobody");
    assert.deepEqual(again.data, result.data);
    assert.equal(calls.filter((call) => call.url.includes("liriqo")).length, 1);
  });

  test("validates song and method", async () => {
    const missing = await get("artist=Coldplay");
    assert.equal(missing.status, 400);
    assert.equal(missing.data.error, "Missing song");

    const post = await get("song=Yellow", "POST");
    assert.equal(post.status, 405);
    assert.equal(post.data.error, "Method not allowed");
  });
});
