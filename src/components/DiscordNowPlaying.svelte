<script>
  import { onMount } from "svelte";
  import {
    DISCORD_USER_ID,
    LANYARD_API,
    LANYARD_WS,
    getActivityImageUrl,
    getMainActivity,
  } from "../lib/discord.js";
  import { loadLyrics, lyricStateAt, pickTrack } from "../lib/music.js";
  import { iconSvg } from "../lib/client-icons.js";

  let { strings } = $props();

  const ROW_HEIGHT = 44;
  const WINDOW_ROWS = 5;
  const CENTER_ROW = 2;
  const CLOCK_TICK_MS = 100;

  let status = $state("offline");
  let activity = $state(null);
  let activityImage = $state(null);
  let spotify = $state(null);
  let track = $state(null);
  let lines = $state([]);
  let lyricsSource = $state(null);
  let nowTs = $state(Date.now());

  const lyricState = $derived(
    lyricStateAt(lines, track?.start, nowTs, track?.end),
  );
  const activeIndex = $derived(lyricState.index);
  const lyricProgress = $derived(lyricState.progress);
  const activeLine = $derived(lyricState.line?.text || "");

  const activeWords = $derived.by(() => {
    const words = activeLine ? activeLine.split(/\s+/).filter(Boolean) : [];
    const total =
      words.reduce((sum, word) => sum + word.length, 0) +
      Math.max(words.length - 1, 0);
    if (!total) return [];

    let cursor = 0;
    return words.map((text, index) => {
      const start = cursor / total;
      cursor += text.length;
      const end = cursor / total;
      if (index < words.length - 1) cursor += 1;
      return { text, start, end, index };
    });
  });

  const activeWordViews = $derived.by(() => {
    const timedWords = lyricState.line?.words;
    if (Array.isArray(timedWords) && timedWords.length > 0) {
      const ballIndex = Math.max(lyricState.wordIndex, 0);
      return timedWords.map((word, index) => {
        const fill =
          index < ballIndex
            ? 1
            : index > ballIndex
              ? 0
              : lyricState.wordProgress;
        return {
          text: word.text,
          index,
          fill,
          clip: `inset(0 ${(1 - fill) * 100}% 0 0)`,
          ball: index === ballIndex,
        };
      });
    }

    if (!activeWords.length) return [];
    let ballIndex = activeWords.findIndex((word) => lyricProgress < word.end);
    if (ballIndex === -1) ballIndex = activeWords.length - 1;

    return activeWords.map((word) => {
      const span = word.end - word.start;
      const fill =
        span > 0
          ? Math.max(0, Math.min(1, (lyricProgress - word.start) / span))
          : 1;
      return {
        text: word.text,
        index: word.index,
        fill,
        clip: `inset(0 ${(1 - fill) * 100}% 0 0)`,
        ball: word.index === ballIndex,
      };
    });
  });

  const statusColors = {
    online: "bg-emerald-400",
    idle: "bg-amber-400",
    dnd: "bg-red-400",
    offline: "bg-zinc-600",
  };
  const statusLabelKeys = {
    online: "statusOnline",
    idle: "statusIdle",
    dnd: "statusDnd",
    offline: "statusOffline",
  };

  function formatElapsed(timestamp) {
    if (!timestamp || !Number.isFinite(timestamp)) return "";
    const diff = nowTs - timestamp;
    const seconds = Math.floor(diff / 1000) % 60;
    const minutes = Math.floor(diff / 60000) % 60;
    const hours = Math.floor(diff / 3600000);
    return hours > 0
      ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
      : `${minutes}:${String(seconds).padStart(2, "0")}`;
  }

  const activityElapsed = $derived(
    activity ? formatElapsed(activity.timestamps?.start) : "",
  );
  const spotifyElapsed = $derived(
    spotify ? formatElapsed(spotify.timestamps?.start) : "",
  );

  function progressPercent(timestamps) {
    if (
      !timestamps?.start ||
      !timestamps?.end ||
      timestamps.end <= timestamps.start
    ) {
      return null;
    }
    return Math.max(
      0,
      Math.min(
        100,
        ((nowTs - timestamps.start) / (timestamps.end - timestamps.start)) *
          100,
      ),
    );
  }

  const spotifyProgress = $derived(
    spotify ? progressPercent(spotify.timestamps) : null,
  );
  const activityProgress = $derived(
    activity ? progressPercent(activity.timestamps) : null,
  );

  function applyPresence(presence) {
    status = presence.discord_status || "offline";

    const mainActivity = getMainActivity(presence.activities);
    activity = mainActivity;

    if (mainActivity) {
      activityImage = getActivityImageUrl(mainActivity, "large", 128);
    } else {
      activityImage = null;
    }

    spotify = presence.listening_to_spotify ? presence.spotify : null;
    track = pickTrack(presence);

    window.dispatchEvent(
      new CustomEvent("discord-update", { detail: presence }),
    );
  }

  let attemptedLyricsKey = "";

  $effect(() => {
    const song = track?.song;
    const artist = track?.artist;
    if (!song) {
      attemptedLyricsKey = "";
      lines = [];
      lyricsSource = null;
      return;
    }

    const lyricsKey = `${artist || ""}::${song}`;
    if (lyricsKey === attemptedLyricsKey) return;
    attemptedLyricsKey = lyricsKey;
    lines = [];
    lyricsSource = null;

    const controller = new AbortController();
    let cancelled = false;

    loadLyrics(track, controller.signal)
      .then(({ lines: loaded, source }) => {
        if (!cancelled) {
          lines = loaded;
          lyricsSource = source;
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      controller.abort();
    };
  });

  onMount(() => {
    const clock = window.setInterval(() => {
      nowTs = Date.now();
    }, CLOCK_TICK_MS);

    let socket = null;
    let heartbeatInterval = null;
    let reconnectTimeout = null;
    let disposed = false;

    const clearHeartbeat = () => {
      if (heartbeatInterval) window.clearInterval(heartbeatInterval);
      heartbeatInterval = null;
    };

    const scheduleReconnect = () => {
      if (disposed || reconnectTimeout) return;
      reconnectTimeout = window.setTimeout(() => {
        reconnectTimeout = null;
        connect();
      }, 5000);
    };

    const connect = () => {
      if (disposed) return;

      try {
        socket = new WebSocket(LANYARD_WS);
      } catch {
        scheduleReconnect();
        return;
      }

      socket.onopen = () => {
        if (disposed || socket.readyState !== WebSocket.OPEN) return;
        socket.send(
          JSON.stringify({
            op: 2,
            d: { subscribe_to_id: DISCORD_USER_ID },
          }),
        );
      };

      socket.onmessage = (event) => {
        if (disposed) return;

        let data;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }

        switch (data.op) {
          case 1:
            clearHeartbeat();
            heartbeatInterval = window.setInterval(
              () => {
                if (socket?.readyState === WebSocket.OPEN) {
                  socket.send(JSON.stringify({ op: 3 }));
                }
              },
              Math.max(data.d?.heartbeat_interval || 1000, 1000),
            );
            break;
          case 0:
            if (data.t === "INIT_STATE" || data.t === "PRESENCE_UPDATE") {
              applyPresence(data.d);
            }
            break;
          default:
            break;
        }
      };

      socket.onclose = () => {
        clearHeartbeat();
        scheduleReconnect();
      };
    };

    connect();

    fetch(`${LANYARD_API}${DISCORD_USER_ID}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (!disposed && payload?.data) applyPresence(payload.data);
      })
      .catch(() => {});

    return () => {
      disposed = true;
      window.clearInterval(clock);
      if (reconnectTimeout) window.clearTimeout(reconnectTimeout);
      clearHeartbeat();
      socket?.close();
    };
  });

  const center = $derived(
    Math.min(Math.max(activeIndex, 0), Math.max(lines.length - 1, 0)),
  );
  const firstRow = $derived(Math.max(center - CENTER_ROW, 0));
  const shift = $derived((CENTER_ROW - (center - firstRow)) * ROW_HEIGHT);
  const visibleLines = $derived(
    lines.slice(firstRow, firstRow + WINDOW_ROWS + 2),
  );
  const geniusUrl = $derived(
    track
      ? `https://genius.com/search?q=${encodeURIComponent(`${track.song} ${track.artist}`.trim())}`
      : "#",
  );
  const statusLabel = $derived(
    strings[statusLabelKeys[status] || statusLabelKeys.offline] || "",
  );
</script>

{#snippet statusDot()}
  <span
    role="img"
    aria-label={statusLabel}
    title={statusLabel}
    class="h-1.5 w-1.5 shrink-0 rounded-full {statusColors[status] ||
      statusColors.offline}"
  ></span>
{/snippet}

{#if spotify}
  <div
    class="card-in rounded-xl border border-zinc-800/70 bg-zinc-900/40 p-3.5"
  >
    <div class="mb-3 flex items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        {@html iconSvg("spotify", 16, "text-green-500")}
        <span class="text-xs text-green-400">{strings.listeningSpotify}</span>
      </div>
      {@render statusDot()}
    </div>
    <div class="flex items-center gap-3">
      {#if spotify.album_art_url}
        <img
          src={spotify.album_art_url}
          alt={spotify.album}
          width="48"
          height="48"
          loading="lazy"
          class="h-12 w-12 rounded-lg bg-zinc-800 object-cover"
        />
      {/if}
      <div class="min-w-0">
        <p class="truncate text-sm font-medium text-white">{spotify.song}</p>
        <p class="truncate text-xs text-zinc-400">{spotify.artist}</p>
        {#if spotifyElapsed}
          <p class="mt-0.5 font-mono text-[11px] text-zinc-400">
            {spotifyElapsed}
            {strings.elapsed}
          </p>
        {/if}
        {#if spotifyProgress !== null}
          <div class="mt-2 h-1 overflow-hidden rounded-full bg-zinc-800">
            <div
              class="h-full bg-green-500 transition-[width] duration-1000 ease-linear"
              style="width:{spotifyProgress}%"
            ></div>
          </div>
        {/if}
      </div>
    </div>
  </div>
{:else if activity}
  <div
    class="card-in relative rounded-xl border border-zinc-800/70 bg-zinc-900/40 p-3.5"
  >
    <span class="absolute right-3.5 top-3.5">{@render statusDot()}</span>
    <div class="flex items-center gap-3">
      {#if activityImage}
        <img
          src={activityImage}
          alt={activity.name}
          width="48"
          height="48"
          loading="lazy"
          class="h-12 w-12 rounded-lg bg-zinc-800 object-cover"
          onerror={() => (activityImage = null)}
        />
      {:else}
        <div
          class="flex h-12 w-12 items-center justify-center rounded-lg bg-zinc-800"
        >
          {@html iconSvg("discord", 20, "text-zinc-500")}
        </div>
      {/if}
      <div class="min-w-0">
        <p class="truncate text-sm font-medium text-white">{activity.name}</p>
        {#if activity.details}
          <p class="truncate text-xs text-zinc-400">{activity.details}</p>
        {/if}
        {#if activity.state}
          <p class="truncate text-xs text-zinc-400">{activity.state}</p>
        {/if}
        {#if activityElapsed}
          <p class="mt-0.5 font-mono text-[11px] text-zinc-400">
            {activityElapsed}
            {strings.elapsed}
          </p>
        {/if}
        {#if activityProgress !== null}
          <div class="mt-2 h-1 overflow-hidden rounded-full bg-zinc-800">
            <div
              class="h-full bg-zinc-400 transition-[width] duration-1000 ease-linear"
              style="width:{activityProgress}%"
            ></div>
          </div>
        {/if}
      </div>
    </div>
  </div>
{:else}
  <div
    class="card-in rounded-xl border border-zinc-800/70 bg-zinc-900/40 p-3.5"
  >
    <div class="flex items-center gap-3">
      {@html iconSvg("discord", 18, "text-zinc-500")}
      <span class="flex-1 text-sm text-zinc-400">{strings.nothingPlaying}</span>
      {@render statusDot()}
    </div>
  </div>
{/if}

{#if track && (track.music || lines.length > 0)}
  <div
    class="card-in mt-3 rounded-xl border border-zinc-800/70 bg-zinc-900/40 p-3.5"
  >
    <div class="flex items-center gap-2">
      <span
        class="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400"
      >
        {@html iconSvg("music-2", 12)}
        {strings.nowPlaying}
      </span>
      <div class="ml-auto flex items-center gap-2">
        {#if lyricsSource}
          <span
            class="max-w-[90px] truncate text-[10px] text-zinc-600"
            title={lyricsSource}
          >
            {lyricsSource}
          </span>
        {/if}
        <a
          href={geniusUrl}
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-0.5 text-xs text-zinc-500 transition-colors hover:text-zinc-300"
        >
          genius
          {@html iconSvg("arrow-up-right", 10)}
        </a>
      </div>
    </div>

    <p class="mt-2 truncate text-center text-xs text-zinc-400">
      {track.song}
      {#if track.artist}<span class="text-zinc-600">
          — {track.artist}
        </span>{/if}
    </p>

    {#if lines.length > 0}
      <div
        class="relative mt-3 overflow-hidden"
        style="height: {ROW_HEIGHT *
          WINDOW_ROWS}px; mask-image: linear-gradient(to bottom, transparent, black 14%, black 86%, transparent); -webkit-mask-image: linear-gradient(to bottom, transparent, black 14%, black 86%, transparent)"
      >
        <div
          class="transition-transform duration-500 ease-out motion-reduce:transition-none"
          style="transform: translateY({shift}px)"
        >
          {#each visibleLines as entry, position (entry.t + "-" + (firstRow + position))}
            {@const distance = Math.abs(firstRow + position - center)}
            {#if distance === 0 && activeLine}
              <div
                style="height: {ROW_HEIGHT}px"
                class="flex flex-wrap content-center items-center justify-center gap-x-[0.28em] overflow-hidden text-center text-[13px] font-medium leading-[17px]"
              >
                <span class="sr-only">{activeLine}</span>
                {#each activeWordViews as word (`${activeIndex}-${word.index}`)}
                  <span class="relative inline-block" aria-hidden="true">
                    <span class="text-zinc-500">{word.text}</span>
                    <span
                      class="absolute inset-0 text-zinc-100 transition-[clip-path] duration-100 ease-linear motion-reduce:transition-none"
                      style="clip-path: {word.clip}"
                    >
                      {word.text}
                    </span>
                    {#if word.ball}
                      <span
                        aria-hidden="true"
                        class="lyric-ball absolute h-1 w-1 rounded-full bg-zinc-100 shadow-[0_0_8px_rgba(244,244,245,0.9)]"
                        style="left: calc({word.fill * 100}% - 2px); top: -3px"
                      ></span>
                    {/if}
                  </span>
                {/each}
              </div>
            {:else}
              <p
                style="height: {ROW_HEIGHT}px"
                class="line-clamp-2 text-center text-[13px] leading-[17px] transition-all duration-500 motion-reduce:transition-none {distance ===
                0
                  ? 'font-medium text-zinc-100'
                  : distance === 1
                    ? 'text-zinc-500'
                    : 'text-zinc-700 blur-[1px]'}"
              >
                {entry.text}
              </p>
            {/if}
          {/each}
        </div>
      </div>
    {/if}
  </div>
{/if}
