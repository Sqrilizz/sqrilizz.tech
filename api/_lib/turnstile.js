const TURNSTILE_VERIFY =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

function allowedHostnames() {
  return new Set(
    (process.env.TURNSTILE_HOSTNAMES || "")
      .split(",")
      .map((host) => host.trim())
      .filter(Boolean),
  );
}

export async function verifyTurnstile(token, ip, action) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (typeof token !== "string" || token.length < 10) return false;

  try {
    const body = new URLSearchParams({
      secret,
      response: token,
      remoteip: ip,
    });
    const response = await fetch(TURNSTILE_VERIFY, { method: "POST", body });
    if (!response.ok) return false;
    const result = await response.json();
    if (result.success !== true) return false;
    if (result.action && result.action !== action) return false;
    const hostnames = allowedHostnames();
    if (hostnames.size > 0 && !hostnames.has(result.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}
