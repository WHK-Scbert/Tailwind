import { sharedSystem, untrusted } from "./shared";

export function stockCardSystem() {
  const task = `Task: score one stock's company news and earnings for its portfolio card.
- news_score: -5..+5 from the last 7 days of company news only. If there are no news items, news_score must be 0.
- earnings_score: -5..+5 from the latest EPS surprise, the revenue trend, and days to the next report (a report within 10 days adds uncertainty, not direction). If no earnings data is supplied, use 0.
- news_items: one entry per input news item, using its exact id, with a sentiment for the stock and a one-line why_it_matters (max 140 characters).
- one_line_reason: at most 90 characters, summarising what matters most for the stock today, drawing on all four sub-scores (two of which are computed by code and given to you).
- earnings_summary: at most 280 characters on the latest reported quarter, or "No earnings data available." if none is supplied.
- If the sector is Cryptocurrency, this is a digital asset with no earnings: earnings_score must be 0 and earnings_summary must be "A cryptocurrency has no earnings."`;
  return sharedSystem(task);
}

export function stockCardUser(input: {
  ticker: string;
  name: string;
  sector: string | null;
  industry: string | null;
  marketExposure: number;
  technical: number;
  technicalTrend: string;
  news: { id: string; headline: string; summary: string; source: string; publishedAt: string }[];
  earnings: { period: string; epsActual: number | null; epsEstimate: number | null; revenueActual: number | null; revenueEstimate: number | null; reportDate: string | null }[];
  nextReportDate: string | null;
  today: string;
}) {
  const news = input.news.map((n) => `[${n.id}] ${n.publishedAt} · ${n.source}\n${n.headline}\n${n.summary}`).join("\n\n");
  const earn = input.earnings.length
    ? input.earnings
        .map((e) => `${e.period} (reported ${e.reportDate ?? "?"}): EPS ${e.epsActual ?? "?"} vs est ${e.epsEstimate ?? "?"}; revenue ${e.revenueActual ?? "?"} vs est ${e.revenueEstimate ?? "?"}`)
        .join("\n")
    : "none";
  return `Stock: ${input.ticker} (${input.name}). Sector: ${input.sector ?? "unknown"}. Industry: ${input.industry ?? "unknown"}.
Today (US Eastern): ${input.today}
Computed by code: market exposure sub-score ${input.marketExposure}, technical sub-score ${input.technical} (trend: ${input.technicalTrend}).
Next earnings report: ${input.nextReportDate ?? "unknown"}
Earnings history (oldest first):
${earn}

${untrusted("company_news", news || "(no company news in the last 7 days)")}`;
}
