import { motion } from "framer-motion";
import { Mail } from "lucide-react";
import { SiDiscord, SiTelegram } from "react-icons/si";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { copyText } from "../../utils/clipboard";
import { CONTACT_EMAIL } from "../../config/contact";

export default function ContactSection() {
  const { t } = useTranslation();
  const [visitorCount, setVisitorCount] = useState(null);
  const [copyState, setCopyState] = useState("idle");
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => clearTimeout(copyTimerRef.current);
  }, []);

  const handleDiscordClick = async () => {
    const copied = await copyText("sqrilizz");
    setCopyState(copied ? "copied" : "error");
    clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopyState("idle"), 2400);
  };

  const contacts = [
    {
      icon: SiTelegram,
      label: "Telegram",
      value: "@sqrilizz",
      href: "https://t.me/sqrilizz",
    },
    {
      icon: Mail,
      label: "Email",
      value: CONTACT_EMAIL,
      href: `mailto:${CONTACT_EMAIL}`,
    },
    {
      icon: SiDiscord,
      label: "Discord",
      value: "sqrilizz",
      onClick: handleDiscordClick,
      isCopied: copyState === "copied",
      isError: copyState === "error",
    },
  ];

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/visitor", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Visitor counter unavailable");
        return response.json();
      })
      .then((data) => {
        if (data.success && typeof data.totalCount === "number") {
          setVisitorCount(data.totalCount);
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, []);

  return (
    <section id="contact" className="py-20 px-6">
      <div className="mx-auto max-w-3xl">
        <motion.h2
          className="mb-8 text-[26px] font-semibold tracking-[-0.01em] text-white"
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.5 }}
        >
          {t("contactTitle")}
        </motion.h2>

        <motion.div
          className="flex flex-col gap-3 sm:flex-row"
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.5 }}
        >
          {contacts.map((contact) => {
            const isButton = Boolean(contact.onClick);
            const Tag = isButton ? "button" : "a";
            const props = isButton
              ? { type: "button", onClick: contact.onClick }
              : {
                  href: contact.href,
                  target: contact.href.startsWith("http")
                    ? "_blank"
                    : undefined,
                  rel: contact.href.startsWith("http")
                    ? "noopener noreferrer"
                    : undefined,
                };

            return (
              <Tag
                key={contact.label}
                {...props}
                aria-label={isButton ? t("copyDiscord") : undefined}
                className={`group flex min-h-[76px] flex-1 cursor-pointer items-center gap-3 rounded-xl border px-5 py-4 text-left transition-colors duration-200 ${
                  contact.isCopied
                    ? "border-emerald-500/50 bg-emerald-950/20"
                    : contact.isError
                      ? "border-red-500/50 bg-red-950/20"
                      : "border-zinc-800/70 bg-zinc-900/40 hover:border-zinc-700 hover:bg-zinc-900/60"
                }`}
              >
                <contact.icon
                  aria-hidden="true"
                  className={`shrink-0 transition-colors duration-200 ${
                    contact.isCopied
                      ? "text-emerald-400"
                      : contact.isError
                        ? "text-red-400"
                        : "text-zinc-500 group-hover:text-white"
                  }`}
                  size={18}
                />
                <div className="min-w-0">
                  <div
                    className={`font-mono text-[11px] uppercase tracking-[0.12em] transition-colors ${
                      contact.isCopied
                        ? "font-semibold text-emerald-400"
                        : contact.isError
                          ? "font-semibold text-red-400"
                          : "text-zinc-500"
                    }`}
                  >
                    {contact.isCopied
                      ? t("copied")
                      : contact.isError
                        ? t("copyFailed")
                        : contact.label}
                  </div>
                  <div className="truncate font-mono text-[13px] text-zinc-300">
                    {contact.value}
                  </div>
                </div>
              </Tag>
            );
          })}
        </motion.div>

        <span className="sr-only" aria-live="polite">
          {copyState === "copied"
            ? t("copied")
            : copyState === "error"
              ? t("copyFailed")
              : ""}
        </span>

        {visitorCount !== null && visitorCount > 0 && (
          <motion.p
            className="mt-10 text-sm text-zinc-500"
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            transition={{ delay: 0.2 }}
          >
            {visitorCount.toLocaleString()} {t("visitors")}
          </motion.p>
        )}
      </div>
    </section>
  );
}
