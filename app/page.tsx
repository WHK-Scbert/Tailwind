// Landing page (spec 3.1). Renders only from the database: no provider or Claude calls.
import { BriefPanel } from "@/components/BriefPanel";
import { HomeHero } from "@/components/HomeHero";
import { PortfolioGrid } from "@/components/PortfolioGrid";
import { aiConfigured } from "@/lib/ai/client";
import { dataMode } from "@/lib/data/composite";
import { lastDataUpdate, latestBrief, portfolio } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [brief, items, updated] = await Promise.all([latestBrief(), portfolio(), lastDataUpdate()]);
  const configured = aiConfigured();
  return (
    <div className="space-y-10">
      <HomeHero brief={brief} items={items} updated={updated} sample={dataMode() === "fixture"} claudeConfigured={configured} />
      <PortfolioGrid items={items} now={Date.now()} claudeConfigured={configured} />
      {brief && <BriefPanel brief={brief} />}
    </div>
  );
}
