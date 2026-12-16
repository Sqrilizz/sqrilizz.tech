# Sqrilizz Portfolio

Personal portfolio for Matvei (Sqrilizz) — a single-page React app with a GitHub
activity graph, live Discord presence, a now-playing lyric card, a seasonal
theme and an interactive sticker guestbook.

## Stack

- Vite + React 18
- Tailwind CSS (plus a little hand-written CSS in `src/index.css`)
- framer-motion
- i18next / react-i18next (English / Russian, English by default)
- lucide-react for UI icons, react-icons (Simple Icons) for brand marks
- Vercel Functions + Vercel KV

### Fonts

| Role | Family |
| --- | --- |
| Display (hero name) | Lora |
| Headings, nav, buttons | Manrope |
| Body copy | Source Serif 4 |
| Metadata, chips, labels | system monospace |

Families live in CSS variables at the top of `src/index.css` and are loaded from
Google Fonts in `index.html`.

## Setup

```bash
npm install
npm run dev
```

Build and preview:

```bash
npm run build
npm run preview
```

## Project layout

```
src/
  components/
    sections/   page sections (hero, about, projects, setup, guestbook, contact, footer)
    guestbook/  sticker board, composer, toasts, API client
    ui/         weather, Discord presence, GitHub graph, lyrics, snowfall, chips
  config/       contact email, Discord/Lanyard, GitHub/Modrinth settings
  context/      seasonal theme provider
  hooks/        age, local time, media query, commits, music track, synced lyrics
  locales/      en.json / ru.json
api/
  guestbook.js  sticker board API (Vercel Function + KV)
  visitor.js    visitor counter API
```

## Data sources

| What | Source |
| --- | --- |
| Discord presence, Spotify | Lanyard (WebSocket) |
| Repositories, commits | GitHub API |
| Download counts | Modrinth API |
| Weather | Open-Meteo |
| Contribution graph | github-contributions-api.jogruber.de |
| Lyrics | LRCLIB |

## Configuration

- `src/config/contact.js` — public email
- `src/config/discord.js` — Discord user id and Lanyard endpoints
- `src/config/projects.js` — GitHub/Modrinth usernames, exclusions, fallbacks
- `src/config/certificates.js` — certificate entries for `/certificates`
- `src/components/sections/SetupSection.jsx` — hardware, software, languages
- `src/locales/*.json` — UI copy
- `index.html` — meta tags, OG image, Discord embed

## Certificates

`/certificates` lists credentials from `src/config/certificates.js`. To add one:

```bash
# preview image (webp) + compressed pdf in public/certificates/
pdftoppm -png -r 120 -singlefile cert.pdf /tmp/cert
magick /tmp/cert.png -resize 1400x -quality 86 public/certificates/<slug>.webp
gs -sDEVICE=pdfwrite -dPDFSETTINGS=/ebook -dNOPAUSE -dBATCH \
  -sOutputFile=public/certificates/<slug>.pdf cert.pdf
```

Then append an entry with `id`, `title`, `issuer`, `date`, optional
`credentialId`, `verifyUrl`, `image`, and `file`. The page sorts by `date`
(newest first).

## Seasonal theme

The winter theme turns on automatically from December 1 to January 15. It adds
snowfall, warm accents and a new-year countdown. Use the snowflake button in the
footer to turn it on or off at any time; the choice is saved in `localStorage`
under `sqrilizz:season-theme`.

## Sticker guestbook

Notes are stored in Vercel KV. The section works as a draggable board on desktop
and as a readable feed on mobile. Only the author can move, edit or delete a note
(the secret is kept in `localStorage`). The API validates length, blocks links
and slurs, rate-limits posts and deduplicates likes by IP.

Old notes are migrated from the previous Redis list automatically on the first
request after deployment.

### Environment

Create `.env.local` for local development if you want to use a real KV store:

```env
KV_REST_API_URL=
KV_REST_API_TOKEN=
```

Without KV the guestbook falls back to an in-memory store, which is enough for
local UI work but resets when the dev server restarts.

## Maintenance

Daily guestbook dumps land in Vercel Blob under `guestbook/` (cron at 03:00,
last 14 kept). The endpoint is protected by `CRON_SECRET`.

```bash
# manual backup
curl -H "Authorization: Bearer $CRON_SECRET" https://www.sqrilizz.tech/api/backup

# list / restore a dump (secrets are stripped, so restored notes get new ones)
node --env-file=.env.local scripts/restore-guestbook.mjs guestbook/2026-12-12T03-00-00-000Z.json
node --env-file=.env.local scripts/restore-guestbook.mjs https://…blob… --clear
```

`scripts/clean-guestbook.mjs` lists, filters and wipes notes:

```bash
node --env-file=.env.local scripts/clean-guestbook.mjs                 # dry run
node --env-file=.env.local scripts/clean-guestbook.mjs --all --apply   # wipe
node --env-file=.env.local scripts/clean-guestbook.mjs --match=/^request\d+/i --apply
```

Visitor dedupe keys and guestbook rate-limit keys store a salted SHA-256 of the
IP, never the address. Set `IP_HASH_SALT` in production.

## Playable web build

`/play/` is a static landing page that warns about the download and links to the
original game. The Godot build lives in `public/play/game/` and is served at
`/play/game/`. Only the landing page is tracked by git; the game folder is
generated.

Rebuild it from the game project:

```bash
godot --headless --path . --export-release "Web" /path/to/Skoleroz/public/play/game/index.html
```

The game project needs `rendering/renderer/rendering_method.web="gl_compatibility"`
in `project.godot` and a `Web` export preset with thread support disabled. The
preset also excludes `multiplayer/` assets, which cuts the package from 667 MB to
379 MB and is what makes 2D text render correctly in the browser.

In development the Vite server redirects `/play` and `/play/game` to their trailing
slash form so the export resolves its relative assets. On Vercel the `/play/(.*)`
header rule relaxes the CSP for WebAssembly and the SPA rewrite excludes the path.

The build is not committed to git because `index.pck` is 379 MB. Pack the export
into a tarball, upload it as a GitHub Release asset, and set `PLAY_BUILD_URL` to
that asset URL in the Vercel project. `npm run build` runs
`scripts/fetch-play-build.mjs`, which downloads and extracts the tarball into
`public/play/game/` before Vite builds.

```bash
tar -czf play-web.tar.gz -C public/play/game .
gh release create web-build play-web.tar.gz -t "Web game build"
```

## Deploy

Deployed on Vercel. `vercel.json` contains security headers, CSP and SPA
rewrites.
