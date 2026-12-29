import { getTurnstileToken } from "./turnstile.js";

const ENDPOINT = "/api/wishlist";
const STORAGE_KEY = "wishlist:mine";

const ERROR_KEYS = {
  taken: "wishlistErrorTaken",
  cooldown: "wishlistErrorCooldown",
  limit: "wishlistErrorLimit",
  verification: "wishlistErrorVerification",
  name: "wishlistErrorName",
  contact: "wishlistErrorContact",
  locked: "wishlistErrorLocked",
};

const root = document.querySelector("[data-wishlist]");

function readMine() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

function writeMine(mine) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(mine));
  } catch {}
}

function secretOf(entry) {
  return typeof entry === "string" ? entry : entry?.secret;
}

async function call(options) {
  const response = await fetch(ENDPOINT, options);
  let data = null;
  try {
    data = await response.json();
  } catch {}
  if (!response.ok || data?.success !== true) {
    throw new Error(data?.error || "unavailable");
  }
  return data;
}

function post(payload) {
  return call({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

if (root) {
  const strings = JSON.parse(root.dataset.strings);
  const dateFormat = new Intl.DateTimeFormat(document.documentElement.lang, {
    day: "numeric",
    month: "long",
  });
  const fill = (template, vars) =>
    template.replace(/\{\{(\w+)\}\}/g, (match, key) => vars[key] ?? match);
  const errorText = (error) =>
    strings[ERROR_KEYS[error.message] || "wishlistErrorUnavailable"];

  const cards = new Map(
    [...root.querySelectorAll("[data-wish]")].map((card) => [
      card.dataset.wish,
      {
        body: card.querySelector("[data-body]"),
        title: card.querySelector("[data-title]"),
        reserve: card.querySelector("[data-reserve]"),
        label: card.querySelector("[data-label]"),
        got: card.querySelector("[data-got]"),
        form: card.querySelector("[data-form]"),
        submitLabel: card.querySelector("[data-submit-label]"),
        howto: card.querySelector("[data-howto]"),
        expires: card.querySelector("[data-expires]"),
        release: card.querySelector("[data-release]"),
        status: card.querySelector("[data-status]"),
      },
    ]),
  );

  function render(id, state, { message = "", name = null, expiresAt = null } = {}) {
    const card = cards.get(id);
    const isGot = state === "got";

    card.reserve.hidden = state === "form" || state === "mine" || isGot;
    card.reserve.disabled = state !== "free";
    card.label.textContent =
      state === "taken"
        ? name
          ? fill(strings.wishlistTakenBy, { name })
          : strings.wishlistTaken
        : strings.wishlistReserve;

    card.got.hidden = !isGot;
    card.body.classList.toggle("opacity-50", isGot);
    card.title.classList.toggle("line-through", isGot);

    card.form.hidden = state !== "form" && state !== "busy";
    for (const field of card.form.elements) field.disabled = state === "busy";
    card.submitLabel.textContent =
      state === "busy" ? strings.wishlistReserving : strings.wishlistFormSubmit;

    card.howto.hidden = state !== "mine";
    card.expires.textContent = expiresAt
      ? ` · ${fill(strings.wishlistHowtoUntil, { date: dateFormat.format(expiresAt) })}`
      : "";

    card.status.textContent = message;
  }

  async function reserve(id) {
    const card = cards.get(id);
    const data = new FormData(card.form);
    render(id, "busy");
    try {
      const turnstileToken = await getTurnstileToken("wishlist");
      const { secret, expiresAt } = await post({
        action: "reserve",
        id,
        name: String(data.get("name") || ""),
        contact: String(data.get("contact") || ""),
        public: data.get("public") === "on",
        turnstileToken,
      });
      writeMine({ ...readMine(), [id]: { secret, expiresAt } });
      render(id, "mine", { expiresAt });
    } catch (error) {
      const next =
        error.message === "taken"
          ? "taken"
          : ["name", "contact", "verification", "cooldown"].includes(error.message)
            ? "form"
            : "free";
      render(id, next, { message: errorText(error) });
    }
  }

  async function release(id) {
    const mine = readMine();
    const expiresAt = mine[id]?.expiresAt ?? null;
    try {
      await post({ action: "release", id, secret: secretOf(mine[id]) });
      delete mine[id];
      writeMine(mine);
      render(id, "free");
    } catch (error) {
      render(id, "mine", { message: errorText(error), expiresAt });
    }
  }

  for (const [id, card] of cards) {
    card.reserve.addEventListener("click", () => {
      render(id, "form");
      card.form.elements.name.focus();
    });
    card.form.addEventListener("submit", (event) => {
      event.preventDefault();
      reserve(id);
    });
    card.form
      .querySelector("[data-form-cancel]")
      .addEventListener("click", () => render(id, "free"));
    card.release.addEventListener("click", () => release(id));
  }

  call({ cache: "no-store" })
    .then(({ reserved, got }) => {
      const taken = new Map(reserved.map((entry) => [entry.id, entry]));
      const gotIds = new Set(got);
      const mine = readMine();
      for (const id of Object.keys(mine)) {
        if (!taken.has(id)) delete mine[id];
      }
      writeMine(mine);

      for (const id of cards.keys()) {
        const entry = taken.get(id);
        if (gotIds.has(id)) render(id, "got");
        else if (mine[id]) render(id, "mine", { expiresAt: entry.expiresAt });
        else if (entry) render(id, "taken", { name: entry.name });
        else render(id, "free");
      }
    })
    .catch(() => {
      for (const card of cards.values()) {
        card.status.textContent = strings.wishlistErrorUnavailable;
        card.reserve.disabled = true;
      }
    });
}
