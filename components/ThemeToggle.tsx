"use client";
// Light and dark theme. The choice is the data-theme attribute on <html>, kept in localStorage.
// app/globals.css holds the colours for each.
import { useSyncExternalStore } from "react";
import { fmt } from "@/lib/i18n/config";
import { useI18n } from "./I18nProvider";

export type Theme = "dark" | "light";
const KEY = "tailwind-theme";

/** Runs in <head> before the page paints. Light is the default; dark is used only when it was chosen. */
export const THEME_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(KEY)})!=="dark")document.documentElement.dataset.theme="light"}catch(e){document.documentElement.dataset.theme="light"}`;

const read = (): Theme => (document.documentElement.dataset.theme === "light" ? "light" : "dark");

function subscribe(onChange: () => void) {
  const o = new MutationObserver(onChange);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => o.disconnect();
}

/** The theme in use. Components that paint a canvas read colours again when it changes. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, read, () => "light");
}

export function ThemeToggle() {
  const theme = useTheme();
  const next: Theme = theme === "dark" ? "light" : "dark";
  const { d } = useI18n();
  const label = fmt(d.shell.switchTheme, { mode: next === "dark" ? d.shell.themeDark : d.shell.themeLight });
  return (
    <button
      type="button"
      className="btn btn-ghost shrink-0"
      style={{ padding: 0, width: 32, height: 32 }}
      aria-label={label}
      title={label}
      onClick={() => {
        if (next === "light") document.documentElement.dataset.theme = "light";
        else delete document.documentElement.dataset.theme;
        try {
          window.localStorage.setItem(KEY, next);
        } catch {
          /* storage blocked: the choice lasts until reload */
        }
      }}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden suppressHydrationWarning>
        {theme === "dark" ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        ) : (
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        )}
      </svg>
    </button>
  );
}
