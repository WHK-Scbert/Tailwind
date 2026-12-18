// Offline stand-in for the team engine, used only by the demo (`npm run dev:demo`:
// sample market data and no Claude credentials). Everything it returns is labelled
// as a sample; nothing here is written by Claude.
import { aiConfigured } from "../ai/client";
import type { TeamReports } from "./engine";
import type { Review, StreamEvent, TeamSpec } from "./types";

export function sampleMode() {
  return process.env.MARKET_DATA_PROVIDER === "fixture" && !aiConfigured();
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function type(text: string, emit: (e: StreamEvent) => void, signal?: AbortSignal) {
  for (const word of text.split(/(?<=\s)/)) {
    if (signal?.aborted) return;
    emit({ type: "text", delta: word });
    await wait(12);
  }
}

export function samplePlan(team: TeamSpec, goal: string) {
  return {
    approach: `[Sample plan, not written by Claude] Split "${goal.slice(0, 80)}" across ${team.agents.length} agent${team.agents.length === 1 ? "" : "s"}, then compare what they find.`,
    assignments: team.agents.map((a) => ({ agentId: a.id, command: `[Sample] Cover your remit for this goal: ${a.description.slice(0, 120) || a.name}` })),
    costUsd: 0,
  };
}

export async function sampleAgent(team: TeamSpec, agentId: string, command: string, followUp: boolean, emit: (e: StreamEvent) => void, signal?: AbortSignal) {
  const agent = team.agents.find((a) => a.id === agentId)!;
  if (agent.webSearch) {
    await wait(300);
    emit({ type: "activity", label: "Searched: (sample search, no network call was made)" });
  }
  const text = followUp
    ? `**Sample follow-up from ${agent.name}.** This fills the gap the lead agent asked about.\n\n- Sample extra finding, dated today.\n- Nothing here is real data.`
    : `**Sample report from ${agent.name}.** Not written by Claude and not real data.\n\n- Sample finding one for the assignment "${command.slice(0, 60)}".\n- Sample finding two, with a made-up figure of 42.\n\n_Could not confirm: everything, because this is the offline demo._`;
  await type(text, emit, signal);
  emit({ type: "done", text, sources: agent.webSearch ? [{ url: "https://example.com/sample", title: "Sample source" }] : [], costUsd: 0 });
}

/** First review sends the first agent back once, so the follow-up path can be seen. */
export function sampleReview(team: TeamSpec, reports: TeamReports, round: number, followUpsLeft: number): { review: Review; costUsd: number } {
  const first = team.agents[0].id;
  const sendBack = round === 1 && followUpsLeft > 0;
  return {
    review: {
      round,
      summary: sendBack ? "[Sample review] Most reports are enough. One agent needs to go back for a missing figure." : "[Sample review] The team has enough to write the briefing.",
      items: team.agents.map((a) => ({
        agentId: a.id,
        sufficient: !(sendBack && a.id === first),
        gaps: sendBack && a.id === first ? "The report gave no dates." : "",
        followUp: sendBack && a.id === first ? "[Sample] Add the date for each finding." : null,
      })),
    },
    costUsd: 0 * Object.keys(reports).length,
  };
}

export async function sampleReport(team: TeamSpec, goal: string, emit: (e: StreamEvent) => void, signal?: AbortSignal) {
  const text = `## Sample briefing\n\n_Not written by Claude. This is the offline demo, so the content is made up._\n\n**Goal:** ${goal}\n\n### What the team found\n\n${team.agents
    .map((a) => `- **${a.name}:** sample finding.`)
    .join("\n")}\n\n### What would change this view\n\n- Real data.\n\n### Still unknown\n\n- Everything. Add \`ANTHROPIC_API_KEY\` to run this team for real.`;
  await type(text, emit, signal);
  emit({ type: "done", text, sources: [], costUsd: 0 });
}
