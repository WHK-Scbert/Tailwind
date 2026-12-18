import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { SearchBox } from "@/components/SearchBox";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Tailwind — AI stock analysis", template: "%s · Tailwind" },
  description: "Quotes, charts, fundamentals, technicals and news in one place, with analysis from Claude.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3">
            <Link href="/" className="flex shrink-0 items-center gap-2 font-semibold tracking-tight">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M3 17l6-6 4 4 8-9" stroke="var(--color-up)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M15 6h6v6" stroke="var(--color-up)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Tailwind
            </Link>
            <div className="ml-auto w-full max-w-md">
              <SearchBox compact />
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>
        <footer className="border-t border-line px-4 py-4 text-center text-xs text-muted">
          Market data from Yahoo Finance (unofficial, may be delayed). AI analysis by Claude. For information only — not
          financial advice.
        </footer>
      </body>
    </html>
  );
}
