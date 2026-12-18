import type { Metadata } from "next";
import Link from "next/link";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "./globals.css";
import { MarketStatus, NavLinks } from "@/components/Nav";

export const metadata: Metadata = {
  title: "Market Pulse",
  description: "Personal stock research dashboard",
  robots: { index: false, follow: false },
};

function Logo() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden>
      <defs>
        <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#b7c2ff" />
          <stop offset="0.5" stopColor="#8ea2ff" />
          <stop offset="1" stopColor="#5eead4" />
        </linearGradient>
      </defs>
      <rect x="0.5" y="0.5" width="27" height="27" rx="8" fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.14)" />
      <path d="M4.5 15h4l2.2-6 3.6 11 2.6-8 1.4 3h5.2" fill="none" stroke="url(#logo-g)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 btn">
          Skip to content
        </a>
        <header className="sticky top-0 z-40 border-b border-hair bg-bg/70 backdrop-blur-xl">
          <nav className="mx-auto flex max-w-[1320px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6" aria-label="Main">
            <Link href="/" className="flex shrink-0 items-center gap-2.5" style={{ color: "var(--text)" }}>
              <Logo />
              <span className="hidden text-[15px] font-semibold tracking-tight sm:inline">
                Market <span className="brand-text">Pulse</span>
              </span>
            </Link>
            <div className="flex items-center gap-3">
              <MarketStatus />
              <NavLinks />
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
