import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { swahili } from "./swahili";

type Language = "en" | "sw";
type Translator = (message: string, values?: Record<string, string>) => string;
const storageKey = "urithi-language";
const interpolate = (message: string, values?: Record<string, string>) =>
  values ? message.replace(/\{(\w+)\}/g, (token, key) => values[key] ?? token) : message;
const english: Translator = (message, values) => interpolate(message, values);
const kiswahili: Translator = (message, values) =>
  interpolate(Object.hasOwn(swahili, message) ? swahili[message] : message, values);

const LanguageContext = createContext<{
  language: Language;
  setLanguage: (language: Language) => void;
  t: Translator;
}>({ language: "en", setLanguage: () => {}, t: english });

function readLanguage(): Language {
  try {
    return sessionStorage.getItem(storageKey) === "sw" ? "sw" : "en";
  } catch {
    return "en";
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(readLanguage);
  const t = language === "sw" ? kiswahili : english;
  useEffect(() => {
    document.documentElement.lang = language === "sw" ? "sw-KE" : "en-KE";
    document.title = `Urithi — ${t("Light passed on safely")}`;
    document
      .querySelectorAll('meta[name="description"], meta[property="og:description"]')
      .forEach((meta) => {
        meta.setAttribute(
          "content",
          t(
            "A gentler way for Kenyan families to claim a loved one’s small mobile-money balance. An independent concept prototype.",
          ),
        );
      });
    try {
      sessionStorage.setItem(storageKey, language);
    } catch {
      // The selection still stays in memory during navigation.
    }
  }, [language, t]);
  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}

export function LanguageToggle() {
  const { language, setLanguage, t } = useLanguage();
  return (
    <div className="language-toggle" role="group" aria-label={t("Language")}>
      <button
        type="button"
        lang="en"
        aria-label={`EN, ${t("English")}`}
        aria-pressed={language === "en"}
        onClick={() => setLanguage("en")}
      >
        EN
      </button>
      <span aria-hidden="true">|</span>
      <button
        type="button"
        lang="sw"
        aria-label="SW, Kiswahili"
        aria-pressed={language === "sw"}
        onClick={() => setLanguage("sw")}
      >
        SW
      </button>
    </div>
  );
}
