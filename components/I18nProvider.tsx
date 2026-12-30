"use client";
// Gives client components the page's language and strings. The root layout reads the language on the
// server (lib/i18n/server.ts) and wraps the page in this provider.
import { createContext, useContext } from "react";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";

const I18nContext = createContext<{ locale: Locale; d: Dictionary }>({ locale: DEFAULT_LOCALE, d: getDictionary(DEFAULT_LOCALE) });

export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <I18nContext.Provider value={{ locale, d: getDictionary(locale) }}>{children}</I18nContext.Provider>;
}

/** The current language and its strings: `const { d } = useI18n(); d.nav.marketOpen`. */
export function useI18n() {
  return useContext(I18nContext);
}
