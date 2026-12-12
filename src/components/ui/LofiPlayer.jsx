import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";

export default function LofiPlayer({ open, onClose }) {
  const { t } = useTranslation();

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={{ duration: 0.2 }}
          className="fixed bottom-4 right-4 z-50 w-[300px] overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/95 shadow-2xl backdrop-blur-sm sm:w-[340px]"
          aria-label={t("lofiTitle")}
        >
          <div className="flex items-center justify-between gap-2 px-3 py-2">
            <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
              {t("lofiTitle")}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("lofiClose")}
              className="grid h-7 w-7 cursor-pointer place-items-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-900 hover:text-zinc-200"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>

          <div className="aspect-video border-t border-zinc-800/70 bg-zinc-900">
            <iframe
              src="https://www.youtube-nocookie.com/embed/lTRiuFIWV54?autoplay=1&rel=0"
              title={t("lofiTitle")}
              allow="autoplay; encrypted-media; picture-in-picture; clipboard-write"
              allowFullScreen
              className="h-full w-full"
            />
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
