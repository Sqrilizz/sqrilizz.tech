import { renderDitherCovers } from "./dither-covers.js";

document.addEventListener(
  "error",
  (event) => {
    const img = event.target;
    if (img instanceof HTMLImageElement && img.dataset.fallbackAvatar) {
      const fallback = img.dataset.fallbackAvatar;
      delete img.dataset.fallbackAvatar;
      img.src = fallback;
    }
  },
  true,
);

for (const track of document.querySelectorAll("[data-marquee]")) {
  const copies = [...track.children].map((card) => {
    const copy = card.cloneNode(true);
    copy.setAttribute("aria-hidden", "true");
    copy.tabIndex = -1;
    return copy;
  });
  track.append(...copies);
  track.classList.add(`animate-marquee-${track.dataset.marquee}`);
}

renderDitherCovers();

const ACTIVE_CLASSES = ["border-zinc-600", "bg-zinc-800", "text-zinc-100"];
const INACTIVE_CLASSES = ["border-zinc-800", "text-zinc-400"];
const VIEW_STORAGE_KEY = "projects_view_mode";

const listWrap = document.querySelector("[data-projects-list-wrap]");
const carouselWrap = document.querySelector("[data-projects-carousel]");
const controls = document.querySelector("[data-projects-controls]");
const emptyState = document.querySelector("[data-projects-empty]");
const searchInput = document.querySelector("[data-projects-search]");
const viewToggle = document.querySelector("[data-view-toggle]");
const countElement = document.querySelector("[data-projects-count]");

