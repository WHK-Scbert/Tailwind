import type { Metadata } from "next";
import Link from "next/link";
import "@fontsource-variable/inter";
// Thai glyphs: Inter has none, so Thai text falls through to Noto Sans Thai.
import "@fontsource-variable/noto-sans-thai";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "./globals.css";
import { MarketStatus, NavLinks } from "@/components/Nav";
import { THEME_SCRIPT, ThemeToggle } from "@/components/ThemeToggle";
import { AccountMenu } from "@/components/AccountMenu";
import { Logo } from "@/components/Logo";
import { currentAccount } from "@/lib/auth/users";
import { PLANS } from "@/lib/plans";

export const metadata: Metadata = {
  title: "Tailwind",
  description: "Stock research with an AI analyst built in: an outlook score for every stock, a daily brief, charts, backtests and fundamentals.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Null for a visitor. A database problem must not take the public pages down with it.
  const account = await currentAccount().catch(() => null);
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
              <span className={`text-[17px] font-bold tracking-tight ${account ? "hidden sm:inline" : ""}`}>Tailwind</span>
            </Link>
            <div className="flex min-w-0 items-center gap-3">
              {account ? (
                <>
                  <MarketStatus />
                  <NavLinks owner={account.plan === "owner"} />
                  <ThemeToggle />
                  <AccountMenu name={account.name} planName={PLANS[account.plan].name} />
                </>
              ) : (
                <>
                  <Link href="/plans" className="hidden rounded-full sm:inline px-3 py-1.5 text-sm font-medium" style={{ color: "var(--text-2)" }}>
                    Plans
                  </Link>
                  <ThemeToggle />
                  <Link href="/login" className="btn btn-ghost whitespace-nowrap">
                    Sign in
                  </Link>
                  <Link href="/signup" className="btn btn-primary whitespace-nowrap">
                    Start free
                  </Link>
                </>
              )}
            </div>
          </nav>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6 sm:py-8">
          {children}
        </main>
        <footer className="border-t border-hair">
          <p className="mx-auto max-w-[1320px] px-4 py-5 text-xs text-fg3 sm:px-6">
            For research only. Scores and analysis are AI-generated readings of public data and may be wrong. Not financial advice.
          </p>
        </footer>
      </body>
    </html>
  );
}
