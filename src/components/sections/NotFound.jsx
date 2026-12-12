import { useEffect } from "react";
import { useTranslation } from "react-i18next";

const SECTIONS = ["about", "projects", "setup", "guestbook", "contact"];
const QUIPS = ["notFoundQuip1", "notFoundQuip2", "notFoundQuip3"];

export default function NotFound() {
  const { t } = useTranslation();

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${t("notFoundTitle")} — Sqrilizz`;

    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex";
    document.head.appendChild(meta);

    return () => {
      document.title = previousTitle;
      meta.remove();
    };
  }, [t]);

  const quip = t(QUIPS[Math.floor(Math.random() * QUIPS.length)]);
  const path = window.location.pathname;

  const goSomewhere = () => {
    const section = SECTIONS[Math.floor(Math.random() * SECTIONS.length)];
    window.location.href = `/#${section}`;
  };

  return (
    <main className="flex min-h-screen items-center px-6 py-20">
      <div className="mx-auto w-full max-w-3xl">
        <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-zinc-500">
          404
        </span>

        <h1 className="mt-3 text-[40px] font-semibold leading-[1.05] tracking-[-0.03em] text-white md:text-[64px]">
          {t("notFoundTitle")}
        </h1>

        <p className="mt-4 max-w-md text-sm leading-relaxed text-zinc-400">
          {t("notFoundText")}
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-2">
          <a
            href="/"
            className="inline-flex h-11 items-center rounded-lg border border-zinc-700 bg-zinc-900/60 px-4 font-mono text-[11px] uppercase tracking-wider text-zinc-100 transition-colors hover:border-zinc-600 hover:bg-zinc-800"
          >
            {t("notFoundBack")}
          </a>
          <button
            type="button"
            onClick={goSomewhere}
            className="inline-flex h-11 cursor-pointer items-center rounded-lg border border-zinc-800 px-4 font-mono text-[11px] uppercase tracking-wider text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-200"
          >
            {t("notFoundRandom")}
          </button>
        </div>

        <div className="mt-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-6">
          <figure className="w-[190px] shrink-0 -rotate-2 self-start">
            <img
              src="/raid.jpg"
              alt=""
              width="640"
              height="640"
              loading="lazy"
              className="w-full rounded-lg border border-zinc-800/70 opacity-90"
            />
          </figure>

          <div className="min-w-0 pb-1">
            <p className="truncate font-mono text-[11px] text-zinc-500">
              GET <span className="text-zinc-300">{path}</span> → 404
            </p>
            <p className="mt-2 max-w-xs text-sm leading-relaxed text-zinc-400">
              {quip}
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
