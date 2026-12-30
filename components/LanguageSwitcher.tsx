"use client";
// Header control that picks the app's language. The choice is a cookie, so server-rendered pages and
// AI answers follow it too. A <select> so a third language (Chinese is planned) fits without a redesign.
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { LOCALE_COOKIE, LOCALE_INFO, LOCALES, isLocale } from "@/lib/i18n/config";
import { useI18n } from "./I18nProvider";

export function LanguageSwitcher() {
  const { locale, d } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <label className="lang-switch shrink-0" title={d.shell.language} data-pending={pending || undefined}>
      <svg className="max-sm:hidden" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
      </svg>
      <span aria-hidden>{LOCALE_INFO[locale].short}</span>
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M6 9l6 6 6-6" />
      </svg>
      {/* Invisible, over the whole control: the browser's own menu opens on click, keyboard and screen readers get a real select. */}
      <select
        aria-label={d.shell.language}
        value={locale}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          if (!isLocale(next)) return;
          document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
          document.documentElement.lang = next;
          startTransition(() => router.refresh());
        }}
      >
        {LOCALES.map((l) => (
          <option key={l} value={l} lang={l}>
            {LOCALE_INFO[l].label}
          </option>
        ))}
      </select>
    </label>
  );
}
