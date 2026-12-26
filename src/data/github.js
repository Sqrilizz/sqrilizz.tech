const USERNAME = "Sqrilizz";
const ROWS = 7;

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

async function fetchJson(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.json();
}

export async function fetchLatestCommits() {
  const data = await fetchJson(
    `https://api.github.com/search/commits?q=${encodeURIComponent(`author:${USERNAME}`)}&sort=committer-date&order=desc&per_page=10`,
    { headers: githubHeaders() },
  );

  return (Array.isArray(data.items) ? data.items : [])
    .filter(
      (commit) =>
        commit.author?.login?.toLowerCase() === USERNAME.toLowerCase() &&
        commit.repository?.full_name &&
        commit.repository?.html_url,
    )
    .map((commit) => ({
      repo: commit.repository.name,
      repoFullName: commit.repository.full_name,
      repoUrl: commit.repository.html_url,
      message: (commit.commit?.message || "").split("\n")[0],
      date: commit.commit?.committer?.date || commit.commit?.author?.date,
      url: commit.html_url,
    }))
    .filter((commit) => commit.message && commit.date)
    .sort((first, second) => new Date(second.date) - new Date(first.date))
    .slice(0, 10);
}

export async function fetchRecentCommits() {
  try {
    return await fetchLatestCommits();
  } catch (error) {
    console.warn(`[build] recent commits fetch failed: ${error.message}`);
    return [];
  }
}

export async function fetchContributionGraph() {
  let topRepo = null;
  try {
    const repos = await fetchJson(
      "https://www.sqrilizz.tech/api/github-projects",
    );
    if (Array.isArray(repos) && repos.length > 0) {
      topRepo = [...repos].sort(
        (a, b) => (b.stargazers_count || 0) - (a.stargazers_count || 0),
      )[0];
    }
  } catch {
    topRepo = null;
  }
  if (!topRepo) {
    try {
      const repos = await fetchJson(
        `https://api.github.com/users/${USERNAME}/repos?sort=stars&per_page=1`,
        { headers: githubHeaders() },
      );
      if (Array.isArray(repos) && repos.length > 0) topRepo = repos[0];
    } catch (error) {
      console.warn(`[build] top repo fetch failed: ${error.message}`);
    }
  }

  try {
    const data = await fetchJson(
      `https://github-contributions-api.jogruber.de/v4/${USERNAME}?y=last`,
    );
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

    return { weeks: grid.slice(-20), total, thisWeek, topRepo };
  } catch (error) {
    console.warn(`[build] contributions fetch failed: ${error.message}`);
    return { weeks: [], total: 0, thisWeek: 0, topRepo };
  }
}

export function getMostActiveRepository(commits) {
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

export function timeAgo(dateStr, locale) {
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
