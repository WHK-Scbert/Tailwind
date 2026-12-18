// Landing page (spec 3.1). Renders only from SQLite: no provider or Claude calls.
import { BriefPanel } from "@/components/BriefPanel";
import { HomeHero } from "@/components/HomeHero";
import { PortfolioGrid } from "@/components/PortfolioGrid";
import { aiConfigured } from "@/lib/ai/client";
import { dataMode } from "@/lib/data/composite";
import { lastDataUpdate, latestBrief, portfolio } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default function Home() {
  const brief = latestBrief();
  const items = portfolio();
  const configured = aiConfigured();
  return (
    <div className="space-y-10">
      <HomeHero brief={brief} items={items} updated={lastDataUpdate()} sample={dataMode() === "fixture"} claudeConfigured={configured} />
      <PortfolioGrid items={items} now={Date.now()} claudeConfigured={configured} />
      {brief && <BriefPanel brief={brief} />}
    </div>
  );
}
