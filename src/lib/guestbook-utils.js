export const NOTE_THEMES = {
  yellow: {
    bg: "bg-[#fef9c3]",
    border: "border-[#fde047]/60",
    text: "text-[#422006]",
    meta: "text-[#713f12]",
    tape: "bg-white/45",
  },
  mint: {
    bg: "bg-[#dcfce7]",
    border: "border-[#86efac]/60",
    text: "text-[#052e16]",
    meta: "text-[#14532d]",
    tape: "bg-white/45",
  },
  sky: {
    bg: "bg-[#e0f2fe]",
    border: "border-[#7dd3fc]/60",
    text: "text-[#082f49]",
    meta: "text-[#0c4a6e]",
    tape: "bg-white/45",
  },
  rose: {
    bg: "bg-[#ffe4e6]",
    border: "border-[#fecdd3]/60",
    text: "text-[#4c0519]",
    meta: "text-[#881337]",
    tape: "bg-white/45",
  },
  lavender: {
    bg: "bg-[#f3e8ff]",
    border: "border-[#d8b4fe]/60",
    text: "text-[#3b0764]",
    meta: "text-[#581c87]",
    tape: "bg-white/45",
  },
};

export const NOTE_COLORS = [
  { key: "yellow", labelKey: "colorYellow", dot: "bg-[#fde047]" },
  { key: "mint", labelKey: "colorMint", dot: "bg-[#86efac]" },
  { key: "sky", labelKey: "colorSky", dot: "bg-[#7dd3fc]" },
  { key: "rose", labelKey: "colorRose", dot: "bg-[#fecdd3]" },
  { key: "lavender", labelKey: "colorLavender", dot: "bg-[#d8b4fe]" },
];

const BOT_NAME_PATTERN = /^(?:request|test|user|guest|admin|nick|bot)\d{2,}$/i;

const BANNED_PATTERNS = [
  /n+[i1!|l]+g+[e3a4r]+/i,
  /n+[i1!|l]+g+a+/i,
  /н+[ие1!]+г+[еаэ]+р*/i,
  /н+[ие1!]+г+а+/i,
  /п+[ие1!]+д+[оае]+р/i,
  /х+[оа]+х+[оа]+л/i,
  /ч+[уе]+р+[кk]+/i,
  /х+[ае]+ч/i,
  /f+[a4]+g+[o0]+t/i,
  /f+[a4]+g/i,
  /k+[y1]+s/i,
];

const URL_PATTERN =
  /https?:\/\/|www\.|(?:\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,8}\b)|(t\.me|discord\.gg|discord\.com\/invite)/i;

export function containsBlockedContent(name, text) {
  if (BOT_NAME_PATTERN.test(name || "")) return true;
  const combined = `${name || ""} ${text || ""}`.toLowerCase();
  if (URL_PATTERN.test(combined)) return true;
  for (const pattern of BANNED_PATTERNS) {
    if (pattern.test(combined)) return true;
  }
  return false;
}

const STORAGE_KEYS = {
  user: "stickerbook:user",
  secrets: "stickerbook:secrets",
  liked: "stickerbook:liked",
  positions: "stickerbook:positions",
};

const LEGACY_KEYS = {
  user: "stickynotes_user",
  secrets: "stickynotes_my_secrets",
  liked: "stickynotes_liked",
  positions: "stickynotes_positions",
};

const NOTE_WIDTH_PERCENT = 32;
const NOTE_CHROME_HEIGHT_PERCENT = 15;
const NOTE_LINE_HEIGHT_PERCENT = 3;
const NOTE_CHARS_PER_LINE = 26;
const POSITION_MIN_X = 4;
const POSITION_MAX_X = 68;
const POSITION_MIN_Y = 4;
const POSITION_STEP = 4;

let migratedStorage = false;

function migrateStorage() {
  if (migratedStorage) return;
  migratedStorage = true;
  try {
    for (const key of Object.keys(STORAGE_KEYS)) {
      const nextKey = STORAGE_KEYS[key];
      const legacyKey = LEGACY_KEYS[key];
      if (localStorage.getItem(nextKey) !== null) continue;
      const legacyValue = localStorage.getItem(legacyKey);
      if (legacyValue !== null) localStorage.setItem(nextKey, legacyValue);
    }
  } catch {}
}

function readRaw(key, fallback) {
  try {
    migrateStorage();
    const value = localStorage.getItem(key);
    return value === null ? fallback : value;
  } catch {
    return fallback;
  }
}

