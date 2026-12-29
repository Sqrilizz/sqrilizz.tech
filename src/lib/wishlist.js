import { getTurnstileToken } from "./turnstile.js";

const ENDPOINT = "/api/wishlist";
const STORAGE_KEY = "wishlist:mine";
const MIN_PLEDGE = 5;
const DAY_MS = 86_400_000;
const EMPTY_POOL = { pledged: 0, count: 0, names: [] };

const ERROR_KEYS = {
  taken: "wishlistErrorTaken",
  cooldown: "wishlistErrorCooldown",
  limit: "wishlistErrorLimit",
  verification: "wishlistErrorVerification",
  name: "wishlistErrorName",
  contact: "wishlistErrorContact",
  locked: "wishlistErrorLocked",
  amount: "wishlistErrorAmount",
  funded: "wishlistErrorFunded",
  already_pledged: "wishlistErrorAlreadyPledged",
  pooling: "wishlistErrorPooling",
};
const FORM_ERRORS = new Set([
  "name",
  "contact",
  "verification",
  "cooldown",
  "amount",
]);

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

function isPledge(entry) {
  return entry?.kind === "pledge";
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

function daysUntil(month, day, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(today.getFullYear(), month - 1, day);
  if (next < today) next = new Date(today.getFullYear() + 1, month - 1, day);
  return Math.round((next - today) / DAY_MS);
}

if (root) {
  const strings = JSON.parse(root.dataset.strings);
  const lang = document.documentElement.lang;
  const dateFormat = new Intl.DateTimeFormat(lang, {
    day: "numeric",
    month: "long",
  });
  const priceFormat = new Intl.NumberFormat(lang, {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  });
  const pluralRules = new Intl.PluralRules(lang);
  const fill = (template, vars) =>
    template.replace(/\{\{(\w+)\}\}/g, (match, key) => vars[key] ?? match);
  const plural = (key, count) =>
    fill(
      strings[`${key}_${pluralRules.select(count)}`] ?? strings[`${key}_other`],
      {
        count,
      },
    );
  const money = (amount) => priceFormat.format(amount);
  const errorText = (error) =>
    strings[ERROR_KEYS[error.message] || "wishlistErrorUnavailable"];

  const birthday = root.querySelector("[data-birthday]");
  if (birthday) {
    const [month, day] = birthday.dataset.birthday.split("-").map(Number);
    const days = daysUntil(month, day);
    birthday.textContent =
      days === 0
        ? strings.wishlistBirthdayToday
        : plural("wishlistBirthday", days);
  }

  const list = root.querySelector("[data-wishlist-list]");
  const countLabel = root.querySelector("[data-wishlist-count]");
  const cards = new Map(
    [...root.querySelectorAll("[data-wish]")].map((card) => [
      card.dataset.wish,
      {
        node: card,
        price: card.dataset.price ? Number(card.dataset.price) : null,
        pooled: card.hasAttribute("data-pooled"),
        pool: EMPTY_POOL,
        mode: "reserve",
        body: card.querySelector("[data-body]"),
        title: card.querySelector("[data-title]"),
        reserve: card.querySelector("[data-reserve]"),
        label: card.querySelector("[data-label]"),
        chip: card.querySelector("[data-chip]"),
        chipLabel: card.querySelector("[data-chip-label]"),
        poolBox: card.querySelector("[data-pool]"),
        poolBar: card.querySelector("[data-pool-bar]"),
        poolText: card.querySelector("[data-pool-text]"),
        got: card.querySelector("[data-got]"),
        form: card.querySelector("[data-form]"),
        amountField: card.querySelector("[data-amount-field]"),
        submitLabel: card.querySelector("[data-submit-label]"),
        howto: card.querySelector("[data-howto]"),
        howtoTitle: card.querySelector("[data-howto-title]"),
        howtoText: card.querySelector("[data-howto-text]"),
        expires: card.querySelector("[data-expires]"),
        paypal: card.querySelector("[data-paypal]"),
        paypalAmount: card.querySelector("[data-paypal-amount]"),
        release: card.querySelector("[data-release]"),
        releaseLabel: card.querySelector("[data-release-label]"),
        status: card.querySelector("[data-status]"),
      },
    ]),
  );

  const remainingOf = (card) => card.price - card.pool.pledged;

  function renderPool(card, hidden) {
    if (!card.poolBox) return;
    card.poolBox.hidden = hidden || card.pool.count === 0;
    const percent = Math.min(100, (card.pool.pledged / card.price) * 100);
    card.poolBar.style.width = `${percent}%`;
    const names = card.pool.names.length
      ? ` (${card.pool.names.join(", ")})`
      : "";
    card.poolText.textContent = `${fill(strings.wishlistPoolProgress, {
      pledged: money(card.pool.pledged),
      price: money(card.price),
    })} · ${plural("wishlistPoolPeople", card.pool.count)}${names}`;
  }

  function render(
    id,
    state,
    { message = "", name = null, expiresAt = null, amount = null } = {},
  ) {
    const card = cards.get(id);
    const isGot = state === "got";
    const editing = state === "form" || state === "busy";
    const pledged = state === "pledged";
    const owned = state === "mine" || pledged;
    const pooling = card.pooled && card.pool.count > 0;
    const funded = card.pooled && remainingOf(card) <= 0;
    const pledging = card.mode === "pledge";

    card.reserve.hidden =
      editing || owned || isGot || (pooling && state !== "taken");
    card.reserve.disabled = state !== "free";
    card.label.textContent =
      state === "taken"
        ? name
          ? fill(strings.wishlistTakenBy, { name })
          : strings.wishlistTaken
        : strings.wishlistReserve;

    if (card.chip) {
      card.chip.hidden = editing || owned || isGot || state === "taken";
      card.chip.disabled = state !== "free" || funded;
      card.chipLabel.textContent = funded
        ? strings.wishlistPoolFunded
        : strings.wishlistChipIn;
    }
    renderPool(card, isGot || state === "taken");

    card.got.hidden = !isGot;
    card.body.classList.toggle("opacity-50", isGot);
    card.title.classList.toggle("line-through", isGot);

    card.form.hidden = !editing;
    for (const field of card.form.elements) field.disabled = state === "busy";
    if (card.amountField) {
      const input = card.amountField.querySelector("input");
      card.amountField.hidden = !pledging;
      input.required = pledging;
      input.min = String(Math.min(MIN_PLEDGE, Math.max(1, remainingOf(card))));
      input.max = String(Math.max(1, remainingOf(card)));
    }
    card.submitLabel.textContent =
      state === "busy"
        ? strings.wishlistReserving
        : pledging
          ? strings.wishlistFormPledge
          : strings.wishlistFormSubmit;

    card.howto.hidden = !owned;
    card.howtoTitle.textContent = pledged
      ? fill(strings.wishlistPledgeMine, { amount: money(amount) })
      : strings.wishlistMine;
    card.howtoText.textContent = pledged
      ? strings.wishlistPledgeHowto
      : strings.wishlistHowto;
    card.releaseLabel.textContent = pledged
      ? strings.wishlistUnpledge
      : strings.wishlistRelease;
    const payAmount = pledged ? amount : card.price;
    card.paypal.href =
      payAmount === null
        ? card.paypal.dataset.paypal
        : `${card.paypal.dataset.paypal}/${payAmount}EUR`;
    card.paypalAmount.textContent =
      payAmount === null
        ? ""
        : pledged
          ? money(payAmount)
          : `~${money(payAmount)}`;
    card.expires.textContent = expiresAt
      ? ` · ${fill(strings.wishlistHowtoUntil, { date: dateFormat.format(expiresAt) })}`
      : "";

    card.status.textContent = message;
  }

  async function refresh(notes = {}) {
    const { reserved, pools = [], got } = await call({ cache: "no-store" });
    const taken = new Map(reserved.map((entry) => [entry.id, entry]));
    const poolById = new Map(pools.map((pool) => [pool.id, pool]));
    const gotIds = new Set(got);

    const mine = readMine();
    for (const [id, entry] of Object.entries(mine)) {
      const alive = isPledge(entry) ? poolById.has(id) : taken.has(id);
      if (!alive) delete mine[id];
    }
    writeMine(mine);

    for (const [id, card] of cards) {
      card.pool = poolById.get(id) ?? EMPTY_POOL;
      const entry = taken.get(id);
      const own = mine[id];
      const message = notes[id] ?? "";
      if (gotIds.has(id)) render(id, "got");
      else if (isPledge(own)) {
        render(id, "pledged", {
          amount: own.amount,
          expiresAt: own.expiresAt,
          message,
        });
      } else if (own)
        render(id, "mine", { expiresAt: entry.expiresAt, message });
      else if (entry) render(id, "taken", { name: entry.name, message });
      else render(id, "free", { message });
    }

    if (list) {
      const ordered = [...cards.entries()].sort(
        ([a], [b]) => Number(gotIds.has(a)) - Number(gotIds.has(b)),
      );
      for (const [, card] of ordered) list.append(card.node);
    }
    if (countLabel) {
      const open = [...cards.keys()].filter((id) => !gotIds.has(id)).length;
      const key = `wishlistCount_${pluralRules.select(open)}`;
      countLabel.textContent = fill(
        strings[key] ?? strings.wishlistCount_other,
        {
          count: open,
        },
      );
    }
  }

  async function submit(id) {
    const card = cards.get(id);
    const data = new FormData(card.form);
    const pledging = card.mode === "pledge";
    const payload = {
      action: pledging ? "pledge" : "reserve",
      id,
      name: String(data.get("name") || ""),
      contact: String(data.get("contact") || ""),
      public: data.get("public") === "on",
    };

    if (pledging) {
      const amount = Number(data.get("amount"));
      const remaining = remainingOf(card);
      if (
        !Number.isInteger(amount) ||
        amount < Math.min(MIN_PLEDGE, remaining) ||
        amount > remaining
      ) {
        render(id, "form", { message: strings.wishlistErrorAmount });
        card.form.elements.amount.focus();
        return;
      }
      payload.amount = amount;
    }

    render(id, "busy");
    let result;
    try {
      payload.turnstileToken = await getTurnstileToken("wishlist");
      result = await post(payload);
    } catch (error) {
      const message = errorText(error);
      if (FORM_ERRORS.has(error.message)) render(id, "form", { message });
      else
        await refresh({ [id]: message }).catch(() =>
          render(id, "free", { message }),
        );
      return;
    }

    const { secret, expiresAt } = result;
    writeMine({
      ...readMine(),
      [id]: pledging
        ? {
            kind: "pledge",
            pledgeId: result.pledgeId,
            secret,
            expiresAt,
            amount: result.amount,
          }
        : { secret, expiresAt },
    });
    await refresh().catch(() =>
      render(id, pledging ? "pledged" : "mine", {
        expiresAt,
        amount: result.amount,
      }),
    );
  }

  async function cancel(id) {
    const mine = readMine();
    const own = mine[id];
    const pledged = isPledge(own);
    try {
      await post(
        pledged
          ? {
              action: "unpledge",
              id,
              pledgeId: own.pledgeId,
              secret: own.secret,
            }
          : { action: "release", id, secret: secretOf(own) },
      );
    } catch (error) {
      render(id, pledged ? "pledged" : "mine", {
        message: errorText(error),
        expiresAt: own?.expiresAt ?? null,
        amount: own?.amount ?? null,
      });
      return;
    }
    delete mine[id];
    writeMine(mine);
    await refresh().catch(() => render(id, "free"));
  }

  function openForm(id, mode) {
    const card = cards.get(id);
    card.mode = mode;
    render(id, "form");
    (mode === "pledge"
      ? card.form.elements.amount
      : card.form.elements.name
    ).focus();
  }

  for (const [id, card] of cards) {
    card.reserve.addEventListener("click", () => openForm(id, "reserve"));
    card.chip?.addEventListener("click", () => openForm(id, "pledge"));
    card.form.addEventListener("submit", (event) => {
      event.preventDefault();
      submit(id);
    });
    card.form
      .querySelector("[data-form-cancel]")
      .addEventListener("click", () => render(id, "free"));
    card.release.addEventListener("click", () => cancel(id));
  }

  refresh().catch(() => {
    for (const card of cards.values()) {
      card.status.textContent = strings.wishlistErrorUnavailable;
      card.reserve.disabled = true;
      if (card.chip) card.chip.disabled = true;
    }
  });
}
