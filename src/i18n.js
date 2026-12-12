import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";
import ru from "./locales/ru.json";

function updateDocumentLanguage(language) {
  document.documentElement.lang = language;
  document.title = i18n.t("metaTitle");

  const description = document.querySelector('meta[name="description"]');
  description?.setAttribute("content", i18n.t("metaDescription"));
}

const LANG_KEY = "sqrilizz:lang";

function storedLanguage() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === "ru" || saved === "en") return saved;
  } catch {}
  return "en";
}

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ru: { translation: ru } },
  lng: storedLanguage(),
  fallbackLng: "en",
  interpolation: { escapeValue: false },
});

i18n.on("languageChanged", (language) => {
  updateDocumentLanguage(language);
  try {
    localStorage.setItem(LANG_KEY, language.startsWith("ru") ? "ru" : "en");
  } catch {}
});
updateDocumentLanguage(i18n.language);

export default i18n;