function readJson(key, fallback) {
  try {
    const parsed = JSON.parse(readRaw(key, "null"));
    return parsed === null ? fallback : parsed;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function getStoredName() {
  return readRaw(STORAGE_KEYS.user, "");
}

export function saveStoredName(name) {
  try {
    localStorage.setItem(STORAGE_KEYS.user, name);
  } catch {}
}

export function getStoredSecrets() {
  return readJson(STORAGE_KEYS.secrets, {});
}

export function saveStoredSecrets(secrets) {
  writeJson(STORAGE_KEYS.secrets, secrets);
}

export function getStoredLiked() {
  const liked = readJson(STORAGE_KEYS.liked, []);
  return Array.isArray(liked) ? liked : [];
}

export function saveStoredLiked(liked) {
  writeJson(STORAGE_KEYS.liked, liked);
}

export function getStoredPositions() {
  return readJson(STORAGE_KEYS.positions, {});
}

export function saveStoredPosition(id, x, y) {
  const positions = getStoredPositions();
  positions[id] = { x, y };
  writeJson(STORAGE_KEYS.positions, positions);
}

export function forgetStoredNote(id) {
  const secrets = getStoredSecrets();
  delete secrets[id];
  saveStoredSecrets(secrets);

  const positions = getStoredPositions();
  delete positions[id];
  writeJson(STORAGE_KEYS.positions, positions);

  const liked = getStoredLiked().filter((likedId) => likedId !== id);
  saveStoredLiked(liked);
}

export function getTheme(color) {
  return NOTE_THEMES[color] || NOTE_THEMES.yellow;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function getFallbackPosition(index, id) {
  const seed = Math.abs(Number(id) || index + 1);
  const column = index % 3;
  const row = Math.floor(index / 3);
  const jitterX = (seed % 9) - 4;
  const jitterY = (Math.floor(seed / 4) % 7) - 3;

  return {
    x: clamp(6 + column * 24 + jitterX, 3, 68),
    y: clamp(8 + (row % 3) * 24 + jitterY, 4, 64),
    rotation: (seed % 11) - 5,
  };
}

export function normalizeNote(note, index, storedPositions = {}) {
  const fallback = getFallbackPosition(index, note.id);
  const custom = storedPositions[note.id];

  return {
    ...note,
    x: clamp(
      custom?.x ??
        (typeof note.x === "number" ? note.x : fallback.x),
      2,
      70,
    ),
    y: clamp(
      custom?.y ??
        (typeof note.y === "number" ? note.y : fallback.y),
      2,
      66,
    ),
    rotation:
      typeof note.rotation === "number"
        ? clamp(note.rotation, -8, 8)
        : fallback.rotation,
  };
}

function estimateNoteHeight(text = "") {
  const content = typeof text === "string" ? text : "";
  const lines = content
    .split(/\r?\n/)
    .reduce(
      (total, line) =>
        total + Math.max(1, Math.ceil(line.length / NOTE_CHARS_PER_LINE)),
      0,
    );
  return NOTE_CHROME_HEIGHT_PERCENT + lines * NOTE_LINE_HEIGHT_PERCENT;
}

export function pickFreePosition(notes, text = "") {
  const occupied = notes
    .filter((note) => typeof note.x === "number" && typeof note.y === "number")
    .map((note) => ({
      x: note.x,
      y: note.y,
      height: estimateNoteHeight(note.text),
    }));

  const height = estimateNoteHeight(text);
  if (occupied.length === 0) return { x: POSITION_MIN_X, y: POSITION_MIN_Y };

  let best = {
    x: POSITION_MIN_X,
    y: POSITION_MIN_Y,
    overlaps: Infinity,
    distance: -1,
  };
  const maxY = Math.max(POSITION_MIN_Y, 97 - height);

  for (let y = POSITION_MIN_Y; y <= maxY; y += POSITION_STEP) {
    for (let x = POSITION_MIN_X; x <= POSITION_MAX_X; x += POSITION_STEP) {
      const candidate = { x, y };
      const distances = occupied.map((position) => {
        const verticalDistance = Math.abs(
          position.y + position.height / 2 - (y + height / 2),
        );
        return {
          x: Math.abs(position.x - x),
          y: verticalDistance,
          height: position.height,
        };
      });
      const overlaps = distances.filter(
        (distance) =>
          distance.x < NOTE_WIDTH_PERCENT &&
          distance.y < (distance.height + height) / 2,
      ).length;

      if (overlaps === 0) return candidate;

      const nearest = Math.min(
        ...distances.map((distance) =>
          Math.hypot(
            distance.x / NOTE_WIDTH_PERCENT,
            distance.y / ((distance.height + height) / 2),
          ),
        ),
      );

      if (
        overlaps < best.overlaps ||
        (overlaps === best.overlaps && nearest > best.distance)
      ) {
        best = { ...candidate, overlaps, distance: nearest };
      }
    }
  }

  return { x: Math.round(best.x), y: Math.round(best.y) };
}

export function formatRelativeTime(dateString, locale = "en") {
  const timestamp = new Date(dateString).getTime();
  if (!Number.isFinite(timestamp)) return "";

  const diffMs = timestamp - Date.now();
  const seconds = Math.round(diffMs / 1000);
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

  if (Math.abs(seconds) < 60) return formatter.format(seconds, "second");

  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return formatter.format(minutes, "minute");

  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return formatter.format(hours, "hour");

  const days = Math.round(hours / 24);
  if (Math.abs(days) < 30) return formatter.format(days, "day");

  return new Date(dateString).toLocaleDateString(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
