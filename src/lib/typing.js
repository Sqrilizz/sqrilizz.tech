const TYPING_MS = 80;
const DELETING_MS = 50;
const PAUSE_MS = 2000;
const HIDDEN_RETRY_MS = 500;

const element = document.querySelector("[data-typing]");

if (element) {
  const words = JSON.parse(element.dataset.words || "[]");
  const reduceMotion = window.matchMedia?.(
    "(prefers-reduced-motion: reduce)",
  )?.matches;

  if (!Array.isArray(words) || words.length === 0) {
    element.textContent = "";
  } else if (reduceMotion) {
    element.textContent = words[0] || "";
  } else {
    let wordIndex = 0;
    let charIndex = 0;
    let deleting = false;

    const tick = () => {
      if (document.hidden) {
        window.setTimeout(tick, HIDDEN_RETRY_MS);
        return;
      }

      const current = words[wordIndex];
      if (!current) return;

      if (!deleting && charIndex < current.length) {
        charIndex += 1;
        element.textContent = current.slice(0, charIndex);
        window.setTimeout(tick, TYPING_MS);
      } else if (!deleting && charIndex === current.length) {
        deleting = true;
        window.setTimeout(tick, PAUSE_MS);
      } else if (deleting && charIndex > 0) {
        charIndex -= 1;
        element.textContent = current.slice(0, charIndex);
        window.setTimeout(tick, DELETING_MS);
      } else {
        deleting = false;
        wordIndex = (wordIndex + 1) % words.length;
        window.setTimeout(tick, TYPING_MS);
      }
    };

    tick();
  }
}
