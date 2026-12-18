import type { ReactNode } from "react";
import { fmtPct, fmtSigned } from "@/lib/format";

export function Card({ title, action, children, className = "" }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-line bg-panel ${className}`}>
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-line px-4 py-2.5">
          <h2 className="text-sm font-semibold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export const tone = (v: number | null | undefined) => (v == null || v === 0 ? "text-muted" : v > 0 ? "text-up" : "text-down");

export function Change({ change, pct, className = "" }: { change?: number | null; pct: number | null | undefined; className?: string }) {
  return (
    <span className={`tnum ${tone(pct)} ${className}`}>
      {change != null && <>{fmtSigned(change)} </>}
      {change != null ? `(${fmtPct(pct, 2, true)})` : fmtPct(pct, 2, true)}
    </span>
  );
}

export function Stat({ label, value, valueClass = "" }: { label: string; value: ReactNode; valueClass?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className={`tnum text-right font-medium ${valueClass}`}>{value}</dd>
    </div>
  );
}

export function DemoBadge() {
  return (
    <span className="rounded border border-warn/40 bg-warn/10 px-1.5 py-0.5 text-[11px] font-medium text-warn" title="MARKET_DATA=demo: all figures are synthetic">
      Demo data — not real
    </span>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-panel-2 ${className}`} />;
}
