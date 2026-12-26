import { fetchLatestCommits } from "../src/data/github.js";

export const config = { runtime: "edge" };

const respond = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control":
        status === 200
          ? "public, max-age=0, s-maxage=240, stale-while-revalidate=60"
          : "no-store",
    },
  });

export default async function handler() {
  try {
    return respond(await fetchLatestCommits());
  } catch (error) {
    console.error(`[api/github-commits] ${error.message}`);
    return respond({ error: "Recent commits unavailable" }, 502);
  }
}
