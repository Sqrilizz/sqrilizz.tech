const STORAGE_KEY = "sqrilizz:season-theme";

const BUTTON_ON_CLASSES = [
  "border-amber-300/30",
  "bg-amber-300/10",
  "text-amber-300",
].join(" ");
const BUTTON_OFF_CLASSES = ["border-zinc-800", "text-zinc-600"].join(" ");
const BUTTON_ON_ONLY = ["hover:bg-amber-300/20"];
const BUTTON_OFF_ONLY = [
  "hover:border-zinc-700",
  "hover:bg-zinc-900",
  "hover:text-zinc-300",
];

function isHolidaySeason(date) {
  const month = date.getMonth();
  return month === 11 || (month === 0 && date.getDate() <= 15);
}

function initialSeason() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "on") return true;
    if (stored === "off") return false;
  } catch {}
  return isHolidaySeason(new Date());
}

function daysUntilNewYear(date = new Date()) {
  const today = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const target = new Date(date.getFullYear() + 1, 0, 1);
  return Math.max(0, Math.round((target - today) / 86400000));
}

function makeSoftSprite() {
  const sprite = document.createElement("canvas");
  sprite.width = 64;
  sprite.height = 64;
  const ctx = sprite.getContext("2d");
  if (!ctx) return sprite;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(255, 255, 255, 1)");
  gradient.addColorStop(0.35, "rgba(255, 255, 255, 0.85)");
  gradient.addColorStop(0.7, "rgba(226, 232, 240, 0.35)");
  gradient.addColorStop(1, "rgba(226, 232, 240, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return sprite;
}

function makeCrystalSprite() {
  const sprite = document.createElement("canvas");
  sprite.width = 128;
  sprite.height = 128;
  const ctx = sprite.getContext("2d");
  if (!ctx) return sprite;
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
  const center = 64;
  for (let arm = 0; arm < 6; arm += 1) {
    const angle = (arm * Math.PI) / 3;
    const tipX = center + Math.cos(angle) * 52;
    const tipY = center + Math.sin(angle) * 52;
    ctx.beginPath();
    ctx.moveTo(center, center);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    for (const fraction of [0.42, 0.68]) {
      const branchX = center + Math.cos(angle) * 52 * fraction;
      const branchY = center + Math.sin(angle) * 52 * fraction;
      const branchLength = 15 * (1 - fraction * 0.5);
      for (const side of [-1, 1]) {
        const branchAngle = angle + side * 0.85;
        ctx.beginPath();
        ctx.moveTo(branchX, branchY);
        ctx.lineTo(
          branchX + Math.cos(branchAngle) * branchLength,
          branchY + Math.sin(branchAngle) * branchLength,
        );
        ctx.stroke();
      }
    }
  }
  ctx.beginPath();
  ctx.arc(center, center, 6, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
  ctx.fill();
  return sprite;
}

let flakeSprites = null;

function getFlakeSprites() {
  if (!flakeSprites) {
    flakeSprites = { soft: makeSoftSprite(), crystal: makeCrystalSprite() };
  }
  return flakeSprites;
}

function createFlake(width, height, initial = false) {
  const depth = Math.random();
  return {
    x: Math.random() * width,
    y: initial ? Math.random() * height : -16,
    depth,
    radius: (0.8 + depth * 2.1) * (0.75 + Math.random() * 0.5),
    speed: 0.35 + depth * 1.05 + Math.random() * 0.3,
    sway: 0.004 + Math.random() * 0.008,
    drift: 0.12 + Math.random() * 0.3,
    phase: Math.random() * Math.PI * 2,
    twinkleSpeed: 0.001 + Math.random() * 0.002,
    isCrystal: depth > 0.72 && Math.random() < 0.4,
    rotation: Math.random() * Math.PI * 2,
    rotationSpeed: (Math.random() - 0.5) * 0.01,
  };
}

function drawFlake(ctx, flake, sprites, now) {
  const twinkle =
    0.75 + Math.sin(now * flake.twinkleSpeed + flake.phase) * 0.25;
  ctx.globalAlpha = Math.min(1, (0.35 + flake.depth * 0.6) * twinkle);

  if (flake.isCrystal) {
    const size = flake.radius * 10;
    ctx.save();
    ctx.translate(flake.x, flake.y);
    ctx.rotate(flake.rotation);
    ctx.drawImage(sprites.crystal, -size / 2, -size / 2, size, size);
    ctx.restore();
  } else {
    const size = flake.radius * 4.5;
    ctx.drawImage(
      sprites.soft,
      flake.x - size / 2,
      flake.y - size / 2,
      size,
      size,
    );
  }

  ctx.globalAlpha = 1;
}

function startSnowfall() {
  const sprites = getFlakeSprites();
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.className = "pointer-events-none fixed inset-0 z-0";
  canvas.style.transition = "opacity 0.6s ease";
  canvas.style.opacity = "0";
  document.body.appendChild(canvas);
  window.requestAnimationFrame(() => {
    canvas.style.opacity = "1";
  });

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return () => {};
  }

  const reduceMotion = window.matchMedia?.(
    "(prefers-reduced-motion: reduce)",
  )?.matches;

  let frame = 0;
  let width = 0;
  let height = 0;
  let flakes = [];
  let running = true;
  let lastTime = 0;

  const targetDensity = () =>
    Math.min(110, Math.max(28, Math.round((width * height) / 16000)));

  const resize = () => {
    const previousWidth = width;
    const previousHeight = height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (previousWidth > 0 && previousHeight > 0) {
      for (const flake of flakes) {
        flake.x *= width / previousWidth;
        flake.y *= height / previousHeight;
      }
    }

    const density = targetDensity();
    while (flakes.length < density) {
      flakes.push(createFlake(width, height, true));
    }
    if (flakes.length > density) flakes = flakes.slice(0, density);

    if (reduceMotion) {
      ctx.clearRect(0, 0, width, height);
      for (const flake of flakes) drawFlake(ctx, flake, sprites, 0);
    }
  };

  const tick = (now) => {
    if (!running) return;
    if (!lastTime) lastTime = now;
    const dt = Math.min(3, Math.max(0.1, (now - lastTime) / 16.667));
    lastTime = now;

    const wind =
      Math.sin(now * 0.00016) * 0.45 + Math.sin(now * 0.000031 + 2.1) * 0.3;

    ctx.clearRect(0, 0, width, height);

    for (const flake of flakes) {
      flake.y += flake.speed * dt;
      flake.x +=
        (wind * (0.35 + flake.depth * 1.1) +
          Math.sin(flake.y * flake.sway + flake.phase) * flake.drift) *
        dt;
      flake.rotation += flake.rotationSpeed * dt;

      if (flake.y > height + 16) {
        Object.assign(flake, createFlake(width, height, false));
      }
      if (flake.x < -16) flake.x = width + 16;
      if (flake.x > width + 16) flake.x = -16;

      drawFlake(ctx, flake, sprites, now);
    }

    frame = window.requestAnimationFrame(tick);
  };

  const onVisibilityChange = () => {
    if (reduceMotion) return;
    if (document.hidden) {
      running = false;
      window.cancelAnimationFrame(frame);
      lastTime = 0;
    } else if (!running) {
      running = true;
      frame = window.requestAnimationFrame(tick);
    }
  };

  resize();

  if (!reduceMotion) {
    frame = window.requestAnimationFrame(tick);
  }

  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", onVisibilityChange);

  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    running = false;
    window.cancelAnimationFrame(frame);
    window.removeEventListener("resize", resize);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    canvas.style.opacity = "0";
    window.setTimeout(() => canvas.remove(), 650);
  };
}

