import { motion } from "framer-motion";
import { ArrowLeft, Award, ExternalLink, FileText, Lock, Maximize2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { certificates } from "../../config/certificates";
import { useSeason } from "../../context/SeasonContext";
import Snowfall from "../ui/Snowfall";
import Footer from "./Footer";

const sortedCertificates = [...certificates].sort((a, b) =>
  b.date.localeCompare(a.date),
);

const fadeUp = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.45, ease: "easeOut" },
};

function formatDate(date, language) {
  return new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

export default function CertificatesPage() {
  const { t, i18n } = useTranslation();
  const { isSeason } = useSeason();
  const [previewCertificate, setPreviewCertificate] = useState(null);

  useEffect(() => {
    const previousTitle = document.title;
    const description = document.querySelector('meta[name="description"]');
    const previousDescription = description?.getAttribute("content");

    document.title = `${t("certificatesPageTitle")} — Sqrilizz`;
    description?.setAttribute("content", t("certificatesPageDescription"));

    return () => {
      document.title = previousTitle;
      if (description && previousDescription !== null) {
        description.setAttribute("content", previousDescription);
      }
    };
  }, [t]);

  useEffect(() => {
    if (!previewCertificate) return undefined;

    const onKeyDown = (event) => {
      if (event.key === "Escape") setPreviewCertificate(null);
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [previewCertificate]);

  return (
    <div
      className={`relative min-h-screen bg-zinc-950 ${
        isSeason ? "season" : ""
      }`}
    >
      <a href="#main-content" className="skip-link">
        {t("skipToContent")}
      </a>

      {isSeason && <Snowfall />}

      <main
        id="main-content"
        tabIndex={-1}
        className="relative z-10 mx-auto max-w-3xl px-6 py-16 outline-none sm:py-20"
      >
        <motion.div {...fadeUp}>
          <a
            href="/"
            className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-zinc-500 transition-colors hover:text-zinc-200"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            {t("certificatesBack")}
          </a>

          <div className="mt-8 flex items-end justify-between gap-4">
            <div>
              <h1 className="text-[40px] font-semibold leading-[1.05] tracking-[-0.03em] text-white md:text-[52px]">
                {t("certificatesTitle")}
              </h1>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-zinc-400">
                {t("certificatesSubtitle")}
              </p>
            </div>
            <span className="hidden shrink-0 font-mono text-[11px] uppercase tracking-[0.16em] text-zinc-500 sm:block">
              {t("certificatesCount", { count: sortedCertificates.length })}
            </span>
          </div>
          <div className="mt-6 flex items-start gap-3 rounded-lg border border-zinc-800/70 bg-zinc-900/40 px-4 py-3">
            <Lock
              size={14}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-zinc-500"
            />
            <p className="text-xs leading-relaxed text-zinc-400">
              {t("certificatesPrivacyNote")}
            </p>
          </div>
        </motion.div>

        <div className="mt-8 space-y-5">
          {sortedCertificates.map((certificate, index) => (
            <motion.article
              key={certificate.id}
              initial={fadeUp.initial}
              animate={fadeUp.animate}
              transition={{ ...fadeUp.transition, delay: index * 0.06 }}
              className="overflow-hidden rounded-xl border border-zinc-800/70 bg-zinc-900/40 transition-colors hover:border-zinc-700/80"
            >
              <div className="flex flex-col md:flex-row">
                <button
                  type="button"
                  onClick={() => setPreviewCertificate(certificate)}
                  aria-label={`${t("certificatesPreview")}: ${certificate.title}`}
                  className="group relative block w-full cursor-pointer overflow-hidden border-b border-zinc-800/70 bg-zinc-100 md:w-[58%] md:shrink-0 md:border-b-0 md:border-r"
                >
                  <img
                    src={certificate.image}
                    alt={`${certificate.title} — ${certificate.issuer}`}
                    loading="lazy"
                    className="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                  />
                  <span className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-300/60 bg-zinc-950/60 text-zinc-100 opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100">
                    <Maximize2 size={13} aria-hidden="true" />
                  </span>
                </button>

                <div className="flex flex-1 flex-col justify-between gap-6 p-5 sm:p-6">
                  <div>
                    <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-zinc-500">
                      <Award size={13} aria-hidden="true" className="text-zinc-600" />
                      {certificate.issuer}
                    </div>
                    <h2 className="mt-2.5 text-xl font-semibold tracking-[-0.01em] text-white">
                      {certificate.title}
                    </h2>

                    <dl className="mt-5 space-y-2 font-mono text-[11px]">
                      <div className="flex justify-between gap-4 border-t border-white/5 pt-2">
                        <dt className="uppercase tracking-wider text-zinc-500">
                          {t("certificatesEarned")}
                        </dt>
                        <dd className="text-zinc-300">
                          {formatDate(certificate.date, i18n.language)}
                        </dd>
                      </div>
                      {certificate.credentialId && (
                        <div className="flex justify-between gap-4 border-t border-white/5 pt-2">
                          <dt className="uppercase tracking-wider text-zinc-500">
                            {t("certificatesCredential")}
                          </dt>
                          <dd className="truncate text-right text-zinc-300">
                            {certificate.credentialId}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {certificate.verifyUrl && (
                      <a
                        href={certificate.verifyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center gap-2 rounded-lg border border-zinc-600 bg-zinc-100/95 px-3 font-mono text-[11px] uppercase tracking-wider text-zinc-950 transition-colors hover:bg-white"
                      >
                        {t("certificatesVerify")}
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    )}
                    {certificate.file && (
                      <a
                        href={certificate.file}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-950/60 px-3 font-mono text-[11px] uppercase tracking-wider text-zinc-200 transition-colors hover:border-zinc-500 hover:text-white"
                      >
                        <FileText size={12} aria-hidden="true" />
                        {t("certificatesOpen")}
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </motion.article>
          ))}
        </div>
      </main>

      <div className="relative z-10">
        <Footer />
      </div>

      {previewCertificate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewCertificate.title}
          onClick={() => setPreviewCertificate(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/90 p-4 backdrop-blur-sm sm:p-8"
        >
          <div
            className="w-full max-w-4xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-zinc-400">
                  {previewCertificate.issuer}
                </p>
                <p className="truncate text-sm text-zinc-200">
                  {previewCertificate.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewCertificate(null)}
                aria-label={t("certificatesClose")}
                title={t("certificatesClose")}
                className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900/80 text-zinc-300 transition-colors hover:border-zinc-500 hover:text-white"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <img
              src={previewCertificate.image}
              alt={`${previewCertificate.title} — ${previewCertificate.issuer}`}
              className="max-h-[76vh] w-full rounded-xl border border-zinc-800 bg-zinc-100 object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
