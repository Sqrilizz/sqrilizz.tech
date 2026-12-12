import { useCallback, useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { SiGithub, SiModrinth } from "react-icons/si";
import {
  Box,
  Code,
  Download,
  ExternalLink,
  LayoutList,
  Rows3,
  Star,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { fetchAllProjects, formatNumber } from "../../config/projects";

const langColors = {
  JavaScript: "#f1e05a",
  TypeScript: "#3178c6",
  Python: "#3572A5",
  Java: "#b07219",
  Rust: "#dea584",
  HTML: "#e34c26",
  CSS: "#563d7c",
  Kotlin: "#A97BFF",
  Shell: "#89e051",
};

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
    )[0]?.[0] || null
  );
}

function ProjectCard({ project, decorative = false }) {
  const { t } = useTranslation();

  return (
    <a
      href={project.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-hidden={decorative || undefined}
      tabIndex={decorative ? -1 : undefined}
      className={`group flex-shrink-0 w-72 rounded-xl border p-4 transition-colors duration-200 hover:border-zinc-700 hover:bg-zinc-900/60 focus-visible:border-zinc-500 ${
        project.isNowBuilding
          ? "border-emerald-500/60 bg-emerald-950/20"
          : "border-zinc-800/70 bg-zinc-900/40"
      }`}
    >
      <div className="flex items-center gap-3 mb-2">
        <img
          src={project.logo}
          alt=""
          width="32"
          height="32"
          loading="lazy"
          decoding="async"
          className="w-8 h-8 rounded-lg flex-shrink-0 bg-zinc-800"
          onError={(e) => {
            e.target.src = "https://github.com/Sqrilizz.png";
          }}
        />
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="truncate text-sm font-medium text-zinc-100 transition-colors group-hover:text-white">
              {project.title}
            </h3>
            {project.isNowBuilding && (
              <span className="flex-shrink-0 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-wide text-emerald-300">
                {t("nowBuilding")}
              </span>
            )}
          </div>
          {project.language && (
            <span className="flex items-center gap-1.5 text-[11px] text-zinc-400 font-mono">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{
                  backgroundColor: langColors[project.language] || "#666",
                }}
              />
              {project.language}
            </span>
          )}
        </div>
      </div>
      <p className="text-zinc-400 text-[13px] leading-relaxed line-clamp-2 mb-3">
        {project.description}
      </p>
      <div className="flex items-center gap-3 text-xs text-zinc-400 font-mono">
        {project.stars > 0 && (
          <span className="flex items-center gap-1">
            <Star size={10} className="text-amber-400/80" />{" "}
            {formatNumber(project.stars)}
          </span>
        )}
        {project.downloads > 0 && (
          <span className="flex items-center gap-1">
            <Download size={9} /> {formatNumber(project.downloads)}
          </span>
        )}
        <div className="flex items-center gap-1.5 ml-auto">
          {project.source === "github" && (
            <SiGithub
              className="text-zinc-600 group-hover:text-zinc-400 transition-colors"
              size={13}
            />
          )}
          {project.hasModrinth && (
            <SiModrinth
              className="text-zinc-600 group-hover:text-emerald-400 transition-colors"
              size={13}
            />
          )}
        </div>
      </div>
    </a>
  );
}

