import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { useTranslation } from "react-i18next";
import {
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  StickyNote as StickyNoteIcon,
} from "lucide-react";
import { useSeason } from "../../context/SeasonContext";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import * as guestbookApi from "../guestbook/api";
import {
  getTurnstileToken,
  turnstileEnabled,
} from "../../utils/turnstile";
import ConfirmDialog from "../guestbook/ConfirmDialog";
import ConfettiBurst from "../guestbook/ConfettiBurst";
import NoteComposer from "../guestbook/NoteComposer";
import StickyNote from "../guestbook/StickyNote";
import ToastStack from "../guestbook/ToastStack";
import {
  forgetStoredNote,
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
} from "../guestbook/utils";

const BOARD_CLASS =
  "relative w-full overflow-hidden rounded-2xl border bg-zinc-950/70 [background-image:radial-gradient(#27272a_1.2px,transparent_1.2px)] [background-size:22px_22px]";

function mapApiError(message, t) {
  switch (message) {
    case "Content not allowed":
      return t("guestbookContentBlocked");
    case "Please wait before posting again":
      return t("guestbookCooldown");
    case "Invalid text length":
      return t("guestbookTooLong");
    case "Unauthorized":
      return t("guestbookUnauthorized");
    case "Note not found":
      return t("guestbookSaveError");
    default:
      return t("guestbookSaveError");
  }
}

