import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { SiElixir, SiRust } from "react-icons/si";
import { useAge } from "../../hooks/useAge";
import { useLocalTime } from "../../hooks/useLocalTime";
import DiscordPresence from "../ui/DiscordPresence";
import NowPlayingLyrics from "../ui/NowPlayingLyrics";
import LocationLink from "../ui/LocationLink";
import InlineChip from "../ui/InlineChip";

const stack = [
  { name: "Rust", icon: SiRust, color: "#E2714A" },
  { name: "Elixir", icon: SiElixir, color: "#8E6DA8", hintKey: "elixirHint" },
];

const fadeUp = {
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.4 },
};

export default function AboutSection() {
  const { t } = useTranslation();
  const age = useAge("2011-07-09");
  const time = useLocalTime();

  return (
    <section id="about" className="py-20 px-6">
      <div className="max-w-3xl mx-auto">
        <motion.h2
          className="text-[26px] font-semibold tracking-[-0.01em] text-white mb-8"
          {...fadeUp}
        >
          {t("aboutTitle")}
        </motion.h2>

        <div className="grid grid-cols-1 gap-8 md:grid-cols-5 md:items-start">
          <motion.div className="md:col-span-3" {...fadeUp}>
            <p className="text-[15px] leading-[1.9] text-zinc-200 sm:text-base">
              {t("aboutIntroA")}
              <LocationLink
                variant="chip"
                label={t("aboutCityInline")}
                place={t("heroLocation")}
                meta={time}
              />
              {t("aboutIntroB")}
            </p>

            <p className="mt-4 text-sm leading-[1.95] text-zinc-400">
              {t("aboutStackA")}
              {stack.map((item, index) => (
                <span key={item.name}>
                  {index > 0 && " "}
                  <InlineChip
                    icon={item.icon}
                    iconColor={item.color}
                    hint={item.hintKey ? t(item.hintKey) : undefined}
                  >
                    {item.name}
                  </InlineChip>
                </span>
              ))}
              {t("aboutStackB")}
            </p>

            <p className="mt-4 text-sm leading-[1.95] text-zinc-400">
              {t("aboutP3")}
              <span className="group relative cursor-help underline decoration-zinc-500 decoration-dotted underline-offset-4 transition-colors hover:text-zinc-100 hover:decoration-zinc-300">
                {t("aboutWorkClaim")}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-full right-0 z-30 mb-2 hidden translate-y-1 whitespace-nowrap rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 font-sans text-[11px] text-zinc-300 opacity-0 shadow-xl transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100 md:block"
                >
                  {t("aboutJokeHint")}
                </span>
              </span>
              .
            </p>

            <div className="mt-5">
              <span className="group relative inline-flex cursor-help items-center gap-1.5 font-mono text-[11px] text-zinc-400">
                <span className="h-1.5 w-1.5 rounded-full bg-zinc-600" />
                <span>
                  {age.toFixed(2)} {t("yearsAlive")}
                </span>
                <span className="pointer-events-none absolute bottom-full left-0 mb-2 whitespace-nowrap rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 font-sans text-[11px] text-zinc-300 opacity-0 shadow-xl transition-opacity group-hover:opacity-100">
                  July 9, 2011
                </span>
              </span>
            </div>
          </motion.div>

          <motion.div
            className="md:col-span-2"
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.4, delay: 0.08 }}
          >
            <div className="mb-2.5 flex items-center gap-2">
              <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                {t("currentlyDoing")}
              </span>
            </div>
            <DiscordPresence />
            <NowPlayingLyrics />
          </motion.div>
        </div>
      </div>
    </section>
  );
}
