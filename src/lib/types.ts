export interface Candle {
  /** Unix seconds (UTC). */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type ChartRange = "1D" | "5D" | "1M" | "6M" | "YTD" | "1Y" | "5Y" | "MAX";
export const CHART_RANGES: ChartRange[] = ["1D", "5D", "1M", "6M", "YTD", "1Y", "5Y", "MAX"];

export interface SearchResult {
  symbol: string;
  name: string;
  exchange?: string;
  type?: string;
}

export interface Quote {
  symbol: string;
  name: string;
  exchange?: string;
  currency?: string;
  quoteType?: string;
  marketState?: string;
  price: number | null;
  change: number | null;
  changePct: number | null;
  previousClose?: number | null;
  open?: number | null;
  dayLow?: number | null;
  dayHigh?: number | null;
  volume?: number | null;
  avgVolume?: number | null;
  marketCap?: number | null;
  fiftyTwoWeekLow?: number | null;
  fiftyTwoWeekHigh?: number | null;
}

/** Ratios are fractions (0.25 = 25%) unless noted. */
export interface Fundamentals {
  trailingPE?: number | null;
  forwardPE?: number | null;
  pegRatio?: number | null;
  priceToBook?: number | null;
  priceToSales?: number | null;
  evToEbitda?: number | null;
  enterpriseValue?: number | null;
  eps?: number | null;
  forwardEps?: number | null;
  dividendYield?: number | null;
  payoutRatio?: number | null;
  beta?: number | null;
  grossMargin?: number | null;
  operatingMargin?: number | null;
  profitMargin?: number | null;
  returnOnEquity?: number | null;
  returnOnAssets?: number | null;
  revenue?: number | null;
  revenueGrowth?: number | null;
  earningsGrowth?: number | null;
  ebitda?: number | null;
  freeCashflow?: number | null;
  totalCash?: number | null;
  totalDebt?: number | null;
  /** Percent, as Yahoo reports it (150 = 1.5x). */
  debtToEquity?: number | null;
  currentRatio?: number | null;
  sharesOutstanding?: number | null;
  shortPercentOfFloat?: number | null;
  heldByInstitutions?: number | null;
  heldByInsiders?: number | null;
}

export interface AnalystView {
  recommendation?: string | null;
  /** 1 = strong buy … 5 = strong sell. */
  recommendationMean?: number | null;
  analystCount?: number | null;
  targetMean?: number | null;
  targetHigh?: number | null;
  targetLow?: number | null;
  breakdown?: { strongBuy: number; buy: number; hold: number; sell: number; strongSell: number } | null;
}

export interface Profile {
  sector?: string | null;
  industry?: string | null;
  country?: string | null;
  employees?: number | null;
  website?: string | null;
  summary?: string | null;
}

export interface EarningsQuarter {
  period: string;
  actual: number | null;
  estimate: number | null;
}

export interface NewsItem {
  title: string;
  publisher?: string;
  link: string;
  /** ISO timestamp. */
  publishedAt?: string;
}

export interface Technicals {
  asOf: number;
  close: number;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  ema12: number | null;
  ema26: number | null;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHist: number | null;
  bollUpper: number | null;
  bollLower: number | null;
  atr14: number | null;
  /** Annualised stdev of daily log returns over 30 sessions (fraction). */
  volatility30d: number | null;
  /** Total return over the window (fraction). */
  return1m: number | null;
  return3m: number | null;
  return6m: number | null;
  return1y: number | null;
  /** Drawdown from the 52-week closing high (negative fraction). */
  drawdownFromHigh: number | null;
  signals: TechnicalSignal[];
}

export interface TechnicalSignal {
  label: string;
  stance: "bullish" | "bearish" | "neutral";
  detail: string;
}

export interface StockSnapshot {
  source: "yahoo" | "demo";
  fetchedAt: string;
  quote: Quote;
  fundamentals: Fundamentals;
  analyst: AnalystView;
  profile: Profile;
  earnings: { nextDate?: string | null; quarters: EarningsQuarter[] };
  news: NewsItem[];
  technicals: Technicals | null;
}

export interface MarketOverview {
  source: "yahoo" | "demo";
  quotes: Quote[];
}
