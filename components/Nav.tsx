"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { isMarketOpen } from "@/lib/market/hours";

const LINKS = [
  { href: "/", label: "Portfolio", match: (p: string) => p === "/" || p.startsWith("/stock") },
  { href: "/holdings", label: "Holdings", match: (p: string) => p.startsWith("/holdings") },
  { href: "/radar", label: "Radar", match: (p: string) => p.startsWith("/radar") },
  { href: "/screener", label: "Screener", match: (p: string) => p.startsWith("/screener") },
  { href: "/chart", label: "Chart", match: (p: string) => p.startsWith("/chart") },
  { href: "/team", label: "Agent team", match: (p: string) => p.startsWith("/team") },
  { href: "/settings", label: "Settings", match: (p: string) => p.startsWith("/settings"), ownerOnly: true },
];

/** Settings (site configuration and costs) is shown to the owner only. */
export function NavLinks({ owner = false }: { owner?: boolean }) {
  const path = usePathname() ?? "/";
  return (
    <div className="flex min-w-0 items-center gap-1 overflow-x-auto text-sm [scrollbar-width:none]">
      {LINKS.filter((l) => owner || !("ownerOnly" in l)).map((l) => {
        const on = l.match(path);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={on ? "page" : undefined}
            className={`whitespace-nowrap rounded-full px-2.5 py-1.5 font-medium sm:px-3 transition-colors ${on ? "bg-fg/10 text-fg" : "text-fg2 hover:text-fg"}`}
            style={{ color: on ? "var(--text)" : "var(--text-2)" }}
          >
            {l.label}
          </Link>
        );
      })}
    </div>
  );
}

/** US market open or closed, by the clock only (holidays are not modelled). Rendered after mount so server and browser agree. */
export function MarketStatus() {
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    const tick = () => setOpen(isMarketOpen());
    tick();
    const t = setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, []);
  if (open === null) return null;
  return (
    <span className="pill max-md:!hidden" style={{ "--tone": open ? "var(--pos-mid)" : undefined } as React.CSSProperties} title="US regular trading hours, 9:30 to 16:00 New York time. Holidays are not accounted for.">
      <span aria-hidden className={`live-dot ${open ? "on" : ""}`} />
      {open ? "US market open" : "US market closed"}
    </span>
  );
}
