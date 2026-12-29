import { kv } from "@vercel/kv";
import { parseSyncedLyrics } from "../src/lib/music.js";

export const config = { runtime: "edge" };

const LIRIQO_API = "https://api.liriqo-alfarrizi.my.id/v1/lyrics";
const LRCLIB_API = "https://lrclib.net/api/search";
const CLIENT_ID = "sqrilizz-portfolio";
const USER_AGENT =
  "sqrilizz.tech lyrics proxy/1.0 (+https://www.sqrilizz.tech)";
const CACHE_PREFIX = "lyrics:v3:";
const CACHE_TTL_SECONDS = 7 * 24 * 60 * 60;
const MISS_TTL_SECONDS = 60 * 60;
const FETCH_TIMEOUT_MS = 9000;

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

const normalize = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/[^a-z0-9\u0400-\u04ff]+/g, " ")
    .trim();

const msToSeconds = (value) => Math.round(Number(value)) / 1000;

const PROVIDER_LABELS = [
  ["apple_music", "Apple Music"],
  ["kugou", "KuGou"],
  ["qq_", "QQ Music"],
  ["kuwo", "Kuwo"],
  ["migu", "Migu"],
  ["netease", "NetEase"],
  ["qqmusic", "QQ Music"],
  ["musixmatch", "Musixmatch"],
  ["petitlyrics", "PetitLyrics"],
  ["ytm", "YouTube Music"],
  ["lrclib", "LRCLIB"],
];

export function sourceLabel(primary) {
  const provider = String(primary?.provider || "").toLowerCase();
  const upstream = String(primary?.upstreamProvider || "").trim();
  const match = PROVIDER_LABELS.find(([key]) => provider.includes(key));
  if (match) return match[1];
  return upstream || primary?.provider || "LiriQo";
}

function wordChunks(line, tokens) {
  const valid = (tokens || []).filter(
    (token) =>
      typeof token?.text === "string" &&
      token.text.trim() &&
      Number.isFinite(Number(token.start)) &&
      Number.isFinite(Number(token.end)),
  );
  if (!valid.length) return null;

  const rawHasWhitespace = valid.some((token) => /\s/.test(token.text));

  if (!rawHasWhitespace) {
    return valid
      .map((token) => ({
        text: token.text.trim(),
        start: msToSeconds(token.start),
        end: msToSeconds(token.end),
      }))
      .filter((token) => token.text);
  }

  const chunks = [];
  let current = null;

  for (const token of valid) {
    const parts = token.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        if (current) {
          chunks.push(current);
          current = null;
        }
        continue;
      }
      if (!current) {
        current = {
          text: "",
          start: msToSeconds(token.start),
          end: msToSeconds(token.end),
        };
      }
      current.text += part;
      current.end = msToSeconds(token.end);
    }
  }
  if (current) chunks.push(current);

  return chunks.filter((chunk) => chunk.text.trim());
}

export function normalizeLiriqo(payload) {
  const primary = payload?.primary;
  const timed =
    Array.isArray(primary?.timed) && primary.timed.length
      ? primary.timed
      : Array.isArray(primary?.words)
        ? primary.words.map((words) => ({
            text: words.map((word) => word.text || "").join(""),
            start: words[0]?.start,
            end: words[words.length - 1]?.end,
            words,
          }))
        : [];

  const lines = [];

  for (const raw of timed) {
    if (!raw || raw.isInstrumental) continue;

    const chunks = wordChunks(raw, raw.words);
    const text = String(
      raw.text || chunks?.map((chunk) => chunk.text).join(" ") || "",
    ).trim();
    if (!text) continue;

    const firstWord = chunks?.[0];
    const lastWord = chunks?.[chunks.length - 1];
    const start = Number.isFinite(Number(raw.start))
      ? Number(raw.start)
      : Number(firstWord?.start * 1000);
    const end = Number.isFinite(Number(raw.end))
      ? Number(raw.end)
      : Number(lastWord?.end * 1000);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
      continue;

    const line = {
      t: msToSeconds(start),
      end: msToSeconds(end),
      text,
    };
    if (chunks?.length) line.words = chunks;
    lines.push(line);
  }

  lines.sort((a, b) => a.t - b.t);
  if (!lines.length) return null;

  return {
    sync: lines.some((line) => line.words?.length) ? "word" : "line",
    source: sourceLabel(primary),
    provider: primary?.provider || null,
    lines,
  };
}

function pickLrclibResult(results, song, artist) {
  if (!Array.isArray(results) || !results.length) return null;
  const wantTrack = normalize(song);
  const wantArtist = normalize(artist);

  return (
    results
      .map((item) => {
        const trackMatch = wantTrack && normalize(item.trackName) === wantTrack;
        const artistMatch =
          wantArtist && normalize(item.artistName) === wantArtist;
        return {
          item,
          trackMatch,
          score: (trackMatch ? 2 : 0) + (artistMatch ? 1 : 0),
        };
      })
      .filter((entry) => entry.trackMatch)
      .sort((a, b) => b.score - a.score)[0]?.item || null
  );
}

async function fetchJson(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiriqo({ song, artist }) {
  const params = new URLSearchParams({ title: song });
  if (artist) params.set("artist", artist);
  const payload = await fetchJson(`${LIRIQO_API}?${params}`, {
    headers: {
      Accept: "application/json",
      "User-Agent": USER_AGENT,
      "X-Client-ID": CLIENT_ID,
    },
  });
  return payload ? normalizeLiriqo(payload) : null;
}

async function fetchLrclib({ song, artist }) {
  const params = new URLSearchParams({ track_name: song });
  if (artist) params.set("artist_name", artist);
  const results = await fetchJson(`${LRCLIB_API}?${params}`, {
    headers: {
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    },
  });
  const result = pickLrclibResult(results, song, artist);
  const synced = result?.syncedLyrics || "";
  if (!synced) return null;

  const lines = parseSyncedLyrics(synced);
  if (!lines.length) return null;

  return {
    sync: "line",
    source: "LRCLIB",
    provider: "lrclib",
    lines,
  };
}

async function readCache(key) {
  try {
    return (await kv.get(key)) || null;
  } catch {
    return null;
  }
}

async function writeCache(key, value, ttl) {
  try {
    await kv.set(key, value, { ex: ttl });
  } catch {}
}

function cacheKey({ song, artist }) {
  return `${CACHE_PREFIX}${normalize(artist)}:${normalize(song)}`;
}

export default async function handler(request) {
  if (request.method !== "GET") {
    return json({ success: false, error: "Method not allowed" }, 405);
  }

  const url = new URL(request.url);
  const song = String(url.searchParams.get("song") || "")
    .trim()
    .slice(0, 200);
  const artist = String(url.searchParams.get("artist") || "")
    .trim()
    .slice(0, 200);
  if (!song) return json({ success: false, error: "Missing song" }, 400);

  const key = cacheKey({ song, artist });
  const cached = await readCache(key);
  if (cached) return json(cached);

  const tracks = { song, artist };
  const payload = (await fetchLiriqo(tracks)) || (await fetchLrclib(tracks));

  if (!payload) {
    const empty = {
      success: true,
      sync: "none",
      source: null,
      provider: null,
      lines: [],
    };
    await writeCache(key, empty, MISS_TTL_SECONDS);
    return json(empty);
  }

  const result = { success: true, ...payload };
  await writeCache(key, result, CACHE_TTL_SECONDS);
  return json(result);
}
