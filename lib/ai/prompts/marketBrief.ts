import { factorListText, sharedSystem, untrusted } from "./shared";

export function marketBriefSystem(factors: { name: string; description: string | null }[], webSearch: boolean) {
  const task = `Task: write today's market brief.
- summary: two or three sentences on what is driving US markets today.
- drivers: 1 to 6 key drivers. Each has a short headline, an explanation, the factor names it affects (exact names from the factor list), and source_ids: the ids of the input news items it is based on (at least one).${
    webSearch
      ? " You may use web search for at most a few searches if the supplied headlines are thin. When a driver rests on a web result, put that page's exact URL in source_ids."
      : ""
  }
- factors: exactly one entry for every factor in the factor list, using the exact name. score -5..+5, a one or two sentence rationale, driver_indexes (0-based indexes into your drivers array that moved this factor; empty only when score is 0), and confidence.
- If no driver touches a factor, score it 0 with an empty driver_indexes and say there was no relevant news.
- The user message also lists the US economic calendar for the coming week (official release dates). Use it as context: the summary may say what markets are waiting for (for example a jobs report or a Fed decision). It is a schedule, not news: never cite it in source_ids, and never state the result of a release that the headlines do not report.

Factor list:
${factorListText(factors)}`;
  return sharedSystem(task);
}

export function marketBriefUser(input: {
  date: string;
  headlines: { id: string; headline: string; summary: string; source: string; publishedAt: string }[];
  yesterday: { name: string; score: number }[];
  calendar?: string;
}) {
  const news = input.headlines.map((h) => `[${h.id}] ${h.publishedAt} · ${h.source}\n${h.headline}\n${h.summary}`).join("\n\n");
  const prev = input.yesterday.length ? input.yesterday.map((f) => `${f.name}: ${f.score >= 0 ? "+" : ""}${f.score}`).join(", ") : "none (first run)";
  return `Date (US Eastern): ${input.date}
Yesterday's factor scores: ${prev}

Economic calendar, today and the next 7 days (New York time):
${input.calendar || "(nothing scheduled)"}

${untrusted("market_news", news || "(no market headlines were available)")}`;
}
