import { useEffect, useId, useRef, useState } from "react";
import { motion } from "framer-motion";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { NOTE_COLORS, getTheme } from "./utils";

const MAX_LENGTH = 160;

export default function NoteComposer({
  editing,
  initialName,
  submitting,
  serverError,
  onClose,
  onSubmit,
  onClearError,
}) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  const nameRef = useRef(null);
  const textRef = useRef(null);
  const formRef = useRef(null);
  const closeRef = useRef(onClose);
  const titleId = useId();
  const errorId = useId();

  const [name, setName] = useState(editing?.name || initialName || "");
  const [text, setText] = useState(editing?.text || "");
  const [color, setColor] = useState(editing?.color || "yellow");
  const [localError, setLocalError] = useState("");

  closeRef.current = onClose;
  const initialNameRef = useRef(name);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement;
    document.body.style.overflow = "hidden";

    const focusTarget = initialNameRef.current.trim()
      ? textRef.current
      : nameRef.current;
    focusTarget?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }

      if (event.key !== "Tab") return;

      const focusables = Array.from(
        dialogRef.current?.querySelectorAll(
          'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [href]',
        ) || [],
      ).filter((element) => element.offsetParent !== null);

      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  const errorMessage = localError || serverError;
  const theme = getTheme(color);

  const handleSubmit = (event) => {
    event.preventDefault();
    setLocalError("");

    if (!name.trim()) {
      setLocalError(t("guestbookNameRequired"));
      nameRef.current?.focus();
      return;
    }

    const trimmedText = text.trim();
    if (trimmedText.length < 2) {
      setLocalError(t("guestbookTooShort"));
      textRef.current?.focus();
      return;
    }

    if (trimmedText.length > MAX_LENGTH) {
      setLocalError(t("guestbookTooLong"));
      return;
    }

    onSubmit({ name: name.trim(), text: trimmedText, color });
  };

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={errorMessage ? errorId : undefined}
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 10 }}
        transition={{ duration: 0.2 }}
        className="relative w-full max-w-md overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl"
      >
          <div
            aria-hidden="true"
            className="h-1 w-full bg-gradient-to-r from-amber-300/70 via-emerald-300/60 to-sky-300/60"
          />

          <div className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3
                  id={titleId}
                  className="text-sm font-medium text-white"
                >
                  {editing ? t("guestbookEditTitle") : t("guestbookNewTitle")}
                </h3>
                {editing && (
                  <p className="mt-0.5 truncate text-[11px] text-zinc-400">
                    {editing.name}: {editing.text}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t("guestbookCancel")}
                className="cursor-pointer rounded-md p-1.5 text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-white"
              >
                <X size={13} />
              </button>
            </div>

            <form
              ref={formRef}
              onSubmit={handleSubmit}
              className="space-y-3.5"
            >
              <div>
                <label
                  htmlFor="guestbook-name"
                  className="mb-1.5 block text-[11px] font-mono uppercase tracking-wider text-zinc-400"
                >
                  {t("guestbookNameLabel")}
                </label>
                <input
                  ref={nameRef}
                  id="guestbook-name"
                  type="text"
                  required
                  maxLength={30}
                  value={name}
                  disabled={Boolean(editing)}
                  onChange={(event) => {
                    setName(event.target.value);
                    setLocalError("");
                    onClearError?.();
                  }}
                  placeholder={t("guestbookNamePlaceholder")}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white placeholder-zinc-600 transition-colors focus:border-amber-300/40 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>

              <div>
                <span className="mb-1.5 block text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                  {t("guestbookColorLabel")}
                </span>
                <div
                  role="radiogroup"
                  aria-label={t("guestbookColorLabel")}
                  className="flex items-center gap-2"
                >
                  {NOTE_COLORS.map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      role="radio"
                      aria-checked={color === option.key}
                      aria-label={t(option.labelKey)}
                      title={t(option.labelKey)}
                      onClick={() => {
                        setColor(option.key);
                        setLocalError("");
                        onClearError?.();
                      }}
                      className={`h-7 w-7 cursor-pointer rounded-full transition-transform ${
                        option.dot
                      } ${
                        color === option.key
                          ? "scale-110 ring-2 ring-white ring-offset-2 ring-offset-zinc-900"
                          : "opacity-70 hover:scale-105 hover:opacity-100"
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="guestbook-message"
                  className="mb-1.5 block text-[11px] font-mono uppercase tracking-wider text-zinc-400"
                >
                  {t("guestbookMessageLabel")}
                </label>
                <div className="relative">
                  <textarea
                    ref={textRef}
                    id="guestbook-message"
                    required
                    rows={3}
                    maxLength={MAX_LENGTH}
                    value={text}
                    onChange={(event) => {
                      setText(event.target.value);
                      setLocalError("");
                      onClearError?.();
                    }}
                    onKeyDown={(event) => {
                      if (
                        (event.metaKey || event.ctrlKey) &&
                        event.key === "Enter"
                      ) {
                        event.preventDefault();
                        formRef.current?.requestSubmit();
                      }
                    }}
                    placeholder={t("guestbookMessagePlaceholder")}
                    className="w-full resize-none rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white placeholder-zinc-600 transition-colors focus:border-amber-300/40 focus:outline-none"
                  />
                  <span
                    className={`absolute bottom-2 right-2.5 font-mono text-[11px] ${
                      text.length > MAX_LENGTH - 20
                        ? "text-amber-300/80"
                        : "text-zinc-400"
                    }`}
                  >
                    {text.length}/{MAX_LENGTH}
                  </span>
                </div>
              </div>

              <div
                className={`rounded-lg border p-2.5 ${theme.bg} ${theme.border} ${theme.text}`}
              >
                <p className="mb-1 text-[11px] font-mono uppercase tracking-wider opacity-50">
                  {editing ? t("guestbookEditTitle") : t("guestbookNewTitle")}
                </p>
                <p className="line-clamp-2 min-h-[1.5rem] whitespace-pre-line break-words text-xs leading-snug">
                  {text.trim() || t("guestbookMessagePlaceholder")}
                </p>
                <div className="mt-1 text-right text-[10px] font-mono opacity-50">
                  {name.trim() || t("guestbookNamePlaceholder")}
                </div>
              </div>

              {errorMessage && (
                <p
                  id={errorId}
                  role="alert"
                  className="rounded-md border border-rose-900/60 bg-rose-950/40 px-2.5 py-1.5 text-xs leading-snug text-rose-300"
                >
                  {errorMessage}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="cursor-pointer rounded-lg px-3 py-1.5 text-xs text-zinc-400 transition-colors hover:text-white"
                >
                  {t("guestbookCancel")}
                </button>
                <button
                  type="submit"
                  disabled={submitting || !text.trim() || !name.trim()}
                  className="cursor-pointer rounded-lg bg-zinc-100 px-4 py-1.5 text-xs font-medium text-zinc-950 transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {submitting
                    ? t("guestbookSaving")
                    : t("guestbookSave")}
                </button>
              </div>
            </form>
          </div>
        </motion.div>
      </motion.div>
  );
}
