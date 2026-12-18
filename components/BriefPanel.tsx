import type { BriefView } from "@/lib/queries";
import { formatNyDateTime } from "@/lib/market/hours";
import { DriverList } from "./DriverList";
import { FactorChip } from "./FactorChip";
import { StaleTag } from "./StaleTag";
import { EmptyState } from "./States";

export function BriefPanel({ brief, claudeConfigured }: { brief: BriefView | null; claudeConfigured: boolean }) {
  if (!brief) {
    return (
      <section aria-labelledby="brief-h" className="card p-5">
        <h2 id="brief-h" className="text-xs font-semibold uppercase tracking-widest text-fg2">
          Today&apos;s brief
        </h2>
        <div className="mt-3">
          <EmptyState title="No market brief yet">
            {claudeConfigured ? "Press Refresh now to write the first brief." : "Add ANTHROPIC_API_KEY to .env.local, then press Refresh now. Or run npm run db:demo for sample data."}
          </EmptyState>
        </div>
      </section>
    );
  }
  const ageH = (Date.now() - new Date(brief.runAt).getTime()) / 3600_000;
  const stale = brief.stale || ageH > 26;
  return (
    <>
      <section aria-labelledby="brief-h" className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="brief-h" className="text-xs font-semibold uppercase tracking-widest text-fg2">
            Today&apos;s brief
          </h2>
          <div className="flex items-center gap-2 text-xs text-fg2">
            {stale && <StaleTag reason={brief.stale?.reason ?? "Brief is more than a day old"} />}
            <span>
              {formatNyDateTime(brief.runAt)} · {brief.model}
            </span>
          </div>
        </div>
        <p className="mt-3 max-w-4xl leading-relaxed">{brief.summary}</p>
        <h3 className="mt-5 text-sm font-semibold">Key drivers</h3>
        <div className="mt-2">
          <DriverList brief={brief} />
        </div>
      </section>
      <section aria-labelledby="factors-h" className="card p-5">
        <h2 id="factors-h" className="text-xs font-semibold uppercase tracking-widest text-fg2">
          Factor scores
        </h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {brief.factors.map((f) => (
            <FactorChip key={f.factorId} factor={f} brief={brief} />
          ))}
        </div>
      </section>
    </>
  );
}
