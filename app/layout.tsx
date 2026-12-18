import type { Metadata } from "next";
import Link from "next/link";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: "Market Pulse",
  description: "Personal stock research dashboard",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 btn">
          Skip to content
        </a>
        <header className="border-b border-line">
          <nav className="mx-auto flex max-w-[1400px] items-center justify-between px-4 py-3" aria-label="Main">
            <Link href="/" className="font-semibold tracking-[0.2em]" style={{ color: "var(--text)" }}>
              MARKET PULSE
            </Link>
            <div className="flex items-center gap-5 text-sm">
              <Link href="/team">Agent team</Link>
              <Link href="/settings">Settings</Link>
            </div>
          </nav>
        </header>
        <main id="main" className="mx-auto max-w-[1400px] px-4 py-5">
          {children}
        </main>
        <footer className="border-t border-line">
          <p className="mx-auto max-w-[1400px] px-4 py-4 text-xs text-fg2">
            For personal research only. Scores and analysis are AI-generated readings of public data and may be wrong. Not financial advice.
          </p>
        </footer>
      </body>
    </html>
  );
}
