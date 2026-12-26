const SNAKE_INTERVAL_MS = 120;
const SNAKE_RESTART_MS = 2000;
const TAIL_LENGTH = 6;
const TOOLTIP_GAP = 10;
const TOOLTIP_EDGE_GAP = 8;
const TOOLTIP_ARROW_EDGE = 14;
const COMMIT_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

const container = document.querySelector("[data-github-graph]");

function timeAgo(dateString, locale) {
  const diff = Date.now() - new Date(dateString).getTime();
  const minutes = Math.floor(diff / 60000);
  const formatter = new Intl.RelativeTimeFormat(locale, {
    numeric: "auto",
    style: "narrow",
  });

  if (minutes < 1) return formatter.format(0, "second");
  if (minutes < 60) return formatter.format(-minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return formatter.format(-hours, "hour");
  return formatter.format(-Math.floor(hours / 24), "day");
}

function createCommitRow(commit, locale) {
  const row = document.createElement("div");
  row.className = "flex items-center gap-2 text-[11px]";
  row.dataset.commitItem = "";

  const icon = document.createElement("span");
  icon.className = "text-zinc-600 w-3 text-center flex-shrink-0";
  icon.textContent = "⬆";

  const message = document.createElement("span");
  message.className = "text-zinc-300 truncate max-w-[200px] sm:max-w-[240px]";
  message.textContent = commit.message;

  const repoLink = document.createElement("a");
  repoLink.href = commit.url;
  repoLink.target = "_blank";
  repoLink.rel = "noopener noreferrer";
  repoLink.className =
    "text-zinc-500 hover:text-emerald-400 transition-colors flex-shrink-0";
  repoLink.textContent = `· ${commit.repo}`;

  const date = document.createElement("span");
  date.className = "text-zinc-600 ml-auto flex-shrink-0";
  date.textContent = timeAgo(commit.date, locale);

  row.append(icon, message, repoLink, date);
  return row;
}

function getMostActiveRepository(commits) {
  const repositories = new Map();

  commits.forEach((commit) => {
    const timestamp = Date.parse(commit.date);
    if (!commit.repoFullName || !Number.isFinite(timestamp)) return;

    const repository = repositories.get(commit.repoFullName);
    if (repository) {
      repository.count += 1;
      repository.latestTimestamp = Math.max(
        repository.latestTimestamp,
        timestamp,
      );
      return;
    }

    repositories.set(commit.repoFullName, {
      count: 1,
      latestTimestamp: timestamp,
    });
  });

  return (
    [...repositories.entries()].sort(
      ([, first], [, second]) =>
        second.count - first.count ||
        second.latestTimestamp - first.latestTimestamp,
    )[0]?.[0]?.toLowerCase() || null
  );
}

function updateNowBuilding(commits) {
  const cards = document.querySelectorAll("[data-project-repository]");
  const displayedRepositories = new Set(
    [...cards]
      .map((card) => card.dataset.projectRepository?.toLowerCase())
      .filter(Boolean),
  );
  const activeRepository = getMostActiveRepository(
    commits.filter((commit) =>
      displayedRepositories.has(commit.repoFullName.toLowerCase()),
    ),
  );

  cards.forEach((card) => {
    const isActive =
      card.dataset.projectRepository?.toLowerCase() === activeRepository;
    const isCarouselCard = card.dataset.projectVariant === "card";
    const idleClasses = isCarouselCard
      ? ["border-zinc-800/70", "bg-zinc-900/40"]
      : ["border-zinc-800/60", "bg-zinc-900/30"];

    card.classList.toggle("border-emerald-500/60", isActive);
    card.classList.toggle("bg-emerald-950/20", isActive);
    idleClasses.forEach((className) =>
      card.classList.toggle(className, !isActive),
    );
    card
      .querySelector("[data-now-building-badge]")
      ?.classList.toggle("hidden", !isActive);
  });
}

function validCommit(commit) {
  if (
    typeof commit?.message !== "string" ||
    typeof commit?.repo !== "string" ||
    typeof commit?.repoFullName !== "string" ||
    typeof commit?.date !== "string" ||
    !/^[\w.-]+\/[\w.-]+$/.test(commit.repoFullName) ||
    !Number.isFinite(Date.parse(commit.date))
  ) {
    return false;
  }

  try {
    const url = new URL(commit.url);
    return url.protocol === "https:" && url.hostname === "github.com";
  } catch {
    return false;
  }
}

async function refreshCommits() {
  try {
    const response = await fetch("/api/github-commits", {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const payload = await response.json();
    if (!Array.isArray(payload)) {
      throw new Error("Invalid recent commits response");
    }

    const commits = payload.filter(validCommit);
    if (commits.length === 0) return;

    const feed = container.querySelector("[data-commit-feed]");
    if (feed) {
      feed.replaceChildren(
        ...commits
          .slice(0, 4)
          .map((commit) => createCommitRow(commit, container.dataset.lang)),
      );
    }
    updateNowBuilding(commits);
  } catch (error) {
    console.warn(`[github] recent commits refresh failed: ${error.message}`);
  }
}

function contributionLabel(graphElement, count) {
  const lang = graphElement.dataset.lang || "en";
  const category = new Intl.PluralRules(lang).select(count);
  const labels = {
    one: graphElement.dataset.labelOne,
    few: graphElement.dataset.labelFew,
    many: graphElement.dataset.labelMany,
    other: graphElement.dataset.labelOther,
  };
  return labels[category] || labels.other || "";
}

function formatTooltipDate(graphElement, dateStr) {
  if (!dateStr) return "";
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString(
    graphElement.dataset.lang || "en",
    { month: "short", day: "numeric", year: "numeric" },
  );
}

function levelColor(count) {
  if (count === 0) return "#52525b";
  if (count <= 2) return "#14532d";
  if (count <= 5) return "#047857";
  if (count <= 10) return "#10b981";
  return "#34d399";
}

function initTooltip(graphElement) {
  const tooltip = graphElement.querySelector("[data-graph-tooltip]");
  if (!tooltip) return;

  document.body.appendChild(tooltip);

  let anchoredCell = null;

  function positionTooltip(cell) {
    const rect = cell.getBoundingClientRect();
    const tooltipWidth = tooltip.offsetWidth;
    const tooltipHeight = tooltip.offsetHeight;
    const centerX = rect.left + rect.width / 2;

    const left = Math.max(
      TOOLTIP_EDGE_GAP,
      Math.min(
        centerX - tooltipWidth / 2,
        window.innerWidth - tooltipWidth - TOOLTIP_EDGE_GAP,
      ),
    );
    let top = rect.top - tooltipHeight - TOOLTIP_GAP;
    const below = top < TOOLTIP_EDGE_GAP;
    if (below) top = rect.bottom + TOOLTIP_GAP;

    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
    tooltip.style.setProperty(
      "--tip-arrow-left",
      `${Math.max(
        TOOLTIP_ARROW_EDGE,
        Math.min(centerX - left, tooltipWidth - TOOLTIP_ARROW_EDGE),
      )}px`,
    );
    tooltip.classList.toggle("tip-below", below);
  }

  graphElement.addEventListener("mousemove", (event) => {
    const cell = event.target.closest?.("[data-tip-count]");
    if (!cell) {
      tooltip.classList.add("hidden");
      anchoredCell = null;
      return;
    }
    if (cell === anchoredCell) return;

    anchoredCell = cell;
    const count = Number(cell.dataset.tipCount || 0);
    tooltip.innerHTML =
      '<span class="flex items-center gap-2">' +
      `<span class="inline-block h-2 w-2 shrink-0 rounded-full" style="background:${levelColor(count)}"></span>` +
      `<span><span class="font-semibold text-white">${count} ${contributionLabel(graphElement, count)}</span>` +
      `<span class="text-zinc-400"> · ${formatTooltipDate(graphElement, cell.dataset.tipDate || "")}</span></span>` +
      "</span>";
    tooltip.classList.remove("hidden");
    positionTooltip(cell);
  });

  graphElement.addEventListener("mouseleave", () => {
    tooltip.classList.add("hidden");
    anchoredCell = null;
  });
}

function collectCells(gridElement) {
  const cells = new Map();
  let cols = 0;
  let rows = 0;
  gridElement.querySelectorAll("[data-snake-cell]").forEach((cell) => {
    const col = Number(cell.dataset.col || 0);
    const row = Number(cell.dataset.row || 0);
    cells.set(`${col},${row}`, cell);
    cols = Math.max(cols, col + 1);
    rows = Math.max(rows, row + 1);
  });
  return { cells, cols, rows };
}

function buildSnakePath(cols, rows) {
  let pos = { x: 0, y: Math.floor(rows / 2) };
  let dir = { x: 1, y: 0 };
  const path = [{ ...pos }];
  const visited = new Set([`${pos.x},${pos.y}`]);
  const totalCells = cols * rows;

  for (let step = 0; step < totalCells; step += 1) {
    const dirs = [
      { x: dir.x, y: dir.y },
      { x: -dir.y, y: dir.x },
      { x: dir.y, y: -dir.x },
      { x: -dir.x, y: -dir.y },
    ];

    let moved = false;
    for (const candidateDir of dirs) {
      const nx = pos.x + candidateDir.x;
      const ny = pos.y + candidateDir.y;
      if (
        nx >= 0 &&
        nx < cols &&
        ny >= 0 &&
        ny < rows &&
        !visited.has(`${nx},${ny}`)
      ) {
        dir = candidateDir;
        pos = { x: nx, y: ny };
        moved = true;
        break;
      }
    }

    if (!moved) break;
    visited.add(`${pos.x},${pos.y}`);
    path.push({ ...pos });
  }

  return path;
}

function createSnake(graphElement) {
  const reduceMotion = window.matchMedia?.(
    "(prefers-reduced-motion: reduce)",
  )?.matches;

  let cells = new Map();
  let path = [];
  let intervalId = null;
  let restartTimeoutId = null;
  let stepIndex = 0;
  let running = false;
  let visible = false;

  function clearPaint() {
    cells.forEach((cell) => {
      cell.style.backgroundColor = "";
      cell.style.boxShadow = "";
    });
  }

  function paint() {
    clearPaint();
    const tailStart = Math.max(0, stepIndex - (TAIL_LENGTH - 1));
    for (let i = tailStart; i <= stepIndex; i += 1) {
      const point = path[i];
      if (!point) continue;
      const cell = cells.get(`${point.x},${point.y}`);
      if (!cell) continue;
      if (i === stepIndex) {
        cell.style.backgroundColor = "#ffffff";
        cell.style.boxShadow = "0 0 0 2px rgba(255,255,255,0.28)";
      } else {
        cell.style.backgroundColor = "#34d399";
      }
    }
  }

  function stop() {
    running = false;
    if (intervalId) window.clearInterval(intervalId);
    if (restartTimeoutId) window.clearTimeout(restartTimeoutId);
    intervalId = null;
    restartTimeoutId = null;
    clearPaint();
  }

  function start() {
    if (running || !visible || document.hidden || reduceMotion) return;
    if (path.length < 2) return;
    running = true;
    if (stepIndex >= path.length) stepIndex = 0;
    paint();
    intervalId = window.setInterval(tick, SNAKE_INTERVAL_MS);
  }

  function tick() {
    stepIndex += 1;
    if (stepIndex >= path.length) {
      stop();
      if (visible && !document.hidden) {
        restartTimeoutId = window.setTimeout(start, SNAKE_RESTART_MS);
      }
      return;
    }
    paint();
  }

  function setCells(nextCells, cols, rows) {
    stop();
    cells = nextCells;
    path = reduceMotion ? [] : buildSnakePath(cols, rows);
    stepIndex = 0;
    start();
  }

  if (!reduceMotion) {
    const observer = new IntersectionObserver(
      (entries) => {
        visible = entries[0].isIntersecting;
        if (visible) {
          start();
        } else {
          stop();
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(graphElement);

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        stop();
      } else if (visible) {
        start();
      }
    });
  }

  return { setCells };
}

function initGraph(graphElement) {
  initTooltip(graphElement);

  const gridElement = graphElement.querySelector("[data-graph-grid]");
  if (!gridElement) return;

  const snake = createSnake(graphElement);
  const initial = collectCells(gridElement);
  snake.setCells(initial.cells, initial.cols, initial.rows);

}

if (container) {
  initGraph(container);
  void refreshCommits();
  window.setInterval(() => {
    if (!document.hidden) void refreshCommits();
  }, COMMIT_REFRESH_INTERVAL_MS);
}