let seasonOn = initialSeason();
let stopSnow = null;

function syncButtons() {
  document.querySelectorAll("[data-season-toggle]").forEach((button) => {
    button.setAttribute("aria-pressed", String(seasonOn));
    const label = seasonOn ? button.dataset.labelOff : button.dataset.labelOn;
    button.setAttribute("aria-label", label || "");
    button.title = label || "";
    button.classList.remove(...BUTTON_ON_CLASSES.split(" "));
    button.classList.remove(...BUTTON_OFF_CLASSES.split(" "));
    button.classList.remove(...BUTTON_ON_ONLY);
    button.classList.remove(...BUTTON_OFF_ONLY);
    if (seasonOn) {
      button.classList.add(...BUTTON_ON_CLASSES.split(" "), ...BUTTON_ON_ONLY);
    } else {
      button.classList.add(
        ...BUTTON_OFF_CLASSES.split(" "),
        ...BUTTON_OFF_ONLY,
      );
    }
  });
}

function syncNewYear() {
  const element = document.querySelector("[data-newyear]");
  if (!element) return;
  if (!seasonOn) {
    element.hidden = true;
    return;
  }
  element.hidden = false;
  const now = new Date();
  element.textContent =
    now.getMonth() === 0
      ? element.dataset.happy || ""
      : (element.dataset.template || "").replace(
          "{{days}}",
          String(daysUntilNewYear(now)),
        );
}

function applySeason() {
  document.documentElement.classList.toggle("season", seasonOn);
  document.documentElement.dataset.season = seasonOn ? "on" : "off";
  document
    .querySelectorAll("[data-season-root]")
    .forEach((element) => element.classList.toggle("season", seasonOn));
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", seasonOn ? "#0b1020" : "#09090b");

  if (seasonOn && !stopSnow) stopSnow = startSnowfall();
  if (!seasonOn && stopSnow) {
    stopSnow();
    stopSnow = null;
  }

  syncButtons();
  syncNewYear();
}

applySeason();

document.querySelectorAll("[data-season-toggle]").forEach((button) => {
  button.addEventListener("click", () => {
    seasonOn = !seasonOn;
    try {
      localStorage.setItem(STORAGE_KEY, seasonOn ? "on" : "off");
    } catch {}
    applySeason();
  });
});
