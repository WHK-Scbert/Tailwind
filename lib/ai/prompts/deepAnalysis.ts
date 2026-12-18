import { sharedSystem, untrusted } from "./shared";

export function deepAnalysisSystem() {
  const task = `Task: write the Analysis tab for one stock.
- thesis_today: what matters most for this stock today, in up to 500 characters.
- factor_links: for each factor where the stock's exposure weight is 0.3 or more, how today's factor score bears on this stock. Use exact factor names.
- bull_points and bear_points: up to 4 each, grounded in the supplied data, citing news ids in square brackets where they come from news.
- watch_next: up to 4 concrete things to watch (scheduled events, levels from the technical table, pending news).
Describe conditions; do not predict prices or recommend trades.`;
  return sharedSystem(task);
}

export function deepAnalysisUser(input: {
  ticker: string;
  name: string;
  sector: string | null;
  today: string;
  brief: { summary: string; drivers: { headline: string }[] } | null;
  factorScores: { name: string; score: number; rationale: string }[];
  exposures: { factor: string; weight: number }[];
  scores: { outlook: number; market_exposure: number; technical: number; news: number; earnings: number; confidence: string } | null;
  technicalTable: { name: string; value: string; read: string }[];
  support: number[];
  resistance: number[];
  news: { id: string; headline: string; summary: string; publishedAt: string; sentiment: string | null }[];
  earningsLines: string[];
  nextReportDate: string | null;
}) {
  const news = input.news.map((n) => `[${n.id}] ${n.publishedAt} (${n.sentiment ?? "unrated"})\n${n.headline}\n${n.summary}`).join("\n\n");
  return `Stock: ${input.ticker} (${input.name}), sector ${input.sector ?? "unknown"}. Today (US Eastern): ${input.today}

Today's market brief: ${input.brief ? input.brief.summary : "not available"}
Key drivers: ${input.brief ? input.brief.drivers.map((d) => d.headline).join("; ") : "none"}

Factor scores today:
${input.factorScores.map((f) => `- ${f.name}: ${f.score} (${f.rationale})`).join("\n") || "none"}

This stock's factor exposures (0..1):
${input.exposures.map((e) => `- ${e.factor}: ${e.weight}`).join("\n") || "none"}

Current sub-scores: ${input.scores ? JSON.stringify(input.scores) : "not scored yet"}

Technical table:
${input.technicalTable.map((r) => `- ${r.name}: ${r.value} (${r.read})`).join("\n")}
Support levels: ${input.support.join(", ") || "none found"}. Resistance levels: ${input.resistance.join(", ") || "none found"}.

Earnings (oldest first):
${input.earningsLines.join("\n") || "none"}
Next report: ${input.nextReportDate ?? "unknown"}

${untrusted("company_news", news || "(no company news in the last 7 days)")}`;
}
