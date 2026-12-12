import { useState } from "react";
import { useTranslation } from "react-i18next";
import HeroSection from "./HeroSection";
import AboutSection from "./AboutSection";
import ProjectsSection from "./ProjectsSection";
import SetupSection from "./SetupSection";
import GuestbookSection from "./GuestbookSection";
import ContactSection from "./ContactSection";
import Footer from "./Footer";
import Snowfall from "../ui/Snowfall";
import LofiPlayer from "../ui/LofiPlayer";
import { useSeason } from "../../context/SeasonContext";
import { useGitHubCommits } from "../../hooks/useGitHubCommits";

export default function PageLayout() {
  const { t } = useTranslation();
  const { isSeason } = useSeason();
  const commits = useGitHubCommits();
  const [lofiOpen, setLofiOpen] = useState(false);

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

      <main id="main-content" tabIndex={-1} className="relative z-10 outline-none">
        <HeroSection commits={commits} />
        <AboutSection />
        <ProjectsSection commits={commits} />
        <SetupSection />
        <GuestbookSection />
        <ContactSection />
      </main>

      <div className="relative z-10">
        <Footer
          onOpenLofi={() => setLofiOpen((open) => !open)}
          lofiOpen={lofiOpen}
        />
      </div>

      <LofiPlayer open={lofiOpen} onClose={() => setLofiOpen(false)} />
    </div>
  );
}