export default function GuestbookSection() {
  const { t } = useTranslation();
  const { isSeason } = useSeason();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const boardRef = useRef(null);

  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [composer, setComposer] = useState(null);
  const [composerError, setComposerError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [mySecrets, setMySecrets] = useState(getStoredSecrets);
  const [likedIds, setLikedIds] = useState(getStoredLiked);
  const [savedName, setSavedName] = useState(getStoredName);
  const [toasts, setToasts] = useState([]);
  const [burst, setBurst] = useState(null);
  const [expanded, setExpanded] = useState(false);

  const likedRef = useRef(likedIds);
  const toastIdRef = useRef(0);
  const toastTimersRef = useRef(new Map());
  const tRef = useRef(t);

  tRef.current = t;

  const pushToast = useCallback((message, type = "success") => {
    const id = toastIdRef.current + 1;
    toastIdRef.current = id;

    setToasts((current) => [...current, { id, message, type }].slice(-3));

    const timer = window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
      toastTimersRef.current.delete(id);
    }, 3200);

    toastTimersRef.current.set(id, timer);
  }, []);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  useEffect(() => {
    if (!isDesktop) setExpanded(false);
  }, [isDesktop]);

  const loadNotes = useCallback(async () => {
    setLoading(true);
    setLoadError("");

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
      setNotes(normalized);
    } catch {
      setLoadError(tRef.current("guestbookLoadError"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  useEffect(() => {
    if (!burst) return;
    const timer = window.setTimeout(() => setBurst(null), 1150);
    return () => window.clearTimeout(timer);
  }, [burst]);

  const applyLiked = useCallback((nextLiked) => {
    likedRef.current = nextLiked;
    setLikedIds(nextLiked);
    saveStoredLiked(nextLiked);
  }, []);

  const handleToggleLike = async (noteId) => {
    const previousLiked = likedRef.current;
    const currentlyLiked = previousLiked.includes(noteId);
    const previousLikes =
      notes.find((note) => note.id === noteId)?.likes || 0;

    applyLiked(
      currentlyLiked
        ? previousLiked.filter((id) => id !== noteId)
        : [...previousLiked, noteId],
    );

    setNotes((current) =>
      current.map((note) =>
        note.id === noteId
          ? {
              ...note,
              likes: Math.max(
                0,
                (note.likes || 0) + (currentlyLiked ? -1 : 1),
              ),
            }
          : note,
      ),
    );

    try {
      const data = currentlyLiked
        ? await guestbookApi.unlikeNote(noteId)
        : await guestbookApi.likeNote(noteId);

      if (typeof data.likes === "number") {
        setNotes((current) =>
          current.map((note) =>
            note.id === noteId ? { ...note, likes: data.likes } : note,
          ),
        );
      }
    } catch {
      applyLiked(previousLiked);
      setNotes((current) =>
        current.map((note) =>
          note.id === noteId ? { ...note, likes: previousLikes } : note,
        ),
      );
      pushToast(t("guestbookLikeError"), "error");
    }
  };

  const handleMove = (noteId, x, y) => {
    setNotes((current) =>
      current.map((note) => (note.id === noteId ? { ...note, x, y } : note)),
    );
    saveStoredPosition(noteId, x, y);

    const secret = mySecrets[noteId];
    if (secret) {
      guestbookApi
        .moveNote({ id: noteId, secret, x, y })
        .catch(() => {});
    }
  };

  const handleOpenCreate = () => {
    setComposerError("");
    setComposer({ note: null });
  };

  const handleOpenEdit = (note) => {
    if (!mySecrets[note.id]) {
      pushToast(t("guestbookUnauthorized"), "error");
      return;
    }
    setComposerError("");
    setComposer({ note });
  };

  const handleSubmit = async ({ name, text, color }) => {
    const editingNote = composer?.note;
    setSubmitting(true);
    setComposerError("");

    try {
      if (editingNote) {
        const secret = mySecrets[editingNote.id];
        if (!secret) throw new Error("Unauthorized");

        const data = await guestbookApi.editNote({
          id: editingNote.id,
          secret,
          text,
          color,
        });
        const updated = data.message || {};

        setNotes((current) =>
          current.map((note) =>
            note.id === editingNote.id
              ? {
                  ...note,
                  text: updated.text ?? text,
                  color: updated.color ?? color,
                  editedAt: updated.editedAt || new Date().toISOString(),
                }
              : note,
          ),
        );
        setComposer(null);
        pushToast(t("guestbookUpdated"));
      } else {
        let turnstileToken = null;
        if (turnstileEnabled) {
          turnstileToken = await getTurnstileToken();
          if (!turnstileToken) throw new Error("Verification failed");
        }

        const position = pickFreePosition(notes, text);
        const rotation = Math.floor(Math.random() * 7) - 3;
        const data = await guestbookApi.createNote({
          name,
          text,
          color,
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

        setNotes((current) => [created, ...current]);

        if (data.secret && data.message?.id) {
          const nextSecrets = {
            ...mySecrets,
            [data.message.id]: data.secret,
          };
          setMySecrets(nextSecrets);
          saveStoredSecrets(nextSecrets);
          saveStoredName(name);
          setSavedName(name);
          saveStoredPosition(data.message.id, created.x, created.y);
        }

        setComposer(null);
        pushToast(t("guestbookSaved"));
        setBurst({ id: Date.now(), x: created.x, y: created.y });
      }
    } catch (error) {
      setComposerError(mapApiError(error.message, tRef.current));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestDelete = (note) => {
    if (!mySecrets[note.id]) {
      pushToast(t("guestbookUnauthorized"), "error");
      return;
    }
    setPendingDelete(note);
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;

    const secret = mySecrets[pendingDelete.id];
    if (!secret) {
      setPendingDelete(null);
      pushToast(t("guestbookUnauthorized"), "error");
      return;
    }

    setDeleting(true);
    try {
      await guestbookApi.deleteNote({
        id: pendingDelete.id,
        secret,
      });

      setNotes((current) =>
        current.filter((note) => note.id !== pendingDelete.id),
      );

      const nextSecrets = { ...mySecrets };
      delete nextSecrets[pendingDelete.id];
      setMySecrets(nextSecrets);
      saveStoredSecrets(nextSecrets);

      forgetStoredNote(pendingDelete.id);
      applyLiked(likedRef.current.filter((id) => id !== pendingDelete.id));

      setPendingDelete(null);
      pushToast(t("guestbookDeleted"));
    } catch {
      pushToast(t("guestbookDeleteError"), "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section id="guestbook" className="px-6 py-20">
      <div
        className={`mx-auto space-y-4 ${
          expanded && isDesktop ? "max-w-5xl" : "max-w-3xl"
        }`}
      >
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-[26px] font-semibold tracking-[-0.01em] text-white">
                {t("guestbook")}
              </h2>
              {!loading && !loadError && (
                <span className="rounded-full border border-zinc-800 px-2 py-0.5 text-[11px] font-mono text-zinc-400">
                  {t("guestbookNotes", { count: notes.length })}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              {t("guestbookSubtitle")}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {isDesktop && notes.length > 0 && (
              <button
                type="button"
                onClick={() => setExpanded((value) => !value)}
                aria-expanded={expanded}
                aria-controls="guestbook-board"
                aria-label={
                  expanded ? t("guestbookCollapse") : t("guestbookExpand")
                }
                title={expanded ? t("guestbookCollapse") : t("guestbookExpand")}
                className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 text-xs text-zinc-400 transition-colors hover:border-zinc-700 hover:text-white"
              >
                {expanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                <span className="hidden sm:inline">
                  {expanded ? t("guestbookCollapse") : t("guestbookExpand")}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleOpenCreate}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg bg-zinc-100 px-3.5 text-xs font-medium text-zinc-950 shadow-sm transition-colors hover:bg-white"
            >
              <Plus size={10} />
              <span>{t("guestbookAdd")}</span>
            </button>
          </div>
        </div>

        <div
          id="guestbook-board"
          ref={boardRef}
          aria-busy={loading}
          className={`${BOARD_CLASS} border-zinc-800/80 ${
            isDesktop
              ? `select-none ${
                  notes.length === 0
                    ? "h-[340px]"
                    : expanded
                      ? "h-[min(82vh,900px)]"
                      : "h-[clamp(520px,64vh,700px)]"
                }`
              : "flex flex-col gap-3 p-3 sm:p-4"
          }`}
        >
          {loading ? (
            <div
              className={`flex items-center justify-center ${
                isDesktop
                  ? "absolute inset-0"
                  : "min-h-[260px] flex-col gap-3"
              }`}
            >
              <Loader2
                size={18}
                className="animate-spin text-zinc-600"
              />
              <span className="text-xs font-mono text-zinc-400">
                {t("loading")}
              </span>
            </div>
          ) : loadError ? (
            <div
              className={`flex flex-col items-center justify-center gap-3 px-6 text-center ${
                isDesktop ? "absolute inset-0" : "min-h-[260px]"
              }`}
            >
              <p className="text-sm text-zinc-400">{loadError}</p>
              <button
                type="button"
                onClick={loadNotes}
                className="cursor-pointer rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:border-zinc-700 hover:text-white"
              >
                {t("guestbookRetry")}
              </button>
            </div>
          ) : notes.length === 0 ? (
            <div
              className={`flex flex-col items-center justify-center px-6 text-center ${
                isDesktop ? "absolute inset-0" : "min-h-[300px]"
              }`}
            >
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900/60">
                <StickyNoteIcon
                  className={isSeason ? "text-amber-300/90" : "text-zinc-400"}
                  size={16}
                />
              </div>
              <p className="text-sm font-medium text-zinc-300">
                {t("guestbookEmptyTitle")}
              </p>
              <p className="mt-1 max-w-xs text-xs text-zinc-400">
                {t("guestbookEmptyText")}
              </p>
            </div>
          ) : (
            notes.map((note, index) => (
              <StickyNote
                key={note.id}
                note={note}
                theme={getTheme(note.color)}
                isMine={Boolean(mySecrets[note.id])}
                isLiked={likedIds.includes(note.id)}
                isDesktop={isDesktop}
                boardRef={boardRef}
                stackIndex={notes.length - index}
                onToggleLike={handleToggleLike}
                onOpenEdit={handleOpenEdit}
                onDelete={handleRequestDelete}
                onMove={handleMove}
              />
            ))
          )}

          {burst && (
            <ConfettiBurst key={burst.id} x={burst.x} y={burst.y} />
          )}
        </div>
      </div>

      <AnimatePresence>
        {composer && (
          <NoteComposer
            key={composer.note?.id || "new-note"}
            editing={composer.note}
            initialName={savedName}
            submitting={submitting}
            serverError={composerError}
            onClose={() => {
              setComposer(null);
              setComposerError("");
            }}
            onSubmit={handleSubmit}
            onClearError={() => setComposerError("")}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {pendingDelete && (
          <ConfirmDialog
            title={t("guestbookDeleteTitle")}
            description={t("guestbookDeleteText")}
            confirmLabel={t("guestbookDeleteConfirm")}
            busy={deleting}
            onCancel={() => {
              if (!deleting) setPendingDelete(null);
            }}
            onConfirm={handleConfirmDelete}
          />
        )}
      </AnimatePresence>

      <ToastStack toasts={toasts} />
    </section>
  );
}
