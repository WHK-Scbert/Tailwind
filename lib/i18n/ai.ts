// Tells Claude which language to answer in. Pure, so it can be tested; the server gets the locale
// with getLocale() in lib/i18n/server.ts and passes it in.
import { LOCALE_INFO, type Locale } from "./config";

/**
 * An instruction to add after a system prompt (after any cache breakpoint, so the cached prompt is
 * shared by every language). Empty for English, which is what the prompts are written in.
 */
export function replyLanguageInstruction(locale: Locale): string {
  if (locale === "en") return "";
  const name = LOCALE_INFO[locale].english;
  return `<reply_language>
The reader has set the app to ${name}. Write everything the reader will see in ${name}, in a clear, natural register suited to students who are learning to invest. Keep these as they are, in English: stock tickers, company and product names, and standard abbreviations such as EPS, P/E, RSI, MACD, ETF and SMA. On first use of a technical term, you may give the English term in brackets after the ${name} one. Numbers, dates and Markdown formatting stay the same. Any JSON keys, ids or fixed values that a required output format specifies stay exactly as specified.
</reply_language>`;
}
