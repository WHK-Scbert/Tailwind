// The request's language, for server components, route handlers and AI prompts.
import { cookies, headers } from "next/headers";
import { LOCALE_COOKIE, pickLocale, type Locale } from "./config";
import { getDictionary } from "./dictionaries";

/** The language of the current request: the saved choice, else the browser's, else English. */
export async function getLocale(): Promise<Locale> {
  try {
    const [jar, h] = await Promise.all([cookies(), headers()]);
    return pickLocale(jar.get(LOCALE_COOKIE)?.value, h.get("accept-language"));
  } catch {
    // Outside a request (tests, scripts, scheduled jobs).
    return "en";
  }
}

/** The language and its strings, for a server component. */
export async function getI18n() {
  const locale = await getLocale();
  return { locale, d: getDictionary(locale) };
}
