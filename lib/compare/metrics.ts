// The rows of the peer table on the Compare page, and which value in a row is the best.
// Shared with client components, so it must not import server code.
import type { Fundamentals } from "../types";
import { compactMoney } from "../ui";

export type Better = "high" | "low" | null;

export interface Metric {
  label: string;
  hint?: string;
  get: (f: Fundamentals) => number | null;
  fmt: (n: number, f: Fundamentals) => string;
  /** Which way is better; null when neither is (size, beta). */
  better: Better;
  /** Values that do not count when picking the best, such as a negative P/E. */
  eligible?: (n: number) => boolean;
}

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const signedPct = (n: number) => `${n > 0 ? "+" : ""}${(n * 100).toFixed(1)}%`;
const ratio = (n: number) => n.toFixed(2);
const money = (n: number, f: Fundamentals) => compactMoney(n, f.currency);
const positive = (n: number) => n > 0;

export const METRIC_GROUPS: { title: string; rows: Metric[] }[] = [
  {
    title: "Valuation",
    rows: [
      { label: "Market cap", get: (f) => f.valuation.marketCap, fmt: money, better: null },
      { label: "P/E (trailing)", get: (f) => f.valuation.trailingPE, fmt: ratio, better: "low", eligible: positive },
      { label: "P/E (forward)", get: (f) => f.valuation.forwardPE, fmt: ratio, better: "low", eligible: positive },
      { label: "PEG ratio", get: (f) => f.valuation.pegRatio, fmt: ratio, better: "low", eligible: positive },
      { label: "Price / sales", get: (f) => f.valuation.priceToSales, fmt: ratio, better: "low", eligible: positive },
      { label: "Price / book", get: (f) => f.valuation.priceToBook, fmt: ratio, better: "low", eligible: positive },
      { label: "EV / EBITDA", get: (f) => f.valuation.evToEbitda, fmt: ratio, better: "low", eligible: positive },
    ],
  },
  {
    title: "Growth",
    rows: [
      { label: "Revenue (12 months)", get: (f) => f.growth.revenue, fmt: money, better: null },
      { label: "Revenue growth", hint: "Latest quarter, year on year", get: (f) => f.growth.revenueGrowth, fmt: signedPct, better: "high" },
      { label: "Earnings growth", hint: "Latest quarter, year on year", get: (f) => f.growth.earningsGrowth, fmt: signedPct, better: "high" },
    ],
  },
  {
    title: "Profitability",
    rows: [
      { label: "Gross margin", get: (f) => f.margins.grossMargin, fmt: pct, better: "high" },
      { label: "Operating margin", get: (f) => f.margins.operatingMargin, fmt: pct, better: "high" },
      { label: "Net margin", get: (f) => f.margins.profitMargin, fmt: pct, better: "high" },
      { label: "Return on equity", get: (f) => f.returns.returnOnEquity, fmt: pct, better: "high" },
    ],
  },
  {
    title: "Balance sheet",
    rows: [
      { label: "Cash", get: (f) => f.balanceSheet.totalCash, fmt: money, better: null },
      { label: "Debt", get: (f) => f.balanceSheet.totalDebt, fmt: money, better: null },
      { label: "Debt / equity", get: (f) => f.balanceSheet.debtToEquity, fmt: (n) => `${n.toFixed(1)}%`, better: "low", eligible: (n) => n >= 0 },
      { label: "Current ratio", get: (f) => f.balanceSheet.currentRatio, fmt: ratio, better: "high" },
      { label: "Free cash flow", get: (f) => f.balanceSheet.freeCashflow, fmt: money, better: "high" },
    ],
  },
  {
    title: "Income and risk",
    rows: [
      { label: "Dividend yield", get: (f) => f.returns.dividendYield, fmt: pct, better: "high" },
      { label: "Beta", hint: "Swing against the market; 1 moves with it", get: (f) => f.trading.beta, fmt: ratio, better: null },
      { label: "Short interest", hint: "Share of the float sold short", get: (f) => f.trading.shortPercentOfFloat, fmt: pct, better: null },
    ],
  },
  {
    title: "Analysts",
    rows: [
      { label: "Rating", hint: "1 = strong buy, 5 = strong sell", get: (f) => f.analyst.recommendationMean, fmt: ratio, better: "low" },
      {
        label: "Upside to mean target",
        get: (f) => (f.analyst.targetMean !== null && f.analyst.currentPrice ? f.analyst.targetMean / f.analyst.currentPrice - 1 : null),
        fmt: signedPct,
        better: "high",
      },
      { label: "Analysts", get: (f) => f.analyst.analystCount, fmt: (n) => String(Math.round(n)), better: null },
    ],
  },
];

/** Index of the best value in a row, or -1 when there is no direction or fewer than two values to compare. */
export function bestIndex(values: (number | null)[], better: Better, eligible: (n: number) => boolean = () => true): number {
  if (!better) return -1;
  let best = -1;
  let count = 0;
  values.forEach((v, i) => {
    if (v === null || !Number.isFinite(v) || !eligible(v)) return;
    count++;
    if (best < 0 || (better === "high" ? v > values[best]! : v < values[best]!)) best = i;
  });
  return count >= 2 ? best : -1;
}
