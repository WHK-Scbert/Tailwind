import type { Metadata } from "next";
import { aiConfigured } from "@/lib/ai/client";
import { PageHeader } from "@/components/PageHeader";
import { Workspace } from "@/components/team/Workspace";
import { teamLock } from "@/lib/team/access";
import { sampleMode } from "@/lib/team/sample";
import { LIMITS } from "@/lib/team/types";
import { getI18n } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).d.pages.team.metaTitle };
}

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ ticker?: string }> }) {
  const { ticker } = await searchParams;
  const t = (await getI18n()).d.pages.team;
  const symbol = typeof ticker === "string" && /^[A-Za-z0-9.\-]{1,10}$/.test(ticker) ? ticker.toUpperCase() : "";
  const initialGoal = symbol ? `Build the bull and bear case for ${symbol} over the next 6 months.`.slice(0, LIMITS.goalChars) : "";
  const configured = aiConfigured();
  const sample = sampleMode();
  return (
    <div>
      <PageHeader
        eyebrow={t.eyebrow}
        title={
          <>
            {t.titleA}
            <span className="brand-text">{t.titleB}</span>
          </>
        }
      >
        {t.intro}
      </PageHeader>
      {sample && (
        <p className="mt-4">
          <span className="pill" style={{ whiteSpace: "normal" }}>Demo mode: runs return labelled sample output. No call is made to Claude.</span>
        </p>
      )}
      {!configured && !sample && (
        <p role="alert" className="mt-4 rounded-xl border p-4 text-sm" style={{ borderColor: "color-mix(in srgb, var(--warn) 45%, transparent)", background: "color-mix(in srgb, var(--warn) 7%, transparent)" }}>
          Claude is not set up yet. Add <code className="num">ANTHROPIC_API_KEY</code> to <code className="num">.env.local</code> (or to the project&apos;s environment
          variables on Vercel), then restart. You can still build teams now.
        </p>
      )}
      <div className="mt-8">
        <Workspace claudeConfigured={configured || sample} initialGoal={initialGoal} lock={teamLock()} />
      </div>
    </div>
  );
}
