// Result shapes of the Claude insight jobs. Shared with client components:
// this file must not import server code.

export interface EarningsCallSummary {
  /** The quarter the summary covers, as the company names it, e.g. "Q4 fiscal 2026". */
  quarter: string;
  /** Date the results were reported, YYYY-MM-DD, or "" when not found. */
  report_date: string;
  headline: string;
  summary: string;
  themes: { title: string; detail: string }[];
  guidance: { metric: string; direction: "raised" | "lowered" | "maintained" | "introduced" | "withdrawn" | "unclear"; detail: string }[];
  tone: "confident" | "cautious" | "mixed" | "defensive";
  tone_reason: string;
  /** Company-specific operating figures (subscribers, units, segment revenue and so on). */
  kpis: { name: string; value: string; period: string; change: string }[];
  risks: string[];
}

export interface StoredEarningsCall {
  content: EarningsCallSummary;
  sources: { url: string; title: string }[];
  model: string;
  runAt: string;
}

export interface PortfolioReview {
  summary: string;
  concentration: { title: string; detail: string }[];
  risks: { title: string; detail: string }[];
  strengths: { title: string; detail: string }[];
  questions: string[];
}

export interface StoredPortfolioReview {
  content: PortfolioReview;
  model: string;
  runAt: string;
}
