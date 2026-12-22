<script>
  import { onMount, tick } from "svelte";
  import * as guestbookApi from "../lib/guestbook-api.js";
  import { getTurnstileToken, turnstileEnabled } from "../lib/turnstile.js";
  import {
    NOTE_COLORS,
    containsBlockedContent,
    forgetStoredNote,
    formatRelativeTime,
    getStoredLiked,
    getStoredName,
    getStoredPositions,
    getStoredSecrets,
    getTheme,
    normalizeNote,
    pickFreePosition,
    saveStoredLiked,
    saveStoredName,
    saveStoredPosition,
    saveStoredSecrets,
  } from "../lib/guestbook-utils.js";
  import { iconSvg } from "../lib/client-icons.js";

  let { strings, lang } = $props();

  const MAX_LENGTH = 160;
  const BOARD_CLASS =
    "relative w-full overflow-hidden rounded-2xl border bg-zinc-950/70 [background-image:radial-gradient(#27272a_1.2px,transparent_1.2px)] [background-size:22px_22px]";
  const CONFETTI_COLORS = [
    "#fbbf24",
    "#34d399",
    "#7dd3fc",
    "#fecdd3",
    "#d8b4fe",
    "#f8fafc",
  ];

  let notes = $state([]);
  let loading = $state(true);
  let loadError = $state("");
  let composer = $state(null);
  let composerError = $state("");
  let submitting = $state(false);
  let pendingDelete = $state(null);
  let deleting = $state(false);
  let mySecrets = $state({});
  let likedIds = $state([]);
  let savedName = $state("");
  let toasts = $state([]);
  let burst = $state(null);
  let burstParticles = $state([]);
  let expanded = $state(false);
  let isDesktop = $state(false);
  let isSeason = $state(false);
  let draggingId = $state(null);

  let searchQuery = $state("");
  let composerName = $state("");
  let composerText = $state("");
  let composerColor = $state("yellow");
  let composerLocalError = $state("");

  let boardElement = $state(null);
  let nameInput = $state(null);
  let textInput = $state(null);

  let toastIdCounter = 0;
  const toastTimers = new Map();
  let dragState = null;

  const reduceMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  function tt(key, vars = {}) {
    let template = strings[key] || key;
    return template.replace(/\{\{(\w+)\}\}/g, (match, name) =>
      name in vars ? String(vars[name]) : match,
    );
  }

  function notesLabel(count) {
    const category = new Intl.PluralRules(lang).select(count);
    const template =
      strings[`guestbookNotes_${category}`] ??
      strings["guestbookNotes_other"] ??
      `${count}`;
    return template.replace("{{count}}", String(count));
  }

  function mapApiError(message) {
    switch (message) {
      case "Content not allowed":
        return tt("guestbookContentBlocked");
      case "Verification failed":
        return tt("guestbookVerifyFailed");
      case "Please wait before posting again":
        return tt("guestbookCooldown");
      case "Invalid text length":
        return tt("guestbookTooLong");
      case "Unauthorized":
        return tt("guestbookUnauthorized");
      case "Note not found":
        return tt("guestbookSaveError");
      default:
        return tt("guestbookSaveError");
    }
  }

  function pushToast(message, type = "success") {
    toastIdCounter += 1;
    const id = toastIdCounter;
    toasts = [...toasts, { id, message, type }].slice(-3);

    const timer = window.setTimeout(() => {
      toasts = toasts.filter((toast) => toast.id !== id);
      toastTimers.delete(id);
    }, 3200);
    toastTimers.set(id, timer);
  }

  async function loadNotes() {
    loading = true;
    loadError = "";

    try {
      const data = await guestbookApi.fetchNotes();
      const positions = getStoredPositions();
      const normalized = (data.messages || []).reduce(
        (loadedNotes, note, index) => {
          const storedPosition = positions[note.id];
          const hasPosition =
            (Number.isFinite(storedPosition?.x) &&
              Number.isFinite(storedPosition?.y)) ||
            (Number.isFinite(note.x) && Number.isFinite(note.y));
          const normalizedNote = normalizeNote(note, index, positions);

          if (hasPosition) {
            loadedNotes.push(normalizedNote);
          } else {
            const position = pickFreePosition(loadedNotes, note.text);
            loadedNotes.push({ ...normalizedNote, ...position });
          }

          return loadedNotes;
        },
        [],
      );
      notes = normalized;
    } catch {
      loadError = tt("guestbookLoadError");
    } finally {
      loading = false;
    }
  }

  function applyLiked(nextLiked) {
    likedIds = nextLiked;
    saveStoredLiked(nextLiked);
  }

  async function toggleLike(noteId) {
    const previousLiked = likedIds;
    const currentlyLiked = previousLiked.includes(noteId);
    const previousLikes =
      notes.find((note) => note.id === noteId)?.likes || 0;

    applyLiked(
      currentlyLiked
        ? previousLiked.filter((id) => id !== noteId)
        : [...previousLiked, noteId],
    );

    notes = notes.map((note) =>
      note.id === noteId
        ? {
            ...note,
            likes: Math.max(
              0,
              (note.likes || 0) + (currentlyLiked ? -1 : 1),
            ),
          }
        : note,
    );

    try {
      const data = currentlyLiked
        ? await guestbookApi.unlikeNote(noteId)
        : await guestbookApi.likeNote(noteId);

      if (typeof data.likes === "number") {
        notes = notes.map((note) =>
          note.id === noteId ? { ...note, likes: data.likes } : note,
        );
      }
    } catch {
      applyLiked(previousLiked);
      notes = notes.map((note) =>
        note.id === noteId ? { ...note, likes: previousLikes } : note,
      );
      pushToast(tt("guestbookLikeError"), "error");
    }
  }

  function moveNote(noteId, x, y) {
    notes = notes.map((note) =>
      note.id === noteId ? { ...note, x, y } : note,
    );
    saveStoredPosition(noteId, x, y);

    const secret = mySecrets[noteId];
    if (secret) {
      guestbookApi.moveNote({ id: noteId, secret, x, y }).catch(() => {});
    }
  }

  function onNotePointerDown(event, note) {
    if (!isDesktop || !mySecrets[note.id]) return;
    if (event.target.closest("button")) return;
    if (!boardElement) return;

    event.preventDefault();
    const boardRect = boardElement.getBoundingClientRect();
    const noteRect = event.currentTarget.getBoundingClientRect();
    dragState = {
      id: note.id,
      startX: event.clientX,
      startY: event.clientY,
      boardWidth: boardRect.width,
      boardHeight: boardRect.height,
      noteWidth: noteRect.width,
      noteHeight: noteRect.height,
      originX: note.x,
      originY: note.y,
    };
    draggingId = note.id;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function onNotePointerMove(event) {
    if (!dragState || !boardElement) return;
    const dxPercent = ((event.clientX - dragState.startX) / dragState.boardWidth) * 100;
    const dyPercent =
      ((event.clientY - dragState.startY) / dragState.boardHeight) * 100;
    const maxX = Math.max(
      2,
      100 - (dragState.noteWidth / dragState.boardWidth) * 100,
    );
    const maxY = Math.max(
      2,
      100 - (dragState.noteHeight / dragState.boardHeight) * 100,
    );
    const x = Math.round(
      Math.max(2, Math.min(maxX, dragState.originX + dxPercent)),
    );
    const y = Math.round(
      Math.max(2, Math.min(maxY, dragState.originY + dyPercent)),
    );
    notes = notes.map((note) =>
      note.id === dragState.id ? { ...note, x, y } : note,
    );
  }

  function onNotePointerUp(event) {
    if (!dragState) return;
    const { id } = dragState;
    const note = notes.find((entry) => entry.id === id);
    dragState = null;
    draggingId = null;
    try {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    } catch {}
    if (note) moveNote(id, note.x, note.y);
  }

  function openComposer(editingNote) {
    composerError = "";
    composerLocalError = "";
    composer = { note: editingNote || null };
    composerName = editingNote?.name || savedName || "";
    composerText = editingNote?.text || "";
    composerColor = editingNote?.color || "yellow";
    tick().then(() => {
      if (composerName.trim()) {
        textInput?.focus();
      } else {
        nameInput?.focus();
      }
    });
  }

  function closeComposer() {
    composer = null;
    composerError = "";
    composerLocalError = "";
  }

  function fireBurst(x, y) {
    if (reduceMotion) return;
    burstParticles = Array.from({ length: 16 }).map((_, index) => {
      const angle = (index / 16) * Math.PI * 2 + Math.random() * 0.4;
      const distance = 34 + Math.random() * 46;
      return {
        id: index,
        dx: Math.cos(angle) * distance,
        dy: Math.sin(angle) * distance - 14,
        rotate: (Math.random() - 0.5) * 320,
        color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
        size: 3 + Math.random() * 3,
        delay: Math.random() * 0.08,
      };
    });
    burst = { id: Date.now(), x, y };
    window.setTimeout(() => {
      burst = null;
    }, 1150);
  }

  async function submitComposer(event) {
    event.preventDefault();
    composerLocalError = "";

    if (!composerName.trim()) {
      composerLocalError = tt("guestbookNameRequired");
      nameInput?.focus();
      return;
    }

    const trimmedText = composerText.trim();
    if (trimmedText.length < 2) {
      composerLocalError = tt("guestbookTooShort");
      textInput?.focus();
      return;
    }

    if (trimmedText.length > MAX_LENGTH) {
      composerLocalError = tt("guestbookTooLong");
      return;
    }

    if (containsBlockedContent(composerName.trim(), trimmedText)) {
      composerLocalError = tt("guestbookContentBlocked");
      textInput?.focus();
      return;
    }

    const editingNote = composer?.note;
    submitting = true;
    composerError = "";

    try {
      if (editingNote) {
        const secret = mySecrets[editingNote.id];
        if (!secret) throw new Error("Unauthorized");

        const data = await guestbookApi.editNote({
          id: editingNote.id,
          secret,
          text: trimmedText,
          color: composerColor,
        });
        const updated = data.message || {};

        notes = notes.map((note) =>
          note.id === editingNote.id
            ? {
                ...note,
                text: updated.text ?? trimmedText,
                color: updated.color ?? composerColor,
                editedAt: updated.editedAt || new Date().toISOString(),
              }
            : note,
        );
        closeComposer();
        pushToast(tt("guestbookUpdated"));
      } else {
        let turnstileToken = null;
        if (turnstileEnabled) {
          turnstileToken = await getTurnstileToken();
          if (!turnstileToken) throw new Error("Verification failed");
        }

        const position = pickFreePosition(notes, trimmedText);
        const rotation = Math.floor(Math.random() * 7) - 3;
        const data = await guestbookApi.createNote({
          name: composerName.trim(),
          text: trimmedText,
          color: composerColor,
          x: position.x,
          y: position.y,
          rotation,
          turnstileToken,
        });
        const created = normalizeNote(
          {
            ...data.message,
            x: data.message?.x ?? position.x,
            y: data.message?.y ?? position.y,
            rotation: data.message?.rotation ?? rotation,
          },
          0,
          getStoredPositions(),
        );

        notes = [created, ...notes];

        if (data.secret && data.message?.id) {
          const nextSecrets = {
            ...mySecrets,
            [data.message.id]: data.secret,
          };
          mySecrets = nextSecrets;
          saveStoredSecrets(nextSecrets);
          saveStoredName(composerName.trim());
          savedName = composerName.trim();
          saveStoredPosition(data.message.id, created.x, created.y);
        }

        closeComposer();
        pushToast(tt("guestbookSaved"));
        fireBurst(created.x, created.y);
      }
    } catch (error) {
      composerError = mapApiError(error.message);
    } finally {
      submitting = false;
    }
  }

  function requestDelete(note) {
    if (!mySecrets[note.id]) {
      pushToast(tt("guestbookUnauthorized"), "error");
      return;
    }
    pendingDelete = note;
  }

  async function confirmDelete() {
    if (!pendingDelete) return;

    const secret = mySecrets[pendingDelete.id];
    if (!secret) {
      pendingDelete = null;
      pushToast(tt("guestbookUnauthorized"), "error");
      return;
    }

    deleting = true;
    try {
      await guestbookApi.deleteNote({
        id: pendingDelete.id,
        secret,
      });

      const deletedId = pendingDelete.id;
      notes = notes.filter((note) => note.id !== deletedId);

      const nextSecrets = { ...mySecrets };
      delete nextSecrets[deletedId];
      mySecrets = nextSecrets;
      saveStoredSecrets(nextSecrets);

      forgetStoredNote(deletedId);
      applyLiked(likedIds.filter((id) => id !== deletedId));

      pendingDelete = null;
      pushToast(tt("guestbookDeleted"));
    } catch {
      pushToast(tt("guestbookDeleteError"), "error");
    } finally {
      deleting = false;
    }
  }

  onMount(() => {
    mySecrets = getStoredSecrets();
    likedIds = getStoredLiked();
    savedName = getStoredName();
    isSeason = document.documentElement.classList.contains("season");

    const seasonObserver = new MutationObserver(() => {
      isSeason = document.documentElement.classList.contains("season");
    });
    seasonObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    const mediaQuery = window.matchMedia("(min-width: 768px)");
    const syncDesktop = () => {
      isDesktop = mediaQuery.matches;
      if (!mediaQuery.matches) expanded = false;
    };
    syncDesktop();
    mediaQuery.addEventListener?.("change", syncDesktop);

    loadNotes();

    return () => {
      seasonObserver.disconnect();
      mediaQuery.removeEventListener?.("change", syncDesktop);
      toastTimers.forEach((timer) => window.clearTimeout(timer));
    };
  });

  $effect(() => {
    if (!composer && !pendingDelete) return;

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        if (pendingDelete && !deleting) pendingDelete = null;
        else if (composer) closeComposer();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  });

  const visibleNotes = $derived(
    searchQuery.trim()
      ? notes.filter((note) =>
          `${note.name} ${note.text}`
            .toLowerCase()
            .includes(searchQuery.trim().toLowerCase()),
        )
      : notes,
  );
  const composerTheme = $derived(getTheme(composerColor));
  const composerErrorMessage = $derived(composerLocalError || composerError);
</script>

<section id="guestbook" class="px-6 py-20">
  <div
    class="mx-auto space-y-4 {expanded && isDesktop ? 'max-w-5xl' : 'max-w-3xl'}"
  >
    <div class="mb-5 flex items-center justify-between gap-3">
      <div class="min-w-0">
        <div class="flex items-center gap-2">
          <h2
            class="text-[26px] font-semibold tracking-[-0.01em] text-white"
          >
            {strings.guestbook}
          </h2>
          {#if !loading && !loadError}
            <span
              class="rounded-full border border-zinc-800 px-2 py-0.5 text-[11px] font-mono text-zinc-400"
            >
              {notesLabel(notes.length)}
            </span>
          {/if}
        </div>
        <p class="mt-1 text-xs text-zinc-400">{strings.guestbookSubtitle}</p>
      </div>

      <div class="flex shrink-0 items-center gap-2">
        {#if isDesktop && notes.length > 0}
          <button
            type="button"
            onclick={() => (expanded = !expanded)}
            aria-expanded={expanded}
            aria-controls="guestbook-board"
            aria-label={expanded
              ? strings.guestbookCollapse
              : strings.guestbookExpand}
            title={expanded
              ? strings.guestbookCollapse
              : strings.guestbookExpand}
            class="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 text-xs text-zinc-400 transition-colors hover:border-zinc-700 hover:text-white"
          >
            {@html iconSvg(
              expanded ? "minimize-2" : "maximize-2",
              13,
            )}
            <span class="hidden sm:inline"
              >{expanded
                ? strings.guestbookCollapse
                : strings.guestbookExpand}</span
            >
          </button>
        {/if}

        <button
          type="button"
          onclick={() => openComposer(null)}
          class="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg bg-zinc-100 px-3.5 text-xs font-medium text-zinc-950 shadow-sm transition-colors hover:bg-white"
        >
          {@html iconSvg("plus", 10)}
          <span>{strings.guestbookAdd}</span>
        </button>
      </div>
    </div>

    {#if notes.length > 0}
      <div>
        <input
          type="search"
          bind:value={searchQuery}
          placeholder={strings.guestbookSearch}
          aria-label={strings.guestbookSearch}
          class="h-9 w-full rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 font-mono text-xs text-zinc-200 placeholder:text-zinc-500 transition-colors focus:border-zinc-600 focus:outline-none sm:max-w-[260px]"
        />
      </div>
    {/if}

    <div
      id="guestbook-board"
      bind:this={boardElement}
      aria-busy={loading}
      class="{BOARD_CLASS} border-zinc-800/80 {isDesktop
        ? `select-none ${notes.length === 0 ? 'h-[340px]' : expanded ? 'h-[min(82vh,900px)]' : 'h-[clamp(520px,64vh,700px)]'}`
        : 'flex flex-col gap-3 p-3 sm:p-4'}"
    >
      {#if loading}
        <div
          class="flex items-center justify-center {isDesktop
            ? 'absolute inset-0'
            : 'min-h-[260px] flex-col gap-3'}"
        >
          {@html iconSvg("loader-circle", 18, "animate-spin text-zinc-600")}
          <span class="text-xs font-mono text-zinc-400">{strings.loading}</span>
        </div>
      {:else if loadError}
        <div
          class="flex flex-col items-center justify-center gap-3 px-6 text-center {isDesktop
            ? 'absolute inset-0'
            : 'min-h-[260px]'}"
        >
          <p class="text-sm text-zinc-400">{loadError}</p>
          <button
            type="button"
            onclick={loadNotes}
            class="cursor-pointer rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:border-zinc-700 hover:text-white"
          >
            {strings.guestbookRetry}
          </button>
        </div>
      {:else if notes.length === 0}
        <div
          class="flex flex-col items-center justify-center px-6 text-center {isDesktop
            ? 'absolute inset-0'
            : 'min-h-[300px]'}"
        >
          <div
            class="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900/60"
          >
            {@html iconSvg(
              "sticky-note",
              16,
              isSeason ? "text-amber-300/90" : "text-zinc-400",
            )}
          </div>
          <p class="text-sm font-medium text-zinc-300">
            {strings.guestbookEmptyTitle}
          </p>
          <p class="mt-1 max-w-xs text-xs text-zinc-400">
            {strings.guestbookEmptyText}
          </p>
        </div>
      {:else if visibleNotes.length === 0}
        <div
          class="flex items-center justify-center px-6 text-center {isDesktop
            ? 'absolute inset-0'
            : 'min-h-[260px]'}"
        >
          <p class="text-sm text-zinc-400">{strings.guestbookNoMatch}</p>
        </div>
      {:else}
        {#each visibleNotes as note, index (note.id)}
          {@const theme = getTheme(note.color)}
          {@const isMine = Boolean(mySecrets[note.id])}
          {@const isLiked = likedIds.includes(note.id)}
          {@const canDrag = isDesktop && isMine}
          <article
            style="{isDesktop
              ? `position:absolute;left:${note.x}%;top:${note.y}%;rotate:${note.rotation}deg;z-index:${draggingId === note.id ? 70 : visibleNotes.length - index}`
              : 'rotate:0deg'}"
            class="note-pop note-card group/note {isDesktop
              ? 'w-52'
              : 'w-full'} rounded-md border p-3.5 shadow-[0_8px_20px_rgba(0,0,0,0.35)] transition-shadow select-none sm:p-4 {theme.bg} {theme.border} {theme.text} {canDrag
              ? 'cursor-grab active:cursor-grabbing hover:shadow-[0_12px_28px_rgba(0,0,0,0.5)]'
              : 'cursor-default'} {canDrag ? 'note-draggable' : ''} {draggingId ===
            note.id
              ? 'scale-[1.05] note-dragging'
              : ''}"
            title={canDrag ? strings.guestbookDragHint : undefined}
            onpointerdown={(event) => onNotePointerDown(event, note)}
            onpointermove={onNotePointerMove}
            onpointerup={onNotePointerUp}
            onpointercancel={onNotePointerUp}
          >
            <div
              class="absolute -top-2 left-1/2 h-3.5 w-10 -translate-x-1/2 rotate-[-1deg] rounded-[1px] {theme.tape} pointer-events-none"
            ></div>

            {#if isMine}
              <div
                class="absolute right-1 top-1 flex items-center gap-1 transition-opacity {isDesktop
                  ? 'opacity-0 group-hover/note:opacity-100 focus-within:opacity-100'
                  : 'opacity-100'}"
              >
                <button
                  type="button"
                  onpointerdown={(event) => event.stopPropagation()}
                  onclick={(event) => {
                    event.stopPropagation();
                    openComposer(note);
                  }}
                  aria-label={strings.guestbookEditAria}
                  class="flex h-6 w-6 cursor-pointer items-center justify-center rounded bg-black/10 text-black/70 transition-colors hover:bg-black/20 hover:text-black"
                >
                  {@html iconSvg("pencil", 10)}
                </button>
                <button
                  type="button"
                  onpointerdown={(event) => event.stopPropagation()}
                  onclick={(event) => {
                    event.stopPropagation();
                    requestDelete(note);
                  }}
                  aria-label={strings.guestbookDeleteAria}
                  class="flex h-6 w-6 cursor-pointer items-center justify-center rounded bg-black/10 text-black/70 transition-colors hover:bg-rose-500 hover:text-white"
                >
                  {@html iconSvg("trash-2", 10)}
                </button>
              </div>
            {/if}

            <p
              class="mb-3 mt-1 whitespace-pre-line break-words text-[13px] font-normal leading-snug pointer-events-none sm:text-sm {isMine
                ? 'pr-12'
                : ''}"
            >
              {note.text}
            </p>

            <div
              class="flex items-center justify-between gap-2 border-t border-black/10 pt-1.5 text-[11px]"
            >
              <div class="flex min-w-0 items-center gap-1.5">
                <button
                  type="button"
                  onpointerdown={(event) => event.stopPropagation()}
                  onclick={(event) => {
                    event.stopPropagation();
                    toggleLike(note.id);
                  }}
                  aria-label={isLiked
                    ? strings.guestbookUnlikeAria
                    : strings.guestbookLikeAria}
                  aria-pressed={isLiked}
                  class="inline-flex cursor-pointer items-center gap-1 transition-transform active:scale-90 {isLiked
                    ? 'font-semibold text-rose-600'
                    : 'text-black/60 hover:text-black'}"
                >
                  <span class={isLiked ? "heart-pop inline-flex" : "inline-flex"}>
                    {@html isLiked
                      ? iconSvg("heart", 11, "text-rose-500").replace(
                          'fill="none"',
                          'fill="currentColor"',
                        )
                      : iconSvg("heart", 11)}
                  </span>
                  <span class="font-mono text-[11px]">{note.likes || 0}</span>
                </button>
                <span class="min-w-0 flex-1 truncate font-semibold"
                  >{note.name}</span
                >
                {#if note.editedAt}
                  <span
                    class="shrink-0 opacity-50"
                    title={`${strings.guestbookEdited} ${new Date(note.editedAt).toLocaleString(lang)}`}
                  >
                    {@html iconSvg("pencil", 9)}
                  </span>
                {/if}
              </div>
              <span class="shrink-0 font-mono {theme.meta}">
                {formatRelativeTime(note.date, lang)}
              </span>
            </div>
          </article>
        {/each}
      {/if}

      {#if burst}
        <div
          aria-hidden="true"
          class="pointer-events-none absolute z-40"
          style="left:{burst.x}%;top:{burst.y}%"
        >
          {#each burstParticles as particle (particle.id)}
            <span
              class="confetti-particle absolute rounded-[1px]"
              style="width:{particle.size}px;height:{particle.size}px;background-color:{particle.color};animation-delay:{particle.delay}s;--confetti-dx:{particle.dx}px;--confetti-dy:{particle.dy}px;--confetti-rot:{particle.rotate}deg"
            ></span>
          {/each}
        </div>
      {/if}
    </div>
  </div>

  {#if composer}
    <div
      class="backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onmousedown={(event) => {
        if (event.target === event.currentTarget) closeComposer();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="guestbook-composer-title"
        aria-describedby={composerErrorMessage
          ? "guestbook-composer-error"
          : undefined}
        class="modal-in relative w-full max-w-md overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl"
      >
        <div
          aria-hidden="true"
          class="h-1 w-full bg-gradient-to-r from-amber-300/70 via-emerald-300/60 to-sky-300/60"
        ></div>

        <div class="p-5">
          <div class="mb-4 flex items-center justify-between">
            <div>
              <h3
                id="guestbook-composer-title"
                class="text-sm font-medium text-white"
              >
                {composer.note
                  ? strings.guestbookEditTitle
                  : strings.guestbookNewTitle}
              </h3>
              {#if composer.note}
                <p class="mt-0.5 truncate text-[11px] text-zinc-400">
                  {composer.note.name}: {composer.note.text}
                </p>
              {/if}
            </div>
            <button
              type="button"
              onclick={closeComposer}
              aria-label={strings.guestbookCancel}
              class="cursor-pointer rounded-md p-1.5 text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              {@html iconSvg("x", 13)}
            </button>
          </div>

          <form onsubmit={submitComposer} class="space-y-3.5">
            <div>
              <label
                for="guestbook-name"
                class="mb-1.5 block text-[11px] font-mono uppercase tracking-wider text-zinc-400"
              >
                {strings.guestbookNameLabel}
              </label>
              <input
                bind:this={nameInput}
                id="guestbook-name"
                type="text"
                required
                maxlength={30}
                bind:value={composerName}
                disabled={Boolean(composer.note)}
                oninput={() => {
                  composerLocalError = "";
                  composerError = "";
                }}
                placeholder={strings.guestbookNamePlaceholder}
                class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white placeholder-zinc-600 transition-colors focus:border-amber-300/40 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
              />
            </div>

            <div>
              <span
                class="mb-1.5 block text-[11px] font-mono uppercase tracking-wider text-zinc-400"
              >
                {strings.guestbookColorLabel}
              </span>
              <div
                role="radiogroup"
                aria-label={strings.guestbookColorLabel}
                class="flex items-center gap-2"
              >
                {#each NOTE_COLORS as option (option.key)}
                  <button
                    type="button"
                    role="radio"
                    aria-checked={composerColor === option.key}
                    aria-label={strings[option.labelKey]}
                    title={strings[option.labelKey]}
                    onclick={() => {
                      composerColor = option.key;
                      composerLocalError = "";
                      composerError = "";
                    }}
                    class="h-7 w-7 cursor-pointer rounded-full transition-transform {option.dot} {composerColor ===
                    option.key
                      ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-zinc-900'
                      : 'opacity-70 hover:scale-105 hover:opacity-100'}"
                  ></button>
                {/each}
              </div>
            </div>

            <div>
              <label
                for="guestbook-message"
                class="mb-1.5 block text-[11px] font-mono uppercase tracking-wider text-zinc-400"
              >
                {strings.guestbookMessageLabel}
              </label>
              <div class="relative">
                <textarea
                  bind:this={textInput}
                  id="guestbook-message"
                  required
                  rows={3}
                  maxlength={MAX_LENGTH}
                  bind:value={composerText}
                  oninput={() => {
                    composerLocalError = "";
                    composerError = "";
                  }}
                  onkeydown={(event) => {
                    if (
                      (event.metaKey || event.ctrlKey) &&
                      event.key === "Enter"
                    ) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                  placeholder={strings.guestbookMessagePlaceholder}
                  class="w-full resize-none rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white placeholder-zinc-600 transition-colors focus:border-amber-300/40 focus:outline-none"
                ></textarea>
                <span
                  class="absolute bottom-2 right-2.5 font-mono text-[11px] {composerText.length >
                  MAX_LENGTH - 20
                    ? 'text-amber-300/80'
                    : 'text-zinc-400'}"
                >
                  {composerText.length}/{MAX_LENGTH}
                </span>
              </div>
            </div>

            <div
              class="rounded-lg border p-2.5 {composerTheme.bg} {composerTheme.border} {composerTheme.text}"
            >
              <p
                class="mb-1 text-[11px] font-mono uppercase tracking-wider opacity-50"
              >
                {composer.note
                  ? strings.guestbookEditTitle
                  : strings.guestbookNewTitle}
              </p>
              <p
                class="line-clamp-2 min-h-[1.5rem] whitespace-pre-line break-words text-xs leading-snug"
              >
                {composerText.trim() || strings.guestbookMessagePlaceholder}
              </p>
              <div class="mt-1 text-right text-[10px] font-mono opacity-50">
                {composerName.trim() || strings.guestbookNamePlaceholder}
              </div>
            </div>

            {#if composerErrorMessage}
              <p
                id="guestbook-composer-error"
                role="alert"
                class="rounded-md border border-rose-900/60 bg-rose-950/40 px-2.5 py-1.5 text-xs leading-snug text-rose-300"
              >
                {composerErrorMessage}
              </p>
            {/if}

            <div class="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onclick={closeComposer}
                class="cursor-pointer rounded-lg px-3 py-1.5 text-xs text-zinc-400 transition-colors hover:text-white"
              >
                {strings.guestbookCancel}
              </button>
              <button
                type="submit"
                disabled={submitting ||
                  !composerText.trim() ||
                  !composerName.trim()}
                class="cursor-pointer rounded-lg bg-zinc-100 px-4 py-1.5 text-xs font-medium text-zinc-950 transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                {submitting ? strings.guestbookSaving : strings.guestbookSave}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  {/if}

  {#if pendingDelete}
    <div
      class="backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onmousedown={(event) => {
        if (event.target === event.currentTarget && !deleting) {
          pendingDelete = null;
        }
      }}
      role="presentation"
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-note-title"
        aria-describedby="delete-note-description"
        class="modal-in w-full max-w-sm overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl"
      >
        <div class="p-5">
          <h3
            id="delete-note-title"
            class="text-sm font-medium text-white"
          >
            {strings.guestbookDeleteTitle}
          </h3>
          <p
            id="delete-note-description"
            class="mt-1.5 text-xs leading-relaxed text-zinc-400"
          >
            {strings.guestbookDeleteText}
          </p>

          <div class="mt-5 flex items-center justify-end gap-2">
            <button
              type="button"
              onclick={() => {
                if (!deleting) pendingDelete = null;
              }}
              disabled={deleting}
              class="cursor-pointer rounded-lg px-3 py-1.5 text-xs text-zinc-400 transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              {strings.guestbookCancel}
            </button>
            <button
              type="button"
              onclick={confirmDelete}
              disabled={deleting}
              class="cursor-pointer rounded-lg bg-rose-500/90 px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {strings.guestbookDeleteConfirm}
            </button>
          </div>
        </div>
      </div>
    </div>
  {/if}
</section>

<div
  class="pointer-events-none fixed inset-x-0 bottom-4 z-[70] flex flex-col items-center gap-2 px-4"
  aria-live="polite"
  aria-atomic="false"
>
  {#each toasts as toast (toast.id)}
    <div
      class="toast-in pointer-events-auto flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur-sm {toast.type ===
      'error'
        ? 'border-rose-900/70 bg-rose-950/90 text-rose-200'
        : 'border-emerald-900/70 bg-emerald-950/90 text-emerald-200'}"
    >
      {@html toast.type === "error"
        ? iconSvg("circle-alert", 14, "shrink-0")
        : iconSvg("circle-check-big", 14, "shrink-0")}
      <span>{toast.message}</span>
    </div>
  {/each}
</div>

<style>
  .note-card {
    transition:
      box-shadow 0.2s ease,
      scale 0.2s ease;
  }

  .note-card:hover {
    scale: 1.035;
    z-index: 60 !important;
  }

  .note-draggable:hover {
    scale: 1.05;
  }

  .note-dragging {
    rotate: 0deg !important;
    cursor: grabbing !important;
    z-index: 70 !important;
  }
</style>
