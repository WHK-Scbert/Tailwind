// Landing page (spec 3.1). Renders only from the database: no provider or Claude calls.
import { BriefPanel } from "@/components/BriefPanel";
import { PortfolioGrid } from "@/components/PortfolioGrid";
import { RefreshButton } from "@/components/RefreshButton";
import { SampleTag } from "@/components/StaleTag";
import { aiConfigured } from "@/lib/ai/client";
import { dataMode } from "@/lib/data/composite";
import { formatNyDate, formatNyTime } from "@/lib/market/hours";
import { lastDataUpdate, latestBrief, portfolio } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [brief, items, updated] = await Promise.all([latestBrief(), portfolio(), lastDataUpdate()]);
  const now = Date.now();
  const configured = aiConfigured();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-fg2">
            {formatNyDate(new Date())}
            {updated && <> · updated {formatNyTime(updated)}</>}
          </p>
          <div className="mt-1 flex gap-2">
            {dataMode() === "fixture" && <SampleTag />}
            {!configured && (
              <span className="rounded-full border px-2 py-0.5 text-[11px]" style={{ borderColor: "var(--warn)", color: "var(--warn)" }}>
                Claude not configured
              </span>
            )}
          </div>
        </div>
        <RefreshButton />
      </div>
      <BriefPanel brief={brief} claudeConfigured={configured} />
      <PortfolioGrid items={items} now={now} claudeConfigured={configured} />
    </div>
  );
}
