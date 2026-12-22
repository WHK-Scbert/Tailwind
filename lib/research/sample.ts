// Offline stand-in for deep research, used only by the demo (sample data, no Claude key).
// Everything it returns is labelled as a sample; nothing here is written by Claude.
import type { StreamEvent } from "../team/types";
import { saveResearch, type ResearchStock } from "./engine";
import type { ResearchNote, ResearchTopic, StoredResearch } from "./types";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function samplePlan(stock: ResearchStock): ResearchTopic[] {
  return ["Business and revenue", "Recent results", "Competition", "Risks"].map((title, i) => ({
    id: `t${i + 1}`,
    title,
    objective: `[Sample] What a researcher would establish about ${stock.name}: ${title.toLowerCase()}.`,
    questions: ["[Sample question]"],
    sources: "[Sample]",
  }));
}

export async function sampleResearcher(topic: ResearchTopic, emit: (e: StreamEvent) => void): Promise<ResearchNote> {
  for (const label of [`Searched: ${topic.title.toLowerCase()} (sample)`, "Read: example.com/sample-page"]) {
    emit({ type: "activity", label });
    await wait(350);
  }
  return { topicId: topic.id, title: topic.title, text: `[Sample notes on ${topic.title}. Not written by Claude.]`, sources: [{ url: "https://example.com/sample-page", title: "Sample source" }] };
}

export async function sampleReport(stock: ResearchStock, notes: ResearchNote[], emit: (e: StreamEvent) => void): Promise<StoredResearch> {
  const report = `## Summary\n\n[Sample report, not written by Claude.] This is where the report on ${stock.name} would open with its main findings [1].\n\n${notes
    .map((n) => `## ${n.title}\n\n[Sample section built from the researcher's notes.]`)
    .join("\n\n")}\n\n## Gaps\n\n[Sample.] The demo runs without a Claude key, so no research was done.`;
  for (const word of report.split(/(?<=\s)/)) {
    emit({ type: "text", delta: word });
    await wait(6);
  }
  return saveResearch({
    ticker: stock.ticker,
    report,
    topics: notes.map((n) => ({ title: n.title })),
    sources: [{ url: "https://example.com/sample-page", title: "Sample source" }],
    model: "sample",
    costUsd: 0,
    runAt: new Date().toISOString(),
    sample: true,
  });
}
