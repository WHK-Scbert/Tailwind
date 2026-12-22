// Front page. A visitor sees the public landing page (database only, like the portfolio). A signed-in account sees its portfolio (spec 3.1),
// which renders only from the database: no provider or Claude calls.
import { BriefPanel } from "@/components/BriefPanel";
import { HomeHero } from "@/components/HomeHero";
import { Landing } from "@/components/Landing";
import { landingData } from "@/lib/landing";
import { userIdOrNull } from "@/lib/auth/current";
import { PortfolioGrid } from "@/components/PortfolioGrid";
import { aiConfigured } from "@/lib/ai/client";
import { dataMode } from "@/lib/data/composite";
import { ephemeralDb } from "@/lib/db";
import { lastDataUpdate, latestBrief, portfolio } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function Home() {
  if ((await userIdOrNull()) === null) return <Landing data={await landingData()} now={Date.now()} />;
  const [brief, items, updated] = await Promise.all([latestBrief(), portfolio(), lastDataUpdate()]);
  const configured = aiConfigured();
  return (
    <div className="space-y-10">
      {ephemeralDb() && (
        <div role="alert" className="card p-4 text-sm" style={{ borderColor: "var(--warn)" }}>
          <p className="font-semibold" style={{ color: "var(--warn)" }}>
            Nothing is being saved yet
          </p>
          <p className="mt-1 text-fg2">
            This deployment has no database, so each server instance keeps its own copy in memory. A stock you add can land on one instance while the
            page is served by another, and everything is lost on restart. Connect a Neon database: in Vercel open this project&apos;s Storage tab, create a
            Neon database and connect it (that sets <code className="num">DATABASE_URL</code>), then redeploy.
          </p>
        </div>
      )}
      <HomeHero brief={brief} items={items} updated={updated} sample={dataMode() === "fixture"} claudeConfigured={configured} />
      <PortfolioGrid items={items} now={Date.now()} claudeConfigured={configured} />
      {brief && <BriefPanel brief={brief} />}
    </div>
  );
}
