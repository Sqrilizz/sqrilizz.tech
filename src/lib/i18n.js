import en from "../locales/en.json";
import ru from "../locales/ru.json";

const dictionaries = { en, ru };

export function createTranslator(lang) {
  const dictionary = dictionaries[lang] || dictionaries.en;
  const pluralRules = new Intl.PluralRules(lang);

  function t(key, vars = {}) {
    let template = dictionary[key];
    if (typeof vars.count === "number") {
      const category = pluralRules.select(vars.count);
      template =
        dictionary[`${key}_${category}`] ??
        dictionary[`${key}_other`] ??
        template;
    }
    if (typeof template !== "string") return key;
    return template.replace(/\{\{(\w+)\}\}/g, (match, name) =>
      name in vars ? String(vars[name]) : match,
    );
  }

  t.raw = (key) =>
    dictionary[key] ?? (lang === "ru" ? en[key] : undefined) ?? key;
  t.dictSubset = (keys) => {
    const subset = {};
    for (const key of keys) subset[key] = dictionary[key] ?? en[key];
    return subset;
  };

  return t;
}

export function getRoles(lang) {
  const roles = (dictionaries[lang] || dictionaries.en).roles;
  return Array.isArray(roles) && roles.length > 0
    ? roles
    : dictionaries.en.roles;
}
