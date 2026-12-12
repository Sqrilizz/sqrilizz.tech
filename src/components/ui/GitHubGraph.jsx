import { useState, useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";
import { useTranslation } from "react-i18next";

const USERNAME = "Sqrilizz";
const ROWS = 7;

function timeAgo(dateStr, locale) {
  const diff = Date.now() - new Date(dateStr).getTime();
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

export default function GitHubGraph({ commits }) {
  const { t, i18n } = useTranslation();
  const reduceMotion = useReducedMotion();
  const [weeks, setWeeks] = useState([]);
  const [snake, setSnake] = useState([]);
  const [loading, setLoading] = useState(true);
  const [totalContributions, setTotalContributions] = useState(0);
  const [weekContributions, setWeekContributions] = useState(0);
  const [topRepo, setTopRepo] = useState(null);
  const [tooltip, setTooltip] = useState(null);
  const snakeIntervalRef = useRef(null);
  const snakeTimeoutRef = useRef(null);

  useEffect(() => {
    fetch(`https://github-contributions-api.jogruber.de/v4/${USERNAME}?y=last`)
      .then((r) => r.json())
      .then((data) => {
        const contributions = data.contributions || [];
        const grid = [];
        let weekArr = [];
        let total = 0;
        let thisWeek = 0;
        const now = new Date();
        const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

        contributions.forEach((day) => {
          total += day.count;
          if (new Date(day.date) >= weekAgo) thisWeek += day.count;
          weekArr.push({ count: day.count, date: day.date });
          if (weekArr.length === ROWS) {
            grid.push(weekArr);
            weekArr = [];
          }
        });
        if (weekArr.length > 0) {
          while (weekArr.length < ROWS) weekArr.push({ count: 0, date: "" });
          grid.push(weekArr);
        }

        setTotalContributions(total);
        setWeekContributions(thisWeek);

        const last20 = grid.slice(-20);
        setWeeks(last20);
        setLoading(false);

        if (!reduceMotion) startSnake(last20);
      })
      .catch(() => setLoading(false));

    fetch(`https://api.github.com/users/${USERNAME}/repos?sort=stars&per_page=1`)
      .then((r) => r.json())
      .then((repos) => {
        if (Array.isArray(repos) && repos.length > 0) setTopRepo(repos[0]);
      })
      .catch(() => {});

    return () => stopSnake();
    // Runs once on mount: the snake is started from the fetched grid.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopSnake = () => {
    if (snakeIntervalRef.current) {
      clearInterval(snakeIntervalRef.current);
      snakeIntervalRef.current = null;
    }
    if (snakeTimeoutRef.current) {
      clearTimeout(snakeTimeoutRef.current);
      snakeTimeoutRef.current = null;
    }
  };

  const startSnake = (grid) => {
    stopSnake();
    if (!grid.length) return;

    const cols = grid.length;
    let pos = { x: 0, y: Math.floor(ROWS / 2) };
    let dir = { x: 1, y: 0 };
    let path = [{ ...pos }];
    let steps = 0;

    const visited = new Set();
    const key = (x, y) => `${x},${y}`;

    const isValid = (x, y) => x >= 0 && x < cols && y >= 0 && y < ROWS;
    const totalCells = cols * ROWS;

    const tick = () => {
      const dirs = [
        { x: dir.x, y: dir.y },
        { x: -dir.y, y: dir.x },
        { x: dir.y, y: -dir.x },
      ];

      let moved = false;
      for (const d of dirs) {
        const nx = pos.x + d.x;
        const ny = pos.y + d.y;
        if (isValid(nx, ny) && !visited.has(key(nx, ny))) {
          dir = d;
          pos = { x: nx, y: ny };
          moved = true;
          break;
        }
      }

      if (!moved) {
        for (const d of dirs) {
          const nx = pos.x + d.x;
          const ny = pos.y + d.y;
          if (isValid(nx, ny)) {
            dir = d;
            pos = { x: nx, y: ny };
            moved = true;
            break;
          }
        }
      }

      if (!moved) {
        stopSnake();
        setSnake([]);
        snakeTimeoutRef.current = setTimeout(() => startSnake(grid), 2000);
        return;
      }

      visited.add(key(pos.x, pos.y));
      steps++;

      path = [...path, { ...pos }].slice(-6);
      setSnake([...path]);

      if (steps >= totalCells) {
        stopSnake();
        setSnake([]);
        snakeTimeoutRef.current = setTimeout(() => startSnake(grid), 2000);
      }
    };

    snakeIntervalRef.current = setInterval(tick, 120);
  };

  const getColor = (count) => {
    if (count === 0) return "bg-zinc-800/60";
    if (count <= 2) return "bg-emerald-900/60";
    if (count <= 5) return "bg-emerald-700/70";
    if (count <= 10) return "bg-emerald-500/70";
    return "bg-emerald-400/80";
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return "";
    const d = new Date(dateStr + "T00:00:00");
    return d.toLocaleDateString(i18n.language, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  const isSnakeCell = (col, row) => {
    return snake.some((s) => s.x === col && s.y === row);
  };

  const getSnakeIndex = (col, row) => {
    return snake.findIndex((s) => s.x === col && s.y === row);
  };

  if (loading && weeks.length === 0) {
    return (
      <div
        aria-busy="true"
        aria-label={t("loading")}
        className="mt-2 h-28 w-full animate-pulse rounded-xl border border-zinc-900 bg-zinc-900/30"
      />
    );
  }

  return (
    <div className="mt-2 w-full">
      <div className="flex items-center gap-4 mb-2 text-[11px] flex-wrap">
        <span className="text-zinc-500">
          <span className="text-white font-medium">
            {totalContributions.toLocaleString()}
          </span>{" "}
          {t("contribution", { count: totalContributions })}
        </span>
        <span className="text-zinc-500">
          <span className="text-emerald-400 font-medium">
            {weekContributions}
          </span>{" "}
          {t("contribution", { count: weekContributions })} {t("thisWeek")}
        </span>
        {topRepo && (
          <a
            href={topRepo.html_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-zinc-500 hover:text-zinc-300 transition-colors"
          >
            {t("topRepo")}:{" "}
            <span className="text-emerald-400 font-medium">{topRepo.name}</span>{" "}
            ★{topRepo.stargazers_count}
          </a>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-4 items-start">
        <div className="flex gap-[3px] flex-shrink-0 overflow-x-auto max-w-full pb-1">
          {weeks.map((week, col) => (
            <div key={col} className="flex flex-col gap-[3px]">
              {week.map((cell, row) => {
                const isSnake = isSnakeCell(col, row);
                const snakeIdx = getSnakeIndex(col, row);
                const isHead = snakeIdx === snake.length - 1;

                return (
                  <div
                    key={row}
                    onMouseEnter={(e) =>
                      cell.date &&
                      setTooltip({
                        count: cell.count,
                        date: cell.date,
                        x: e.clientX,
                        y: e.clientY,
                      })
                    }
                    onMouseLeave={() => setTooltip(null)}
                    onMouseMove={(e) =>
                      setTooltip((prev) =>
                        prev ? { ...prev, x: e.clientX, y: e.clientY } : null,
                      )
                    }
                    className={`h-[14px] w-[14px] rounded-[2px] transition-colors duration-150 cursor-pointer ${
                      isSnake
                        ? isHead
                          ? "bg-white shadow-[0_0_0_2px_rgba(255,255,255,0.28)]"
                          : "bg-emerald-400"
                        : getColor(cell.count)
                    }`}
                  />
                );
              })}
            </div>
          ))}
        </div>

        <div className="space-y-1.5 min-w-0 flex-1 pt-0.5 w-full">
          {commits.slice(0, 4).map((c, i) => (
            <div key={i} className="flex items-center gap-2 text-[11px]">
              <span className="text-zinc-600 w-3 text-center flex-shrink-0">
                ⬆
              </span>
              <span className="text-zinc-300 truncate max-w-[200px] sm:max-w-[240px]">
                {c.message}
              </span>
              <a
                href={c.url || `https://github.com/${USERNAME}/${c.repo}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-zinc-500 hover:text-emerald-400 transition-colors flex-shrink-0"
              >
                · {c.repo}
              </a>
              <span className="text-zinc-600 ml-auto flex-shrink-0">
                {timeAgo(c.date, i18n.language)}
              </span>
            </div>
          ))}
        </div>
      </div>

      {tooltip && (
        <div
          className="fixed z-50 px-3 py-1.5 rounded-md bg-zinc-900 border border-zinc-700/50 text-xs shadow-xl pointer-events-none"
          style={{
            left: tooltip.x + 12,
            top: tooltip.y - 28,
          }}
        >
          <span className="text-white font-medium">{tooltip.count}</span>
          <span className="text-zinc-400">
            {" "}
            {t("contribution", { count: tooltip.count })} ·{" "}
          </span>
          <span className="text-zinc-300">{formatDate(tooltip.date)}</span>
        </div>
      )}
    </div>
  );
}