function ProjectListItem({ project }) {
  const { t } = useTranslation();

  return (
    <a
      href={project.url}
      target="_blank"
      rel="noopener noreferrer"
      className={`group block rounded-xl border p-4 transition-colors duration-200 hover:border-zinc-700/80 hover:bg-zinc-900/50 ${
        project.isNowBuilding
          ? "border-emerald-500/60 bg-emerald-950/20"
          : "border-zinc-800/60 bg-zinc-900/30"
      }`}
    >
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={project.logo}
            alt=""
            width="32"
            height="32"
            loading="lazy"
            decoding="async"
            className="w-8 h-8 rounded-lg flex-shrink-0 bg-zinc-800"
            onError={(e) => {
              e.target.src = "https://github.com/Sqrilizz.png";
            }}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="truncate text-sm font-medium text-zinc-100 transition-colors group-hover:text-white">
                {project.title}
              </h3>
              {project.isNowBuilding && (
                <span className="flex-shrink-0 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-wide text-emerald-300">
                  {t("nowBuilding")}
                </span>
              )}
            </div>
            {project.language && (
              <span className="flex items-center gap-1.5 text-[11px] text-zinc-400 font-mono">
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{
                    backgroundColor: langColors[project.language] || "#666",
                  }}
                />
                {project.language}
              </span>
            )}
          </div>
        </div>
        <ExternalLink
          size={13}
          className="text-zinc-600 group-hover:text-zinc-400 transition-colors flex-shrink-0 mt-1"
        />
      </div>

      <p className="text-zinc-400 text-[13px] leading-relaxed line-clamp-2 mb-3">
        {project.description}
      </p>

      <div className="flex items-center justify-between gap-3 pt-2 border-t border-zinc-800/40 text-xs text-zinc-400 font-mono">
        <div className="flex items-center gap-3">
          {project.stars > 0 && (
            <span className="flex items-center gap-1">
              <Star size={10} className="text-amber-400/80" />{" "}
              {formatNumber(project.stars)}
            </span>
          )}
          {project.downloads > 0 && (
            <span className="flex items-center gap-1">
              <Download size={9} /> {formatNumber(project.downloads)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {project.source === "github" && (
            <SiGithub
              className="text-zinc-600 group-hover:text-zinc-400 transition-colors"
              size={13}
            />
          )}
          {project.hasModrinth && (
            <SiModrinth
              className="text-zinc-600 group-hover:text-emerald-400 transition-colors"
              size={13}
            />
          )}
        </div>
      </div>
    </a>
  );
}

function MarqueeRow({ items, direction }) {
  const doubled = [...items, ...items];
  const animDir = direction === "left" ? "marquee-left" : "marquee-right";

  return (
    <div className="overflow-hidden mb-3 [mask-image:linear-gradient(to_right,transparent,black_5%,black_95%,transparent)] w-full">
      <div
        className={`flex w-max gap-3 animate-${animDir} hover:[animation-play-state:paused] focus-within:[animation-play-state:paused]`}
      >
        {doubled.map((project, index) => (
          <ProjectCard
            key={project.title + index}
            project={project}
            decorative={index >= items.length}
          />
        ))}
      </div>
    </div>
  );
}

export default function ProjectsSection({ commits }) {
  const { t } = useTranslation();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState("all");
  const [sortBy, setSortBy] = useState("recent");
  const [viewMode, setViewMode] = useState(() => {
    try {
      const stored = localStorage.getItem("projects_view_mode");
      if (stored === "carousel" || stored === "list") return stored;
    } catch {}
    return "list";
  });

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setLoadError(false);

    try {
      const data = await fetchAllProjects();
      setProjects(data);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const handleToggleView = () => {
    const next = viewMode === "carousel" ? "list" : "carousel";
    setViewMode(next);
    try {
      localStorage.setItem("projects_view_mode", next);
    } catch {}
  };

  const projectRepositories = new Set(
    projects
      .filter((project) => project.source === "github")
      .map((project) => `${project.owner}/${project.title}`.toLowerCase()),
  );
  const activeRepository = getMostActiveRepository(
    commits.filter(
      (commit) =>
        typeof commit.repoFullName === "string" &&
        projectRepositories.has(commit.repoFullName.toLowerCase()),
    ),
  )?.toLowerCase();
  const displayProjects = projects.map((project) => ({
    ...project,
    isNowBuilding:
      project.source === "github" &&
      `${project.owner}/${project.title}`.toLowerCase() === activeRepository,
  }));
  const search = query.trim().toLowerCase();
  const matchesFilters = (project) => {
    if (language !== "all" && project.language !== language) return false;
    if (!search) return true;
    const haystack = [
      project.title,
      project.description,
      project.language,
      ...(project.topics || []),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(search);
  };

  const visibleProjects = displayProjects
    .filter(matchesFilters)
    .sort((a, b) => {
      if (sortBy === "stars") {
        return (
          (b.stars || 0) - (a.stars || 0) ||
          new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)
        );
      }
      if (sortBy === "name") {
        return a.title.localeCompare(b.title);
      }
      return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
    });

  const languages = [...new Set(projects.map((p) => p.language).filter(Boolean))]
    .map((name) => ({
      name,
      count: projects.filter((p) => p.language === name).length,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)
    .map((entry) => entry.name);

  const showcase = [...displayProjects]
    .sort((a, b) => {
      const score = (project) =>
        (project.isNowBuilding ? 1_000_000 : 0) +
        (project.stars || 0) * 100 +
        (project.downloads || 0) / 100 +
        new Date(project.updatedAt || 0).getTime() / 1e10;
      return score(b) - score(a);
    })
    .slice(0, 12);

  const mid = Math.ceil(showcase.length / 2);
  const row1 = showcase.slice(0, mid);
  const row2 = showcase.slice(mid);

  const totalStars = projects.reduce((sum, p) => sum + (p.stars || 0), 0);
  const totalDownloads = projects.reduce(
    (sum, p) => sum + (p.downloads || 0),
    0,
  );

  const stats = [
    { icon: Code, label: t("repos"), value: projects.length },
    { icon: Star, label: t("stars"), value: totalStars },
    { icon: Download, label: t("downloads"), value: totalDownloads },
    {
      icon: Box,
      label: t("languages"),
      value: [...new Set(projects.map((p) => p.language).filter(Boolean))]
        .length,
    },
  ];

  return (
    <section id="projects" className="py-20 px-6">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <motion.h2
            className="text-[26px] font-semibold tracking-[-0.01em] text-white"
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.5 }}
          >
            {t("projectsTitle")}
          </motion.h2>

          {!loading && (
            <button
              type="button"
              onClick={handleToggleView}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-zinc-800/80 bg-zinc-900/60 px-3 py-2 font-mono text-xs text-zinc-400 transition-colors hover:border-zinc-700 hover:bg-zinc-800/60 hover:text-white cursor-pointer select-none"
            >
              {viewMode === "carousel" ? (
                <>
                  <LayoutList size={13} className="text-zinc-400" />
                  <span>{t("projectsViewList")}</span>
                </>
              ) : (
                <>
                  <Rows3 size={13} className="text-zinc-400" />
                  <span>{t("projectsViewCarousel")}</span>
                </>
              )}
            </button>
          )}
        </div>

        {loading ? (
          <div aria-busy="true" aria-label={t("loading")} className="space-y-3">
            <span className="sr-only">{t("loading")}</span>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {Array.from({ length: 4 }, (_, index) => (
                <div
                  key={index}
                  className="h-20 animate-pulse rounded-xl border border-zinc-900 bg-zinc-900/40"
                />
              ))}
            </div>
            <div className="h-40 animate-pulse rounded-xl border border-zinc-900 bg-zinc-900/30" />
          </div>
        ) : loadError ? (
          <div
            role="alert"
            className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5"
          >
            <p className="text-sm text-zinc-400">{t("projectsUnavailable")}</p>
            <button
              type="button"
              onClick={loadProjects}
              className="mt-4 inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-200 transition-colors hover:bg-zinc-800"
            >
              {t("projectsRetry")}
            </button>
          </div>
        ) : projects.length === 0 ? (
          <p className="text-sm text-zinc-400">{t("noProjectsMatch")}</p>
        ) : (
          <>
            <motion.div
              className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-10"
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.4 }}
            >
              {stats.map((s, i) => (
                <div
                  key={i}
                  className="rounded-xl bg-zinc-900/40 border border-zinc-800/70 px-4 py-3 flex items-center gap-3"
                >
                  <s.icon className="text-zinc-600" size={14} />
                  <div>
                    <p className="text-white text-lg font-semibold leading-tight tabular-nums">
                      {formatNumber(s.value)}
                    </p>
                    <p className="text-zinc-400 text-[11px]">{s.label}</p>
                  </div>
                </div>
              ))}
            </motion.div>

            {viewMode === "list" && (
              <div className="mb-4 flex flex-col gap-2.5">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={t("projectsSearch")}
                    aria-label={t("projectsSearch")}
                    className="h-10 w-full rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 font-mono text-xs text-zinc-200 placeholder:text-zinc-500 transition-colors focus:border-zinc-600 focus:outline-none sm:max-w-[200px]"
                  />

                  <div className="flex items-center gap-1.5 sm:ml-auto">
                    <span className="font-mono text-[11px] text-zinc-500">
                      {t("projectsSort")}
                    </span>
                    {[
                      ["recent", t("projectsSortRecent")],
                      ["stars", t("projectsSortStars")],
                      ["name", t("projectsSortName")],
                    ].map(([value, label]) => {
                      const active = sortBy === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setSortBy(value)}
                          aria-pressed={active}
                          className={`cursor-pointer rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                            active
                              ? "border-zinc-600 bg-zinc-800 text-zinc-100"
                              : "border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {["all", ...languages].map((item) => {
                    const active = language === item;
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setLanguage(item)}
                        aria-pressed={active}
                        className={`cursor-pointer rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                          active
                            ? "border-zinc-600 bg-zinc-800 text-zinc-100"
                            : "border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                        }`}
                      >
                        {item === "all" ? t("projectsFilterAll") : item}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <AnimatePresence mode="wait">
              {viewMode === "carousel" ? (
                <motion.div
                  key="carousel"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.25 }}
                >
                  <MarqueeRow items={row1} direction="left" />
                  <MarqueeRow items={row2} direction="right" />
                </motion.div>
              ) : (
                <motion.div
                  key="list"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.25 }}
                  className="grid grid-cols-1 md:grid-cols-2 gap-3"
                >
                  {visibleProjects.map((project) => (
                    <ProjectListItem key={project.title} project={project} />
                  ))}
                  {visibleProjects.length === 0 && (
                    <div className="md:col-span-2 rounded-xl border border-zinc-800/70 bg-zinc-900/40 px-4 py-6 text-center">
                      <p className="text-sm text-zinc-400">
                        {t("noProjectsMatch")}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setQuery("");
                          setLanguage("all");
                        }}
                        className="mt-3 cursor-pointer rounded-lg border border-zinc-700 px-3 py-1.5 font-mono text-[11px] text-zinc-200 transition-colors hover:bg-zinc-800"
                      >
                        {t("projectsClearFilters")}
                      </button>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}
      </div>
    </section>
  );
}