if (listWrap && viewToggle) {
  const cards = [...listWrap.querySelectorAll("[data-project-card]")];
  const urlParams = new URLSearchParams(window.location.search);
  const foundTemplates = countElement
    ? JSON.parse(countElement.dataset.templates || "{}")
    : {};
  let query = "";
  let language = "all";
  let sortBy = "recent";
  let viewMode = "carousel";

  const urlView = urlParams.get("view");
  if (urlView === "carousel" || urlView === "list") {
    viewMode = urlView;
  } else {
    try {
      const stored = localStorage.getItem(VIEW_STORAGE_KEY);
      if (stored === "carousel" || stored === "list") viewMode = stored;
    } catch {}
  }

  function formatFound(count) {
    const category = new Intl.PluralRules(
      document.documentElement.lang || "en",
    ).select(count);
    const template = foundTemplates[category] || foundTemplates.other || "";
    return template.replace("{{count}}", String(count));
  }

  function syncUrl() {
    const params = new URLSearchParams();
    const rawQuery = searchInput ? searchInput.value.trim() : "";
    if (rawQuery) params.set("q", rawQuery);
    if (language !== "all") params.set("lang", language);
    if (sortBy !== "recent") params.set("sort", sortBy);
    const queryString = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${queryString ? `?${queryString}` : ""}${window.location.hash}`,
    );
  }

  function setPressed(button, active) {
    button.setAttribute("aria-pressed", String(active));
    button.classList.remove(...ACTIVE_CLASSES, ...INACTIVE_CLASSES);
    button.classList.add(...(active ? ACTIVE_CLASSES : INACTIVE_CLASSES));
  }

  function applyFilters() {
    let visibleCount = 0;
    for (const card of cards) {
      const matchesLanguage =
        language === "all" || card.dataset.language === language;
      const matchesQuery =
        !query || (card.dataset.search || "").includes(query);
      const visible = matchesLanguage && matchesQuery;
      card.classList.toggle("hidden", !visible);
      if (visible) visibleCount += 1;
    }
    if (emptyState) emptyState.classList.toggle("hidden", visibleCount !== 0);
    if (countElement) countElement.textContent = formatFound(visibleCount);
  }

  function sortCards(sortBy) {
    const sorted = [...cards].sort((a, b) => {
      if (sortBy === "stars") {
        return (
          Number(b.dataset.stars || 0) - Number(a.dataset.stars || 0) ||
          new Date(b.dataset.updated || 0) - new Date(a.dataset.updated || 0)
        );
      }
      if (sortBy === "name") {
        return (a.dataset.name || "").localeCompare(b.dataset.name || "");
      }
      return (
        new Date(b.dataset.updated || 0) - new Date(a.dataset.updated || 0)
      );
    });
    for (const card of sorted) listWrap.appendChild(card);
  }

  function restartViewAnimation(element) {
    if (!element) return;
    element.classList.remove("view-in");
    void element.offsetWidth;
    element.classList.add("view-in");
  }

  function applyView() {
    const isCarousel = viewMode === "carousel";
    listWrap.classList.toggle("hidden", isCarousel);
    listWrap.classList.toggle("grid", !isCarousel);
    carouselWrap?.classList.toggle("hidden", !isCarousel);
    controls?.classList.toggle("hidden", isCarousel);
    controls?.classList.toggle("flex", !isCarousel);
    restartViewAnimation(isCarousel ? carouselWrap : listWrap);

    viewToggle.querySelectorAll("[data-view-to-list]").forEach((element) => {
      element.classList.toggle("hidden", !isCarousel);
      element.classList.toggle("inline-flex", isCarousel);
    });
    viewToggle
      .querySelectorAll("[data-view-to-carousel]")
      .forEach((element) => {
        element.classList.toggle("hidden", isCarousel);
        element.classList.toggle("inline-flex", !isCarousel);
      });
  }

  searchInput?.addEventListener("input", () => {
    query = searchInput.value.trim().toLowerCase();
    applyFilters();
    syncUrl();
  });

  document.querySelectorAll("[data-sort]").forEach((button) => {
    button.addEventListener("click", () => {
      sortBy = button.dataset.sort || "recent";
      document
        .querySelectorAll("[data-sort]")
        .forEach((entry) => setPressed(entry, entry === button));
      sortCards(sortBy);
      syncUrl();
    });
  });

  document.querySelectorAll("[data-language-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      language = button.dataset.languageFilter || "all";
      document
        .querySelectorAll("[data-language-filter]")
        .forEach((entry) => setPressed(entry, entry === button));
      applyFilters();
      syncUrl();
    });
  });

  document.querySelectorAll("[data-clear-filters]").forEach((button) => {
    button.addEventListener("click", () => {
      query = "";
      if (searchInput) searchInput.value = "";
      language = "all";
      document
        .querySelectorAll("[data-language-filter]")
        .forEach((entry) =>
          setPressed(entry, entry.dataset.languageFilter === "all"),
        );
      applyFilters();
      syncUrl();
    });
  });

  viewToggle.addEventListener("click", () => {
    viewMode = viewMode === "carousel" ? "list" : "carousel";
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, viewMode);
    } catch {}
    applyView();
    syncUrl();
  });

  const initialQuery = urlParams.get("q");
  if (initialQuery && searchInput) {
    searchInput.value = initialQuery;
    query = initialQuery.trim().toLowerCase();
  }

  const initialLanguage = urlParams.get("lang");
  if (initialLanguage) {
    const languageButton = [
      ...document.querySelectorAll("[data-language-filter]"),
    ].find((entry) => entry.dataset.languageFilter === initialLanguage);
    if (languageButton) {
      language = initialLanguage;
      document
        .querySelectorAll("[data-language-filter]")
        .forEach((entry) => setPressed(entry, entry === languageButton));
    }
  }

  const initialSort = urlParams.get("sort");
  if (
    initialSort === "recent" ||
    initialSort === "stars" ||
    initialSort === "name"
  ) {
    sortBy = initialSort;
    document
      .querySelectorAll("[data-sort]")
      .forEach((entry) => setPressed(entry, entry.dataset.sort === sortBy));
    sortCards(sortBy);
  }

  applyFilters();
  applyView();
  syncUrl();
}
