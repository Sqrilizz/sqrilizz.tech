export const PROJECTS_CONFIG = {
  githubUsername: "Sqrilizz",
  modrinthUsername: "Sqrilizz",
  excludeRepos: ["Sqrilizz", "sqrilizz", "ZovNew"],
};

const STATIC_GITHUB_FALLBACK = [
  {
    title: "lorgarctl",
    description:
      "Linux daemon, CLI controller & DKMS kernel driver for LORGAR MSA10W gaming mouse (native UPower battery, DPI, RGB, profile switching).",
    url: "https://github.com/Sqrilizz/lorgarctl",
    stars: 0,
    language: "Rust",
    topics: ["linux", "rust", "kernel-module", "dkms"],
    owner: "Sqrilizz",
    logo: "https://github.com/Sqrilizz.png",
    updatedAt: "2026-11-12T14:19:52Z",
    source: "github",
  },
  {
    title: "ffind",
    description:
      "High-performance multi-threaded file finder for Linux written in Rust.",
    url: "https://github.com/Sqrilizz/ffind",
    stars: 0,
    language: "Rust",
    topics: ["rust", "cli", "linux"],
    owner: "Sqrilizz",
    logo: "https://github.com/Sqrilizz.png",
    updatedAt: "2026-11-15T21:46:09Z",
    source: "github",
  },
  {
    title: "Client",
    description: "A Minecraft client written in Rust from scratch.",
    url: "https://github.com/Sqrilizz/Client",
    stars: 0,
    language: "Rust",
    topics: ["minecraft", "rust", "client"],
    owner: "Sqrilizz",
    logo: "https://github.com/Sqrilizz.png",
    updatedAt: "2026-11-11T18:18:51Z",
    source: "github",
  },
  {
    title: "SqrilizzLauncher",
    description:
      "Modern, blazing-fast Minecraft launcher, server manager, and ecosystem engineered in Rust.",
    url: "https://github.com/Sqrilizz/SqrilizzLauncher",
    stars: 3,
    language: "Rust",
    topics: ["minecraft", "launcher", "rust"],
    owner: "Sqrilizz",
    logo: "https://github.com/Sqrilizz.png",
    updatedAt: "2026-11-03T20:47:10Z",
    source: "github",
  },
  {
    title: "kindle-linux-chroot",
    description: "The best solution to create .ext3 files for your kindle.",
    url: "https://github.com/Sqrilizz/kindle-linux-chroot",
    stars: 5,
    language: "Shell",
    topics: ["kindle", "linux", "chroot"],
    owner: "Sqrilizz",
    logo: "https://github.com/Sqrilizz.png",
    updatedAt: "2026-11-09T19:33:35Z",
    source: "github",
  },
  {
    title: "Sqrilizz-Reports",
    description:
      "Minecraft plugin for player reporting via Telegram & Discord with webhook management and admin tools.",
    url: "https://github.com/Sqrilizz/Sqrilizz-Reports",
    stars: 4,
    language: "Java",
    topics: ["minecraft", "plugin", "spigot", "paper"],
    owner: "Sqrilizz",
    logo: "https://github.com/Sqrilizz.png",
    updatedAt: "2026-09-17T20:56:05Z",
    source: "github",
  },
];

async function fetchJson(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.json();
}

