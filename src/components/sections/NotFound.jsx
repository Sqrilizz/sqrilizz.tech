import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

const SECTIONS = ["about", "projects", "setup", "guestbook", "contact"];
const QUIPS = ["notFoundQuip1", "notFoundQuip2", "notFoundQuip3"];

export default function NotFound() {
  const { t } = useTranslation();
  const [lost, setLost] = useState(undefined);
  const counted = useRef(false);

  useEffect(() => {
    if (counted.current) return;
    counted.current = true;

    const controller = new AbortController();
    fetch("/api/not-found", { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data?.success && typeof data.hits === "number") setLost(data.hits);
      })
      .catch(() => setLost(null));

    return () => controller.abort();
  }, []);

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
    <main className="relative flex min-h-screen items-center overflow-hidden px-6 py-20">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <img
          src="/404.gif"
          alt=""
          className="h-full w-full object-cover opacity-45 motion-reduce:hidden"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/85 to-zinc-950/35" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-zinc-950 to-transparent" />
      </div>

      <div className="relative mx-auto w-full max-w-3xl">
        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -left-2 -top-16 select-none font-mono text-[112px] font-semibold leading-none tracking-[-0.06em] text-white/[0.05] md:-top-24 md:text-[164px]"
          >
            404
          </span>

          <span className="relative font-mono text-[11px] uppercase tracking-[0.18em] text-zinc-300">
            {t("notFoundLabel")}
          </span>

          <h1 className="relative mt-3 text-[40px] font-semibold leading-[1.02] tracking-[-0.03em] text-white md:text-[64px]">
            {t("notFoundTitle")}
          </h1>
        </div>

        <p className="mt-4 max-w-md text-sm leading-relaxed text-zinc-300">
          {t("notFoundText")}
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-2">
          <a
            href="/"
            className="inline-flex h-11 items-center rounded-lg border border-zinc-600 bg-zinc-100/95 px-4 font-mono text-[11px] uppercase tracking-wider text-zinc-950 transition-colors hover:bg-white"
          >
            {t("notFoundBack")}
          </a>
          <button
            type="button"
            onClick={goSomewhere}
            className="inline-flex h-11 cursor-pointer items-center rounded-lg border border-zinc-700 bg-zinc-950/60 px-4 font-mono text-[11px] uppercase tracking-wider text-zinc-200 backdrop-blur-sm transition-colors hover:border-zinc-500 hover:text-white"
          >
            {t("notFoundRandom")}
          </button>
        </div>

        <div className="mt-8 w-full max-w-[420px]">
          <div className="aspect-video overflow-hidden rounded-xl border border-zinc-700/70 bg-zinc-950/70">
            <iframe
              src="https://www.youtube-nocookie.com/embed/lTRiuFIWV54?rel=0"
              title={t("notFoundRadio")}
              allow="autoplay; encrypted-media; picture-in-picture; clipboard-write"
              allowFullScreen
              className="h-full w-full"
            />
          </div>
          <p className="mt-2 font-mono text-[11px] text-zinc-400">
            {t("notFoundCaption")}
          </p>
        </div>

        <div className="mt-10 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/10 pt-4 font-mono text-[11px] text-zinc-400">
          <span className="truncate">
            GET <span className="text-zinc-200">{path}</span> → 404
          </span>
          <span aria-hidden="true" className="text-zinc-700">
            ·
          </span>
          {lost !== null && (
            <span className="tabular-nums">
              {lost === undefined
                ? t("notFoundCounting")
                : t("notFoundLost", { count: lost })}
            </span>
          )}
        </div>
        <p className="mt-2 max-w-sm text-sm leading-relaxed text-zinc-400">
          {quip}
        </p>
      </div>
    </main>
  );
}
