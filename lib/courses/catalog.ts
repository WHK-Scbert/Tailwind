// The course outline: which courses exist, in what order, and which Tailwind screen each lesson's
// exercise opens. The same for every language; the text is in lib/courses/content/.
// Shared with client components: no server imports.
import type { CourseOutline } from "./types";

// Practice tickers are large, well-known US stocks with long price histories. They are chosen
// only because their charts show the patterns clearly, never as a suggestion to buy or sell.
const chart = (ticker: string) => ({ href: `/chart/${ticker}`, label: "chart" as const });
// The stock page needs the stock on the watchlist, so those exercises start from the Portfolio page.
const portfolio = { href: "/", label: "portfolio" as const };

export const COURSES: CourseOutline[] = [
  {
    slug: "stock-market-basics",
    level: "beginner",
    tone: "var(--accent)",
    lessons: [
      { slug: "what-is-a-stock", minutes: 10, tool: portfolio },
      { slug: "exchanges-and-orders", minutes: 12, tool: chart("AAPL") },
      { slug: "why-prices-move", minutes: 12, tool: portfolio },
      { slug: "reading-candlesticks", minutes: 12, tool: chart("MSFT") },
      { slug: "reading-a-company", minutes: 15, tool: portfolio },
      { slug: "risk-and-diversification", minutes: 12, tool: chart("SPY") },
    ],
  },
  {
    slug: "reading-price-charts",
    level: "beginner",
    tone: "var(--pos-mid)",
    lessons: [
      { slug: "trends-and-structure", minutes: 12, tool: chart("MSFT") },
      { slug: "support-and-resistance", minutes: 14, tool: chart("AAPL") },
      { slug: "trend-lines-and-channels", minutes: 14, tool: chart("NVDA") },
      { slug: "volume", minutes: 12, tool: chart("AMZN") },
      { slug: "fibonacci-retracement", minutes: 15, tool: chart("GOOGL") },
      { slug: "putting-it-together", minutes: 15, tool: chart("SPY") },
    ],
  },
  {
    slug: "technical-indicators",
    level: "intermediate",
    tone: "var(--warn)",
    lessons: [
      { slug: "what-indicators-measure", minutes: 10, tool: chart("SPY") },
      { slug: "moving-averages", minutes: 14, tool: chart("MSFT") },
      { slug: "rsi-and-momentum", minutes: 14, tool: chart("AAPL") },
      { slug: "macd", minutes: 12, tool: chart("NVDA") },
      { slug: "volatility-bollinger-atr", minutes: 14, tool: chart("TSLA") },
      { slug: "testing-ideas", minutes: 15, tool: chart("SPY") },
    ],
  },
];

export function findCourse(slug: string): CourseOutline | undefined {
  return COURSES.find((c) => c.slug === slug);
}