function githubHeaders() {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "sqrilizz-portfolio-build",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

const GITHUB_CACHE_ENDPOINT =
  "https://www.sqrilizz.tech/api/github-projects";

async function fetchAllGitHubRepos(username) {
  let repos;
  try {
    repos = await fetchJson(GITHUB_CACHE_ENDPOINT);
    if (!Array.isArray(repos)) {
      throw new Error("Cached projects endpoint returned no array");
    }
  } catch (cacheError) {
    console.warn(
      `[build] cached projects endpoint unavailable (${cacheError.message}), querying GitHub directly`,
    );
    repos = await fetchJson(
      `https://api.github.com/users/${username}/repos?sort=updated&per_page=100`,
      { headers: githubHeaders() },
    );
  }
  const mapped = repos
    .filter(
      (repo) =>
        !repo.fork && !PROJECTS_CONFIG.excludeRepos.includes(repo.name),
    )
    .map((repo) => ({
      title: repo.name,
      description: repo.description || "",
      url: repo.html_url,
      stars: repo.stargazers_count,
      language: repo.language,
      topics: repo.topics || [],
      owner: repo.owner.login,
      logo: repo.owner.avatar_url,
      updatedAt: repo.updated_at,
      source: "github",
    }));
  if (mapped.length === 0) throw new Error("GitHub returned no repositories");
  return mapped;
}

async function fetchAllModrinthProjects(username) {
  const projects = await fetchJson(
    `https://api.modrinth.com/v2/user/${username}/projects`,
    {
      headers: {
        "User-Agent": "Sqrilizz/sqrilizz-portfolio (sqrilizzy@pm.me)",
      },
    },
  );
  return projects.map((project) => ({
    title: project.title,
    description: project.description,
    url: `https://modrinth.com/project/${project.slug}`,
    modrinthUrl: `https://modrinth.com/project/${project.slug}`,
    downloads: project.downloads,
    followers: project.followers,
    categories: project.categories || [],
    logo: project.icon_url,
    updatedAt: project.updated || project.published,
    hasModrinth: true,
    source: "modrinth",
    tags: project.categories?.slice(0, 3) || [],
  }));
}

function normalizeTitle(title) {
  return (title || "")
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

function titlesMatch(first, second) {
  const firstNormalized = normalizeTitle(first);
  const secondNormalized = normalizeTitle(second);
  if (!firstNormalized || !secondNormalized) return false;
  if (firstNormalized === secondNormalized) return true;
  const shorter = Math.min(firstNormalized.length, secondNormalized.length);
  return (
    shorter >= 5 &&
    (firstNormalized.includes(secondNormalized) ||
      secondNormalized.includes(firstNormalized))
  );
}

function mergeProjects(githubRepos, modrinthProjects) {
  const allProjects = [];

  for (const repo of githubRepos) {
    const modrinthProject = modrinthProjects.find((project) =>
      titlesMatch(project.title, repo.title),
    );

    if (modrinthProject) {
      repo.hasModrinth = true;
      repo.modrinthUrl = modrinthProject.url;
      repo.downloads = modrinthProject.downloads;
    }

    repo.tags = [repo.language, ...(repo.topics || []).slice(0, 2)].filter(
      Boolean,
    );
    allProjects.push(repo);
  }

  for (const project of modrinthProjects) {
    const existsInGithub = githubRepos.some((repo) =>
      titlesMatch(project.title, repo.title),
    );

    if (!existsInGithub) {
      allProjects.push(project);
    }
  }

  allProjects.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  return allProjects;
}

export async function fetchAllProjects() {
  let githubRepos;
  try {
    githubRepos = await fetchAllGitHubRepos(PROJECTS_CONFIG.githubUsername);
  } catch (error) {
    console.warn(
      `[build] GitHub projects fetch failed, using static fallback: ${error.message}`,
    );
    githubRepos = STATIC_GITHUB_FALLBACK.map((project) => ({ ...project }));
  }

  let modrinthProjects = [];
  try {
    modrinthProjects = await fetchAllModrinthProjects(
      PROJECTS_CONFIG.modrinthUsername,
    );
  } catch (error) {
    console.warn(
      `[build] Modrinth projects fetch failed, continuing without downloads: ${error.message}`,
    );
  }

  return mergeProjects(githubRepos, modrinthProjects);
}

export const formatNumber = (num) => {
  if (num >= 1000000) return (num / 1000000).toFixed(1) + "M";
  if (num >= 1000) return (num / 1000).toFixed(1) + "K";
  return String(num);
};
