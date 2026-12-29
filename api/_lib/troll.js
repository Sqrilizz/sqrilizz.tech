const TROLL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="420" viewBox="0 0 800 420">
  <rect width="800" height="420" fill="#09090b"/>
  <rect x="1" y="1" width="798" height="418" fill="none" stroke="#27272a"/>
  <text x="64" y="196" font-family="Georgia, 'Times New Roman', serif" font-size="76" fill="#fafafa">not today</text>
  <text x="64" y="246" font-family="ui-monospace, Menlo, monospace" font-size="16" fill="#71717a">the guestbook has standards</text>
  <text x="64" y="352" font-family="ui-monospace, Menlo, monospace" font-size="13" fill="#3f3f46">403 · sqrilizz.tech</text>
  <circle cx="726" cy="66" r="5" fill="#34d399"/>
</svg>`;

const RAID_ASSETS = [{ path: "/raid.jpg", type: "image/jpeg" }];

const raidCache = new Map();

function raidAsset(origin, asset) {
  if (!raidCache.has(asset.path)) {
    raidCache.set(
      asset.path,
      fetch(new URL(asset.path, origin))
        .then((response) => (response.ok ? response.arrayBuffer() : null))
        .catch(() => null),
    );
  }
  return raidCache.get(asset.path);
}

export async function trollResponse(status = 403, origin) {
  const headers = {
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex",
  };

  if (origin) {
    for (const asset of RAID_ASSETS) {
      const body = await raidAsset(origin, asset);
      if (body && body.byteLength > 0) {
        return new Response(body, {
          status,
          headers: { ...headers, "Content-Type": asset.type },
        });
      }
    }
  }

  return new Response(TROLL_SVG, {
    status,
    headers: { ...headers, "Content-Type": "image/svg+xml; charset=utf-8" },
  });
}
