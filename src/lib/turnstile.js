const SITE_KEY = import.meta.env.PUBLIC_TURNSTILE_SITE_KEY;

export const turnstileEnabled = Boolean(SITE_KEY);

let scriptPromise = null;

function loadScript() {
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    if (window.turnstile) {
      resolve();
      return;
    }

    const existing = document.querySelector("script[data-turnstile]");
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () =>
        reject(new Error("Turnstile failed to load")),
      );
      return;
    }

    const script = document.createElement("script");
    script.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.dataset.turnstile = "1";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Turnstile failed to load"));
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export async function getTurnstileToken(action = "guestbook") {
  if (!SITE_KEY) return null;

  await loadScript();
  if (!window.turnstile) throw new Error("Turnstile unavailable");

  return new Promise((resolve, reject) => {
    const container = document.createElement("div");
    container.style.display = "none";
    document.body.appendChild(container);

    let widgetId = null;
    const cleanup = () => {
      try {
        if (widgetId !== null) window.turnstile.remove(widgetId);
      } catch {}
      container.remove();
    };

    widgetId = window.turnstile.render(container, {
      sitekey: SITE_KEY,
      action,
      // Invisible until Cloudflare actually needs an interaction.
      appearance: "interaction-only",
      execution: "execute",
      callback: (token) => {
        cleanup();
        resolve(token);
      },
      "error-callback": () => {
        cleanup();
        reject(new Error("Verification failed"));
      },
      "timeout-callback": () => {
        cleanup();
        reject(new Error("Verification timed out"));
      },
    });

    try {
      window.turnstile.execute(widgetId);
    } catch {
      cleanup();
      reject(new Error("Verification failed"));
    }
  });
}
