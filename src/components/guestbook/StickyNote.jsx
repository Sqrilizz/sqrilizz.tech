import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { Heart, Pencil, Trash2 } from "lucide-react";
import { formatRelativeTime } from "./utils";

export default function StickyNote({
  note,
  theme,
  isMine,
  isLiked,
  isDesktop,
  boardRef,
  stackIndex = 1,
  onToggleLike,
  onOpenEdit,
  onDelete,
  onMove,
}) {
  const { t, i18n } = useTranslation();
  const noteRef = useRef(null);
  const [dragKey, setDragKey] = useState(0);
  const locale = i18n.language?.startsWith("ru") ? "ru" : "en";
  const canDrag = isDesktop && isMine;

  const handleDragEnd = () => {
    if (!noteRef.current || !boardRef.current) return;

    const boardRect = boardRef.current.getBoundingClientRect();
    const noteRect = noteRef.current.getBoundingClientRect();

    if (!boardRect.width || !boardRect.height) return;

    const left = noteRect.left - boardRect.left;
    const top = noteRect.top - boardRect.top;
    const x = Math.round(
      Math.max(2, Math.min(70, (left / boardRect.width) * 100)),
    );
    const y = Math.round(
      Math.max(2, Math.min(66, (top / boardRect.height) * 100)),
    );

    setDragKey((key) => key + 1);
    onMove(note.id, x, y);
  };

  const style = isDesktop
    ? {
        position: "absolute",
        left: `${note.x}%`,
        top: `${note.y}%`,
        rotate: `${note.rotation}deg`,
        zIndex: stackIndex,
      }
    : { rotate: "0deg" };

  return (
    <motion.article
      key={`${note.id}-${dragKey}`}
      ref={noteRef}
      drag={canDrag}
      dragConstraints={boardRef}
      dragElastic={0}
      dragMomentum={false}
      onDragEnd={canDrag ? handleDragEnd : undefined}
      initial={{ scale: 0.94, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      whileHover={
        canDrag
          ? { scale: 1.035, zIndex: 60 }
          : isDesktop
            ? { zIndex: 55 }
            : {}
      }
      whileDrag={{
        scale: 1.05,
        rotate: 0,
        zIndex: 70,
        cursor: "grabbing",
      }}
      style={style}
      className={`group/note ${
        isDesktop ? "w-52" : "w-full"
      } rounded-md border p-3.5 shadow-[0_8px_20px_rgba(0,0,0,0.35)] transition-shadow select-none sm:p-4 ${
        theme.bg
      } ${theme.border} ${theme.text} ${
        canDrag
          ? "cursor-grab active:cursor-grabbing hover:shadow-[0_12px_28px_rgba(0,0,0,0.5)]"
          : "cursor-default"
      }`}
      title={canDrag ? t("guestbookDragHint") : undefined}
    >
      <div
        className={`absolute -top-2 left-1/2 h-3.5 w-10 -translate-x-1/2 rotate-[-1deg] rounded-[1px] ${theme.tape} pointer-events-none`}
      />

      {isMine && (
        <div
          className={`absolute right-1 top-1 flex items-center gap-1 transition-opacity ${
            isDesktop
              ? "opacity-0 group-hover/note:opacity-100 focus-within:opacity-100"
              : "opacity-100"
          }`}
        >
          <button
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onOpenEdit(note);
            }}
            aria-label={t("guestbookEditAria")}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded bg-black/10 text-black/70 transition-colors hover:bg-black/20 hover:text-black"
          >
            <Pencil size={10} />
          </button>
          <button
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onDelete(note);
            }}
            aria-label={t("guestbookDeleteAria")}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded bg-black/10 text-black/70 transition-colors hover:bg-rose-500 hover:text-white"
          >
            <Trash2 size={10} />
          </button>
        </div>
      )}

      <p
        className={`mb-3 mt-1 whitespace-pre-line break-words text-[13px] font-normal leading-snug pointer-events-none sm:text-sm ${
          isMine ? "pr-12" : ""
        }`}
      >
        {note.text}
      </p>

      <div className="flex items-center justify-between gap-2 border-t border-black/10 pt-1.5 text-[11px]">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onToggleLike(note.id);
            }}
            aria-label={
              isLiked ? t("guestbookUnlikeAria") : t("guestbookLikeAria")
            }
            aria-pressed={isLiked}
            className={`inline-flex cursor-pointer items-center gap-1 transition-transform active:scale-90 ${
              isLiked
                ? "font-semibold text-rose-600"
                : "text-black/60 hover:text-black"
            }`}
          >
            <motion.span
              key={isLiked ? "liked" : "unliked"}
              initial={{ scale: 1 }}
              animate={{ scale: [1, 1.3, 1] }}
              transition={{ duration: 0.24 }}
              className="inline-flex"
            >
              {isLiked ? (
                <Heart size={11} className="text-rose-500" fill="currentColor" />
              ) : (
                <Heart size={11} />
              )}
            </motion.span>
            <span className="font-mono text-[11px]">{note.likes || 0}</span>
          </button>
          <span className="min-w-0 flex-1 truncate font-semibold">
            {note.name}
          </span>
          {note.editedAt && (
            <span
              className="shrink-0 opacity-50"
              title={`${t("guestbookEdited")} ${new Date(
                note.editedAt,
              ).toLocaleString(locale)}`}
            >
              <Pencil size={9} aria-hidden="true" />
            </span>
          )}
        </div>
        <span className={`shrink-0 font-mono ${theme.meta}`}>
          {formatRelativeTime(note.date, locale)}
        </span>
      </div>
    </motion.article>
  );
}
