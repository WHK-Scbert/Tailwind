import type { Metadata } from "next";
import Link from "next/link";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
// Thai script. Its @font-face rules cover Thai code points only for Latin-first stacks, so English pages never download it.
import "@fontsource-variable/noto-sans-thai/wght.css";
import "./globals.css";
import { MarketStatus, NavLinks } from "@/components/Nav";
import { THEME_SCRIPT, ThemeToggle } from "@/components/ThemeToggle";
import { AccountMenu } from "@/components/AccountMenu";
import { Logo } from "@/components/Logo";
import { currentAccount } from "@/lib/auth/users";
import { I18nProvider } from "@/components/I18nProvider";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { d } = await getI18n();
  return { title: "Tailwind", description: d.shell.metaDescription };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Null for a visitor. A database problem must not take the public pages down with it.
  const [account, { locale, d }] = await Promise.all([currentAccount().catch(() => null), getI18n()]);
  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        {/* Sets the saved theme before the first paint, so a light page does not flash dark. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-screen flex-col">
        <I18nProvider locale={locale}>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 btn">
          {d.shell.skipToContent}
        </a>
        <header className="sticky top-0 z-40 border-b border-hair bg-bg/70 backdrop-blur-xl">
          <nav className="mx-auto flex max-w-[1320px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6" aria-label="Main">
            <Link href="/" className="flex shrink-0 items-center gap-2.5" style={{ color: "var(--text)" }}>
              <Logo />
              <span className={`text-[17px] font-bold tracking-tight ${account ? "hidden sm:inline" : ""}`}>Tailwind</span>
            </Link>
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
              {account ? (
                <>
                  <MarketStatus />
                  <NavLinks owner={account.plan === "owner"} />
                  <LanguageSwitcher />
                  <ThemeToggle />
                  <AccountMenu name={account.name} planName={d.planInfo[account.plan].name} />
                </>
              ) : (
                <>
                  <Link href="/plans" className="hidden rounded-full sm:inline px-3 py-1.5 text-sm font-medium" style={{ color: "var(--text-2)" }}>
                    {d.shell.plans}
                  </Link>
                  <LanguageSwitcher />
                  <ThemeToggle />
                  <Link href="/login" className="btn btn-ghost whitespace-nowrap max-sm:!px-2">
                    {d.shell.signIn}
                  </Link>
                  <Link href="/signup" className="btn btn-primary whitespace-nowrap max-sm:!px-2.5">
                    {d.shell.startFree}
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
            {d.shell.footer}
          </p>
        </footer>
        </I18nProvider>
      </body>
    </html>
  );
}
