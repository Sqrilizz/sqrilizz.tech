import { copyText } from "./clipboard.js";

const overlay = document.querySelector("[data-command-palette]");
const input = document.querySelector("[data-cmd-input]");

if (overlay && input) {
  const items = [...overlay.querySelectorAll("[data-cmd-item]")];
  let activeIndex = 0;
  let previouslyFocused = null;
  let previousOverflow = "";

  function visibleItems() {
    return items.filter((item) => !item.classList.contains("hidden"));
  }

  function paintActive() {
    const visible = visibleItems();
    items.forEach((item) => item.classList.remove("cmd-active"));
    if (visible.length === 0) return;
    activeIndex = Math.max(0, Math.min(activeIndex, visible.length - 1));
    const activeItem = visible[activeIndex];
    activeItem.classList.add("cmd-active");
    activeItem.scrollIntoView({ block: "nearest" });
  }

  function applyFilter() {
    const query = input.value.trim().toLowerCase();
    for (const item of items) {
      const matches =
        !query || (item.dataset.search || "").toLowerCase().includes(query);
      item.classList.toggle("hidden", !matches);
    }
    activeIndex = 0;
    paintActive();
  }

  function openPalette() {
    previouslyFocused = document.activeElement;
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    overlay.hidden = false;
    input.value = "";
    applyFilter();
    input.focus();
  }

  function closePalette() {
    overlay.hidden = true;
    document.body.style.overflow = previousOverflow;
    if (previouslyFocused instanceof HTMLElement) {
      previouslyFocused.focus();
    }
  }

  function isOpen() {
    return !overlay.hidden;
  }

  async function runAction(item) {
    const action = item.dataset.cmdAction;
    if (action === "copy-discord" || action === "copy-email") {
      const copied = await copyText(item.dataset.cmdValue || "");
      const label = item.querySelector("[data-cmd-label]");
      if (label) {
        const previous = label.textContent;
        label.textContent = copied
          ? item.dataset.cmdCopied || previous
          : item.dataset.cmdFailed || previous;
        window.setTimeout(() => {
          label.textContent = previous;
        }, 1400);
      }
      return;
    }
    if (action === "toggle-season") {
      document.querySelector("[data-season-toggle]")?.click();
      closePalette();
    }
  }

  document.addEventListener("keydown", (event) => {
    const isPaletteShortcut =
      (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
    if (isPaletteShortcut) {
      event.preventDefault();
      if (isOpen()) {
        closePalette();
      } else {
        openPalette();
      }
      return;
    }

    if (!isOpen()) return;

    if (event.key === "Escape") {
      event.preventDefault();
      closePalette();
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const visible = visibleItems();
      if (visible.length === 0) return;
      activeIndex =
        event.key === "ArrowDown"
          ? (activeIndex + 1) % visible.length
          : (activeIndex - 1 + visible.length) % visible.length;
      paintActive();
      return;
    }

    if (event.key === "Enter") {
      const activeItem = visibleItems()[activeIndex];
      if (activeItem) {
        event.preventDefault();
        if (activeItem.dataset.cmdAction) {
          runAction(activeItem);
        } else {
          closePalette();
          activeItem.click();
        }
      }
    }
  });

  input.addEventListener("input", applyFilter);

  overlay.addEventListener("mousedown", (event) => {
    if (event.target === event.currentTarget) closePalette();
  });

  overlay
    .querySelector("[data-cmd-close]")
    ?.addEventListener("click", closePalette);

  document.querySelectorAll("[data-command-open]").forEach((button) => {
    button.addEventListener("click", openPalette);
  });

  for (const item of items) {
    item.addEventListener("mouseenter", () => {
      const visible = visibleItems();
      const nextIndex = visible.indexOf(item);
      if (nextIndex >= 0) {
        activeIndex = nextIndex;
        paintActive();
      }
    });

    if (item.dataset.cmdAction) {
      item.addEventListener("click", () => runAction(item));
    } else {
      item.addEventListener("click", closePalette);
    }
  }
}
