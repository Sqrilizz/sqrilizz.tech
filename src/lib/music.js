const MUSIC_APPS = /music|soundcloud|deezer|tidal|spotify/i;

const cleanTitle = (value = "") =>
  value
    .replace(
      /\s*[([][^)\]]*\b(official|video|audio|lyrics?|visuali[sz]er|m\/v|mv|remaster(ed)?|prod\.)\b[^)\]]*[)\]]/gi,
      "",
    )
    .replace(/\s{2,}/g, " ")
    .trim();

const cleanArtist = (value = "") =>
  value.replace(/\s*[–-]\s*(topic|тема|theme|music)\.?$/i, "").trim();

export function pickTrack(presence) {
  if (presence?.listening_to_spotify && presence.spotify) {
    return {
      song: presence.spotify.song,
      artist: presence.spotify.artist,
      start: presence.spotify.timestamps?.start,
      end: presence.spotify.timestamps?.end,
      source: "Spotify",
      music: true,
    };
  }

  const activities = presence?.activities || [];
  const musicActivity = activities.find((activity) =>
    MUSIC_APPS.test(activity.name || ""),
  );
  const activity =
    musicActivity || activities.find((item) => item.name === "YouTube");
  if (!activity) return null;

  const song = cleanTitle(activity.details || "");
  if (!song) return null;

  return {
    song,
    artist: cleanArtist(activity.state || ""),
    start: activity.timestamps?.start,
    end: activity.timestamps?.end,
    source: activity.name,
    music: Boolean(musicActivity),
  };
}

const CACHE_PREFIX = "sqrilizz:lyrics:v2:";
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;

const normalize = (value) =>
  (value || "")
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/[^a-z0-9\u0400-\u04ff]+/g, " ")
    .trim();

function readCache(key) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry?.data || Date.now() - entry.t > CACHE_TTL_MS) return null;
    return entry.data;
  } catch {
    return null;
  }
}

function writeCache(key, data) {
  try {
    localStorage.setItem(
      CACHE_PREFIX + key,
      JSON.stringify({ t: Date.now(), data }),
    );
  } catch {}
}

export function parseSyncedLyrics(raw) {
  const entries = [];

  raw.split("\n").forEach((row) => {
    const stamps = [
      ...row.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g),
    ];
    if (!stamps.length) return;

    const text = row
      .replace(/\[[^\]]*\]/g, "")
      .replace(/<[^>]*>/g, "")
      .trim();

    stamps.forEach((stamp) => {
      const fraction = stamp[3] ? Number(`0.${stamp[3]}`) : 0;
      const seconds = Number(stamp[1]) * 60 + Number(stamp[2]) + fraction;
      entries.push({
        t: Math.round(seconds * 1000) / 1000,
        text,
      });
    });
  });

  entries.sort((a, b) => a.t - b.t);
  const lines = [];

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (!entry.text) continue;

    const next = entries
      .slice(index + 1)
      .find((candidate) => candidate.t > entry.t);
    lines.push({
      t: entry.t,
      end: next ? next.t : null,
      text: entry.text,
    });
  }

  return lines;
}

const MISS_CACHE_PREFIX = "sqrilizz:lyrics-miss:v2:";
const MISS_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

function hasMissCache(key) {
  try {
    const raw = localStorage.getItem(MISS_CACHE_PREFIX + key);
    if (!raw) return false;
    return Date.now() - Number(raw) < MISS_CACHE_TTL_MS;
  } catch {
    return false;
  }
}

function writeMissCache(key) {
  try {
    localStorage.setItem(MISS_CACHE_PREFIX + key, String(Date.now()));
  } catch {}
}

export async function loadLyrics(track, signal) {
  const song = track?.song;
  const artist = track?.artist;
  if (!song) return { lines: [], source: null };

  const key = `${normalize(artist)}:${normalize(song)}`;
  const cached = readCache(key);
  if (cached) return cached;
  if (hasMissCache(key)) return { lines: [], source: null };

  const params = new URLSearchParams({ song });
  if (artist) params.set("artist", artist);

  const response = await fetch(`/api/lyrics?${params}`, { signal });
  if (!response.ok) return { lines: [], source: null };

  const payload = await response.json();
  const lines = Array.isArray(payload?.lines) ? payload.lines : [];
  const result = { lines, source: payload?.source || null };
  if (!lines.length) {
    writeMissCache(key);
    return result;
  }
  writeCache(key, result);
  return result;
}

export const LYRIC_LEAD_SECONDS = 0.15;

export function lyricStateAt(lines, start, now = Date.now(), trackEnd = null) {
  if (!lines.length || !start) {
    return {
      index: -1,
      line: null,
      progress: 0,
      wordIndex: -1,
      wordProgress: 0,
    };
  }

  const elapsed = (now - start) / 1000 + LYRIC_LEAD_SECONDS;
  let index = -1;
  for (let cursor = 0; cursor < lines.length; cursor += 1) {
    if (lines[cursor].t > elapsed) break;
    index = cursor;
  }
  if (index < 0) {
    return {
      index: -1,
      line: null,
      progress: 0,
      wordIndex: -1,
      wordProgress: 0,
    };
  }

  const line = lines[index];
  const nextTime =
    line.end ??
    lines[index + 1]?.t ??
    (trackEnd ? (trackEnd - start) / 1000 : line.t + 4);
  const span = nextTime > line.t ? nextTime - line.t : 1;
  const progress = Math.max(0, Math.min(1, (elapsed - line.t) / span));

  let wordIndex = -1;
  let wordProgress = 0;
  const words = line.words;
  if (Array.isArray(words) && words.length > 0) {
    wordIndex = 0;
    for (let cursor = 0; cursor < words.length; cursor += 1) {
      if (Number(words[cursor].start) <= elapsed) wordIndex = cursor;
      else break;
    }
    const word = words[wordIndex];
    const wordStart = Number(word?.start);
    const wordEnd = Number(word?.end);
    if (
      Number.isFinite(wordStart) &&
      Number.isFinite(wordEnd) &&
      wordEnd > wordStart
    ) {
      wordProgress = Math.max(
        0,
        Math.min(1, (elapsed - wordStart) / (wordEnd - wordStart)),
      );
    } else {
      wordProgress = elapsed >= (wordEnd ?? wordStart) ? 1 : 0;
    }
  }

  return { index, line, progress, wordIndex, wordProgress };
}
