# Sqrilizz Portfolio

Personal portfolio for Matvei (Sqrilizz) — static Astro + Svelte 5 site
migrated from the React version (preserved on the `react-final` branch).

## Stack

- Astro 7 (static output) + Svelte 5 islands
- Tailwind CSS 3 (classes and `src/styles/global.css` carried over)
- No React, framer-motion, react-i18next, lucide-react or react-icons.
  Icons are one generated SVG sprite (`src/lib/icons.js`, built from the
  old simple-icons/lucide path data) rendered with `<use>`.
- Vercel Functions in `api/` and the maintenance scripts in `scripts/`.

## JS budget

Static-first: hero, about text, projects, setup, certificates, contact and
footer are plain Astro → HTML at build time. JavaScript ships only for:

| Chunk                                                            | Why                                                                         |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Svelte runtime + `DiscordNowPlaying` (~58 KB)                    | Lanyard WebSocket presence, Spotify, synced lyrics                          |
| Svelte runtime (shared) + `Guestbook` (~26 KB, `client:visible`) | sticker board, composer, drag, toasts                                       |
| `livebits.js` (~4 KB)                                            | age, Tallinn time, weather, copy-discord, visitor counter, console greeting |
| `season.js` (shared chunk)                                       | winter theme toggle + snowfall canvas                                       |
| `projects-enhance.js` (shared chunk)                             | search / filter / sort / list-carousel toggle over server-rendered cards    |
| hero script (~1 KB)                                              | avatar + status dot from the same `discord-update` event                    |

For comparison the React build shipped a single ~455 KB JS bundle.

## Data at build time

GitHub repos, Modrinth downloads, recent commits, the contribution graph
and the top repo are fetched during `astro build` (`src/data/projects.js`,
`src/data/github.js`) and baked into the HTML. If GitHub is unreachable the
build logs a warning and falls back to the static snapshot that already
lived in the old `src/config/projects.js`. Between deploys the numbers are
therefore as fresh as the last build.

Language is build-time routing instead of client i18next: `/` is English,
`/ru/` is Russian (same for `/certificates/`). The footer switcher is a
plain link; no i18n JS ships. `localStorage` keys used by the React version
(`sqrilizz:lang`, `sqrilizz:season-theme`, `projects_view_mode`,
`stickerbook:*`, lyrics cache) are read the same way.

## Intentional changes vs the React version

- Entry animations (framer-motion `whileInView`) became CSS scroll-driven
  reveals (`animation-timeline: view()`) with an IntersectionObserver
  fallback (`src/lib/reveal.js`) and per-block `--reveal-delay` stagger.
- The contribution-graph snake is back as a tiny vanilla script
  (`src/lib/github-graph.js`): same greedy path and tail, but it pauses
  off-screen and when the tab is hidden, and the cell tooltip follows the
  mouse with viewport-edge clamping instead of a fixed offset.
- The typing effect is back as a small script (`src/lib/typing.js`) with
  the same speeds, reduced-motion support and a hidden-tab pause.
- Certificate previews use `:target` overlays; Escape closes and scroll
  locks via `src/lib/cert-preview.js`.
- Vercel Analytics + Speed Insights are the only analytics (deferred,
  idle callback, production only, `src/lib/analytics.js`). The old
  GoatCounter tag was removed so visits are not double-counted.
- The 404 page is a real static `404.html`; Russian text applies from
  `localStorage` when present.
- Dev server proxies `/api/*` to the Vercel functions (`astro.config.mjs`).
  Without KV the guestbook falls back to memory and the visitor counter and
  wishlist answer with an error; `LOCAL_KV=1` loads `.env.local` so the
  functions talk to the production KV/Blob stores.

## New in the Astro copy (not in the React version)

- Ctrl/Cmd+K command palette (`src/lib/command-palette.js`): jump to
  sections/certificates/wishlist, switch language, copy Discord/email, toggle the
  winter theme. Footer has a matching button.
- Guestbook search filters stickers by name/text.
- Spotify/activity progress bars in the presence card.
- Project cards show relative update time ("36d ago").
- Showcase project cards render deterministic pixel-dither jade covers on
  canvas (`src/lib/dither-pattern.js`), seeded per project title/language.
- Footer shows the build date.
- Normalized project title matching merges GitHub/Modrinth duplicates
  (`Sqrilizz-Reports` + `Sqrilizz's Reports` were two cards before).
- Project filters live in the URL (`?q=&lang=&sort=`) with a live
  result count; cards show the GitHub Linguist color and brand icon of
  their language.
- Open Sans (body) and Lora (display headings) are self-hosted from
  `public/fonts/` (latin + cyrillic subsets, no Google Fonts requests).
  Labels and buttons use the text typeface while monospace stays on
  numbers, dates and code-ish bits. `npm run verify` enforces a bundle
  budget (`scripts/check-bundle.mjs`).

## Wishlist

Items live in `src/config/wishlist.js` (`title`, optional `note.{en,ru}`,
`price` in EUR, `priority` high/medium/low, optional `url`/`image`,
`got: true` once received, `pool: true` to allow chipping in). Images are
256×256 WebP in `public/wishlist/`. `BIRTHDAY` drives the countdown under
the title.

Reserving asks for a name (required), a Telegram/Discord handle (optional)
and whether the name may be shown publicly. The gifter then sees how to
gift: a PayPal.me link with the price filled in, or Telegram/Discord to
sort it out in DMs (no address is ever shared). Reservations live in KV
(`wishlist:reservations`), expire after 14 days and can be cancelled from
the same browser via a secret kept in `localStorage`.

