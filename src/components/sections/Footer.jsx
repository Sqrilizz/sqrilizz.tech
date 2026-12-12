import { Music2, Snowflake } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  daysUntilNewYear,
  useSeason,
} from "../../context/SeasonContext";

export default function Footer({ onOpenLofi, lofiOpen }) {
  const { t, i18n } = useTranslation();
  const { isSeason, toggleSeason } = useSeason();
  const isJanuary = new Date().getMonth() === 0;
  const days = daysUntilNewYear();

  return (
    <footer className="border-t border-zinc-900 py-8 px-6">
      <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-sm text-zinc-400">
            sqrilizz · {new Date().getFullYear()}
          </span>

          <span className="flex items-center gap-1 font-mono text-[11px]">
            {["en", "ru"].map((lang) => {
              const active = i18n.language?.startsWith(lang);
              return (
                <button
                  key={lang}
                  type="button"
                  onClick={() => i18n.changeLanguage(lang)}
                  aria-pressed={active}
                  className={`cursor-pointer uppercase transition-colors ${
                    active
                      ? "text-zinc-200"
                      : "text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  {lang}
                </button>
              );
            })}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenLofi}
            aria-pressed={lofiOpen}
            aria-label={t("lofiTitle")}
            title={t("lofiTitle")}
            className={`inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-lg border px-3 font-mono text-[11px] transition-colors ${
              lofiOpen
                ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-300"
                : "border-zinc-800 text-zinc-500 hover:border-zinc-700 hover:text-zinc-300"
            }`}
          >
            <Music2 size={12} aria-hidden="true" />
            <span className="hidden sm:inline">lofi</span>
          </button>

          {isSeason && (
            <span className="text-[11px] font-mono text-amber-300/85">
              {isJanuary
                ? t("happyNewYear")
                : t("newYearIn", { days })}
            </span>
          )}

          <button
            type="button"
            onClick={toggleSeason}
            aria-pressed={isSeason}
            aria-label={
              isSeason ? t("seasonToggleOff") : t("seasonToggleOn")
            }
            title={isSeason ? t("seasonToggleOff") : t("seasonToggleOn")}
            className={`inline-flex h-11 w-11 items-center justify-center rounded-lg border transition-colors duration-200 cursor-pointer ${
              isSeason
                ? "border-amber-300/30 bg-amber-300/10 text-amber-300 hover:bg-amber-300/20"
                : "border-zinc-800 text-zinc-600 hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-300"
            }`}
          >
            <Snowflake size={14} />
          </button>
        </div>
      </div>

      <div className="mx-auto mt-10 flex max-w-3xl justify-center">
        <img
          src="/sqrilizz-signature.svg"
          alt=""
          aria-hidden="true"
          loading="lazy"
          className="h-auto w-[230px] max-w-[65%] opacity-50 transition-opacity duration-300 hover:opacity-90"
        />
      </div>
    </footer>
  );
}
