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

const CACHE_PREFIX = "sqrilizz:lyrics:";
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
    if (!entry?.synced || Date.now() - entry.t > CACHE_TTL_MS) return null;
    return entry.synced;
  } catch {
    return null;
  }
}

function writeCache(key, synced) {
  try {
    localStorage.setItem(
      CACHE_PREFIX + key,
      JSON.stringify({ t: Date.now(), synced }),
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

function pickResult(results, song, artist) {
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

async function fetchLyrics({ song, artist }, signal) {
  const params = new URLSearchParams({ track_name: song });
  if (artist) params.set("artist_name", artist);

  const response = await fetch(`https://lrclib.net/api/search?${params}`, {
    signal,
  });
  if (!response.ok) return null;

  return pickResult(await response.json(), song, artist);
}

const MISS_CACHE_PREFIX = "sqrilizz:lyrics-miss:";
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

export async function loadSyncedLyrics(track, signal) {
  const song = track?.song;
  const artist = track?.artist;
  if (!song) return [];

  const key = `${normalize(artist)}:${normalize(song)}`;
  const cached = readCache(key);
  if (cached) return parseSyncedLyrics(cached);
  if (hasMissCache(key)) return [];

  const result = await fetchLyrics({ song, artist }, signal);
  const synced = result?.syncedLyrics || "";
  if (!synced) {
    writeMissCache(key);
    return [];
  }
  writeCache(key, synced);
  return parseSyncedLyrics(synced);
}

export const LYRIC_LEAD_SECONDS = 0.15;

export function lyricStateAt(lines, start, now = Date.now(), trackEnd = null) {
  if (!lines.length || !start) {
    return { index: -1, line: null, progress: 0 };
  }

  const elapsed = (now - start) / 1000 + LYRIC_LEAD_SECONDS;
  let index = -1;
  for (let cursor = 0; cursor < lines.length; cursor += 1) {
    if (lines[cursor].t > elapsed) break;
    index = cursor;
  }
  if (index < 0) return { index: -1, line: null, progress: 0 };

  const line = lines[index];
  const nextTime =
    line.end ??
    lines[index + 1]?.t ??
    (trackEnd ? (trackEnd - start) / 1000 : line.t + 4);
  const span = nextTime > line.t ? nextTime - line.t : 1;
  const progress = Math.max(0, Math.min(1, (elapsed - line.t) / span));

  return { index, line, progress };
}
