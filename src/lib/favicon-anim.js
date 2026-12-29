const FRAME_SIZE = 64;
const FRAME_MS = 80;
const SPRITE_URL = "/favicon-sprite.webp";

const prefersReducedMotion = window.matchMedia?.(
  "(prefers-reduced-motion: reduce)",
)?.matches;

if (!prefersReducedMotion) {
  const sprite = new Image();
  sprite.decoding = "async";
  sprite.src = SPRITE_URL;

  sprite.addEventListener("load", () => {
    const frameCount = Math.floor(sprite.naturalWidth / FRAME_SIZE);
    if (frameCount < 2) return;

    const canvas = document.createElement("canvas");
    canvas.width = FRAME_SIZE;
    canvas.height = FRAME_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const frames = [];
    for (let index = 0; index < frameCount; index += 1) {
      ctx.clearRect(0, 0, FRAME_SIZE, FRAME_SIZE);
      ctx.drawImage(
        sprite,
        index * FRAME_SIZE,
        0,
        FRAME_SIZE,
        FRAME_SIZE,
        0,
        0,
        FRAME_SIZE,
        FRAME_SIZE,
      );
      frames.push(canvas.toDataURL("image/png"));
    }

    document
      .querySelectorAll('link[rel~="icon"]')
      .forEach((link) => link.remove());

    const iconLink = document.createElement("link");
    iconLink.rel = "icon";
    iconLink.type = "image/png";
    iconLink.sizes = "64x64";
    document.head.appendChild(iconLink);

    let frameIndex = 0;
    let timer = null;

    const show = () => {
      iconLink.setAttribute("href", frames[frameIndex]);
      frameIndex = (frameIndex + 1) % frames.length;
    };

    const stop = () => {
      if (timer) window.clearInterval(timer);
      timer = null;
    };

    const start = () => {
      if (timer) return;
      show();
      timer = window.setInterval(show, FRAME_MS);
    };

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) stop();
      else start();
    });

    if (!document.hidden) start();
  });
}
