export const BOT_NAME_PATTERN =
  /^(?:request|test|user|guest|admin|nick|bot)\d{2,}$/i;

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

export function containsSlur(value) {
  const lower = String(value || "").toLowerCase();
  return BANNED_PATTERNS.some((pattern) => pattern.test(lower));
}

export function containsBannedContent(...parts) {
  const combined = parts.join(" ").toLowerCase();
  return URL_PATTERN.test(combined) || containsSlur(combined);
}

export function looksLikeToken(value) {
  const clean = String(value || "").trim();
  if (clean.length < 6 || /\s/.test(clean)) return false;
  if (!/^[A-Za-z0-9]+$/.test(clean)) return false;
  const hasDigit = /\d/.test(clean);
  const hasUpper = /[A-Z]/.test(clean);
  const hasLower = /[a-z]/.test(clean);
  return hasDigit && hasUpper && hasLower;
}
