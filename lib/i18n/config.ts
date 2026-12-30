// Languages the app speaks. Pure: shared by the server, the proxy and client components.
//
// To add a language (Chinese is next):
//   1. Add its code to LOCALES and an entry to LOCALE_INFO below.
//   2. Copy dictionaries/th.ts to dictionaries/<code>.ts and translate every string. The `Dictionary`
//      type makes the build fail until no key is missing.
//   3. Register it in DICTIONARIES in dictionaries/index.ts.
//   4. If the script needs its own font, import it in app/layout.tsx and add it to the font stacks in
//      app/globals.css (see the Thai entries there).

export const LOCALES = ["en", "th"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

/** Cookie that holds the chosen language. Read on the server, so pages and AI answers use it. */
export const LOCALE_COOKIE = "tailwind-lang";

export interface LocaleInfo {
  /** The language's name in that language, for the switcher. */
  label: string;
  /** Short code shown on the switcher button. */
  short: string;
  /** BCP 47 tag for <html lang> and Intl formatting. The Gregorian calendar is forced, so Thai dates read 2026, not 2569. */
  intl: string;
  /** The language's name in English, used to tell Claude which language to answer in. */
  english: string;
}

export const LOCALE_INFO: Record<Locale, LocaleInfo> = {
  en: { label: "English", short: "EN", intl: "en-US", english: "English" },
  th: { label: "ไทย", short: "TH", intl: "th-TH-u-ca-gregory", english: "Thai" },
};

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

/**
 * The best language for a request: the saved choice first, then the browser's Accept-Language
 * list (so a visitor whose browser asks for Thai sees Thai from the first page), then English.
 */
export function pickLocale(cookie: string | null | undefined, acceptLanguage: string | null | undefined): Locale {
  if (isLocale(cookie)) return cookie;
  if (acceptLanguage) {
    const wanted = acceptLanguage
      .split(",")
      .map((part) => {
        const [tag, ...params] = part.trim().split(";");
        const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
        return { base: tag.trim().toLowerCase().split("-")[0], q: q ? Number(q.slice(2)) : 1 };
      })
      .filter((x) => x.base && Number.isFinite(x.q) && x.q > 0)
      .sort((a, b) => b.q - a.q);
    for (const w of wanted) if (isLocale(w.base)) return w.base;
  }
  return DEFAULT_LOCALE;
}

/** Fills `{name}` placeholders: fmt("{n} stocks", { n: 3 }) gives "3 stocks". Unknown names are left as they are. */
export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in vars ? String(vars[key]) : whole));
}
