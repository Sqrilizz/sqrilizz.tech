import { copyText } from "./clipboard.js";
import { printConsoleGreeting } from "./console-greeting.js";

const WEATHER_URL =
  "https://api.open-meteo.com/v1/forecast?latitude=59.437&longitude=24.7536&current=temperature_2m,weather_code&timezone=auto";
const WEATHER_REFRESH_MS = 30 * 60 * 1000;
const CLOCK_REFRESH_MS = 30000;
const COPY_RESET_MS = 2400;

printConsoleGreeting();

function updateAges() {
  document.querySelectorAll("[data-age-value]").forEach((element) => {
    const birth = new Date(`${element.dataset.birth}T00:00:00+02:00`);
    const years = (Date.now() - birth.getTime()) / (1000 * 60 * 60 * 24 * 365.25);
    element.textContent = years.toFixed(2);
  });
}

const tallinnFormatter = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Tallinn",
});

function updateTallinnTimes() {
  const time = tallinnFormatter.format(new Date());
  document
    .querySelectorAll("[data-tallinn-time]")
    .forEach((element) => {
      element.textContent = time;
    });
}

updateAges();
updateTallinnTimes();
window.setInterval(updateAges, CLOCK_REFRESH_MS);
window.setInterval(updateTallinnTimes, CLOCK_REFRESH_MS);

function weatherLabel(code, element) {
  if (code <= 1) return element.dataset.clear || "";
  if (code <= 3) return element.dataset.cloudy || "";
  if (code <= 48) return element.dataset.foggy || "";
  if (code <= 65) return element.dataset.rain || "";
  if (code <= 77) return element.dataset.snow || "";
  if (code <= 82) return element.dataset.showers || "";
  return element.dataset.storm || "";
}

async function loadWeather() {
  const elements = document.querySelectorAll("[data-weather]");
  if (elements.length === 0) return;
  try {
    const response = await fetch(WEATHER_URL);
    if (!response.ok) throw new Error("Weather unavailable");
    const data = await response.json();
    const temperature = Math.round(data.current.temperature_2m);
    elements.forEach((element) => {
      element.className = "text-zinc-500";
      element.textContent = `${temperature}°C · ${weatherLabel(data.current.weather_code, element)}`;
    });
  } catch {
    elements.forEach((element) => {
      element.className = "inline-block min-h-4 w-24";
      element.textContent = "";
    });
  }
}

loadWeather();
window.setInterval(loadWeather, WEATHER_REFRESH_MS);

const copyTimers = new WeakMap();

document.querySelectorAll("[data-copy-discord]").forEach((button) => {
  button.addEventListener("click", async () => {
    const copied = await copyText(button.dataset.copyDiscord || "sqrilizz");
    const labelElement = button.querySelector("[data-copy-label]");
    const statusElement = button.dataset.copyStatusFor
      ? document.querySelector(
          `span[data-copy-status-for="${button.dataset.copyStatusFor}"]`,
        )
      : null;
    const text = copied
      ? button.dataset.copied || ""
      : button.dataset.failed || "";

    if (labelElement) {
      labelElement.textContent = text;
      labelElement.classList.toggle("text-emerald-400", copied);
      labelElement.classList.toggle("text-red-400", !copied);
      labelElement.classList.remove("text-zinc-500");
    }
    if (statusElement) {
      statusElement.textContent = text;
      statusElement.classList.toggle("text-red-400", !copied);
      statusElement.classList.toggle("text-emerald-400", copied);
    }

    button.classList.toggle("border-emerald-500/50", copied);
    button.classList.toggle("bg-emerald-950/20", copied);
    button.classList.toggle("border-red-500/50", !copied);
    button.classList.toggle("bg-red-950/20", !copied);

    window.clearTimeout(copyTimers.get(button));
    const timer = window.setTimeout(() => {
      if (labelElement && button.dataset.copyDefault) {
        labelElement.textContent = button.dataset.copyDefault;
        labelElement.classList.remove("text-emerald-400", "text-red-400");
        labelElement.classList.add("text-zinc-500");
      }
      if (statusElement) statusElement.textContent = "";
      button.classList.remove(
        "border-emerald-500/50",
        "bg-emerald-950/20",
        "border-red-500/50",
        "bg-red-950/20",
      );
    }, COPY_RESET_MS);
    copyTimers.set(button, timer);
  });
});

document.querySelectorAll("[data-visitor-count]").forEach(async (element) => {
  try {
    const response = await fetch("/api/visitor");
    if (!response.ok) return;
    const data = await response.json();
    if (!data.success || typeof data.totalCount !== "number") return;
    if (data.totalCount <= 0) return;
    element.textContent = `${data.totalCount.toLocaleString(document.documentElement.lang || undefined)} ${element.dataset.label || ""}`;
    element.hidden = false;
  } catch {}
});