Items with `pool: true` can also be pooled: anyone can chip in a whole
amount from 5 € up to what is left (the last few euros below 5 are allowed
so a pool can close). Pledges live in `wishlist:pledges`, one per visitor
per item, with the same 14-day expiry and secret-based cancel. A pool with
pledges can no longer be reserved whole, and a reserved item takes no
pledges. The page shows a progress bar with the total, the number of people
and the names of those who opted in.

Each reservation, pledge or cancellation sends a Telegram message to
`TELEGRAM_CHAT_ID` with buttons to release the reservation (or drop the
pledge) or mark the wish as gifted (stored in `wishlist:got`, shown as "already got it"; the button
can be undone). `/wishlist` in that chat lists the current state.

Spam guards: Turnstile, name/contact filters shared with the guestbook
(`api/_lib/moderation.js`), at most 2 active reservations per visitor and
/24 subnet (reservations and pledges together), a 60 s cooldown, at most 5 Telegram messages per hour (then one
warning) and `WISHLIST_LOCKED=1` as a kill switch.

Webhook setup, once per bot (the webhook replaces `getUpdates`, so the bot
must not be polled by anything else):

```bash
curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d url=https://www.sqrilizz.tech/api/telegram-webhook \
  -d secret_token="$TELEGRAM_WEBHOOK_SECRET" \
  -d 'allowed_updates=["message","callback_query"]'
```

`/wishlist/` and `/ru/wishlist/` have their own share images,
`public/og-wishlist.jpg` and `public/og-wishlist-ru.jpg`, passed to
`BaseLayout` via `ogImage`/`ogImageAlt`.

## Tests

`npm test` runs `node --test tests/*.test.js`: the guestbook, wishlist,
lyrics and Telegram webhook handlers against an in-process fake of the
Upstash REST API (`tests/helpers/fake-kv.js`), with upstream lyrics,
Telegram and raid asset calls captured by a stubbed `fetch`. Nothing touches
real KV or Telegram. `npm run verify` runs the Prettier check, ESLint,
`astro check`, the tests, the build and the bundle budget check; the same
command runs in GitHub Actions on every push and pull request.

## Now playing and lyrics

`/api/lyrics` proxies lyrics server-side and caches the normalized result in
KV. It asks LiriQo for the best available sync level (word/syllable timing
from Apple Music, KuGou, QQ Music and others) and falls back to LRCLIB
line-synced LRC. The browser cache in `localStorage` holds normalized lines
for 12 hours. Word-timed lines fill each word at its native start/end and
move the bouncing ball across words; line-only sources interpolate progress
across the active line.

## Icon sprite

All icons live in one `<symbol>` sprite in `BaseLayout`. After the build,
`src/integrations/prune-icon-sprite.js` removes the symbols a page never
references (client-rendered icons from `src/lib/client-icons.js` are always
kept), which takes ~45 KB off each page.

## Setup

```bash
npm install
npm run dev      # astro dev on :4321, /api/* proxied locally
LOCAL_KV=1 npm run dev   # same, but /api/* reads .env.local and hits production KV/Blob
npm test
npm run lint     # eslint .
npm run check    # astro check
npm run format   # prettier --write .
npm run verify   # format check, lint, astro check, tests, build, bundle budget
npm run build
npm run preview
```

## Layout

```
src/
  pages/        index, certificates, wishlist (EN at /, RU under /ru/), 404
  layouts/      BaseLayout (head, OG, Discord embed, icon sprite, season)
  components/   Astro sections + DiscordNowPlaying.svelte + Guestbook.svelte
  data/         build-time GitHub/Modrinth fetches
  lib/          i18n, icons, discord/music, guestbook utils+api, small scripts
  locales/      en.json / ru.json
  config/       contact email, certificates, wishlist items
  integrations/ build hooks (prune-icon-sprite)
  styles/       global.css (old index.css + reveal/roles/confetti keyframes)
api/            Vercel Functions (guestbook, wishlist, lyrics, telegram-webhook, visitor, not-found, github projects/commits)
api/_lib/       helpers shared by the functions (Turnstile, moderation, client IP, Telegram, wishlist/guestbook stores, troll)
public/         static assets (fonts, certificates, icons, images)
```

## SEO

`@astrojs/sitemap` generates `/sitemap-index.xml` from the real routes
(`/`, `/certificates/`, `/wishlist/` and their `/ru/` twins); the old hand-written
`public/sitemap.xml` is gone. EN/RU pages carry `hreflang` alternates plus
`x-default` via `alternatePaths` in `BaseLayout`.

## Deploy

Vercel: `vercel.json` keeps the security headers, CSP and the daily
backup cron; the SPA rewrite is gone because Astro emits real routes and
`404.html`. `outputDirectory` stays `dist`.

Build-time data needs `GITHUB_TOKEN` in the Vercel project env (Production
build) to avoid unauthenticated GitHub rate limits; without it the build
logs a warning and falls back to the static project snapshot.

Recent commits are fetched from GitHub by `/api/github-commits` when the page
loads and refreshed every five minutes, so the commit feed and "now building"
indicator stay current without a rebuild. Project metadata, download counts,
and the contribution graph are still baked in at build time, so the daily
rebuild keeps those values fresh: create a Vercel Deploy Hook, store its URL
as the GitHub secret `VERCEL_DEPLOY_HOOK`, and
`.github/workflows/daily-rebuild.yml` POSTs it every day at 03:23 UTC (after
the 03:00 guestbook backup).
