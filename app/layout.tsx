import type { Metadata } from "next";
import Link from "next/link";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "./globals.css";
import { MarketStatus, NavLinks } from "@/components/Nav";
import { THEME_SCRIPT, ThemeToggle } from "@/components/ThemeToggle";

export const metadata: Metadata = {
  title: "Tailwind",
  description: "Personal stock research dashboard",
  robots: { index: false, follow: false },
};

/** Tailwind mark: wind lines pushing a rising arrow. Same drawing as app/icon.svg. */
function Logo() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden>
      <defs>
        <linearGradient id="logo-g" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#5eead4" />
          <stop offset="0.55" stopColor="#8ea2ff" />
          <stop offset="1" stopColor="#c7d0ff" />
        </linearGradient>
      </defs>
      <rect x="0.5" y="0.5" width="27" height="27" rx="8" fill="rgb(var(--ink) / 0.05)" stroke="rgb(var(--ink) / 0.14)" />
      <g fill="none" stroke="url(#logo-g)" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 10h8.5M5 14.5h6.5M5 19h4" strokeWidth="2" opacity="0.8" />
        <path d="M11.5 21.5 22.5 9.5M16.5 9.5h6v6" strokeWidth="2.3" />
      </g>
    </svg>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Sets the saved theme before the first paint, so a light page does not flash dark. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-screen flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 btn">
          Skip to content
        </a>
        <header className="sticky top-0 z-40 border-b border-hair bg-bg/70 backdrop-blur-xl">
          <nav className="mx-auto flex max-w-[1320px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6" aria-label="Main">
            <Link href="/" className="flex shrink-0 items-center gap-2.5" style={{ color: "var(--text)" }}>
              <Logo />
              <span className="hidden text-[15px] font-semibold tracking-tight sm:inline">
                <span className="brand-text">Tailwind</span>
              </span>
            </Link>
            <div className="flex min-w-0 items-center gap-3">
              <MarketStatus />
              <NavLinks />
              <ThemeToggle />
            </div>
          </nav>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6 sm:py-8">
          {children}
        </main>
        <footer className="border-t border-hair">
          <p className="mx-auto max-w-[1320px] px-4 py-5 text-xs text-fg3 sm:px-6">
            For personal research only. Scores and analysis are AI-generated readings of public data and may be wrong. Not financial advice.
          </p>
        </footer>
      </body>
    </html>
  );
}
