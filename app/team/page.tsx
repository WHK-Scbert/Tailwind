import type { Metadata } from "next";
import { aiConfigured } from "@/lib/ai/client";
import { Workspace } from "@/components/team/Workspace";
import { sampleMode } from "@/lib/team/sample";
import { LIMITS } from "@/lib/team/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Agent team · Market Pulse" };

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ ticker?: string }> }) {
  const { ticker } = await searchParams;
  const symbol = typeof ticker === "string" && /^[A-Za-z0-9.\-]{1,10}$/.test(ticker) ? ticker.toUpperCase() : "";
  const initialGoal = symbol ? `Build the bull and bear case for ${symbol} over the next 6 months.`.slice(0, LIMITS.goalChars) : "";
  const configured = aiConfigured();
  const sample = sampleMode();
  return (
    <div>
      <h1 className="text-xl font-semibold">Agent team</h1>
      <p className="mt-1 max-w-3xl text-sm text-fg2">
        Deploy a team of Claude agents on one goal. Each agent gathers its own kind of data. A lead agent reads what they bring back, sends them out again where
        something is missing, and writes the briefing.
      </p>
      {sample && (
        <p className="mt-3 rounded-[10px] border border-line p-3 text-sm text-fg2">
          Demo mode: runs return labelled sample output. No call is made to Claude.
        </p>
      )}
      {!configured && !sample && (
        <p role="alert" className="mt-3 rounded-[10px] border p-3 text-sm" style={{ borderColor: "var(--warn)" }}>
          Claude is not set up yet. Add <code className="num">ANTHROPIC_API_KEY</code> to <code className="num">.env.local</code> (or to the project&apos;s environment
          variables on Vercel), then restart. You can still build teams now.
        </p>
      )}
      <div className="mt-5">
        <Workspace claudeConfigured={configured || sample} initialGoal={initialGoal} />
      </div>
    </div>
  );
}
