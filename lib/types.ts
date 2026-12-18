// Shared domain types used by the data layer, scoring and UI.

export type Confidence = "low" | "medium" | "high";
export type Sentiment = "positive" | "neutral" | "negative";

export interface Quote {
  ticker: string;
  price: number;
  changePct: number;
  previousClose?: number;
  fetchedAt: string; // ISO
}

export interface Candle {
  date: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CompanyProfile {
  ticker: string;
  name: string;
  exchange?: string;
  sector?: string;
  industry?: string;
  marketCap?: number;
  website?: string;
}

export interface NewsItem {
  id: string; // stable provider id, e.g. "fh-123456" or "yh-<uuid>"
  headline: string;
  summary: string;
  source: string;
  url: string;
  publishedAt: string; // ISO
}

export interface EarningsQuarter {
  period: string; // YYYY-MM-DD (fiscal quarter end)
  epsActual: number | null;
  epsEstimate: number | null;
  revenueActual: number | null;
  revenueEstimate: number | null;
  reportDate: string | null;
}

export interface EarningsDate {
  nextReportDate: string; // YYYY-MM-DD
}

export interface SymbolMatch {
  ticker: string;
  name: string;
  type?: string;
}

export interface CompositeWeights {
  market_exposure: number;
  technical: number;
  news: number;
  earnings: number;
}

export interface SubScores {
  market_exposure: number;
  technical: number;
  news: number;
  earnings: number;
}

/**
 * Company fundamentals and analyst consensus (Yahoo Finance quoteSummary).
 * Every figure is null when the source does not report it. Ratios named *Margin, *Growth,
 * *Yield, returnOn* and heldBy* are fractions (0.25 means 25%). debtToEquity is a percentage.
 */
export interface Fundamentals {
  ticker: string;
  /** "sample" means deterministic made-up numbers from the offline fixture. */
  source: "yahoo" | "sample";
  fetchedAt: string; // ISO
  currency: string | null;
  valuation: {
    marketCap: number | null;
    enterpriseValue: number | null;
    trailingPE: number | null;
    forwardPE: number | null;
    pegRatio: number | null;
    priceToBook: number | null;
    priceToSales: number | null;
    evToEbitda: number | null;
    evToRevenue: number | null;
    trailingEps: number | null;
    forwardEps: number | null;
  };
  growth: {
    revenue: number | null;
    revenueGrowth: number | null;
    earningsGrowth: number | null;
    earningsQuarterlyGrowth: number | null;
  };
  margins: {
    grossMargin: number | null;
    operatingMargin: number | null;
    ebitdaMargin: number | null;
    profitMargin: number | null;
  };
  balanceSheet: {
    totalCash: number | null;
    totalDebt: number | null;
    debtToEquity: number | null;
    currentRatio: number | null;
    quickRatio: number | null;
    ebitda: number | null;
    operatingCashflow: number | null;
    freeCashflow: number | null;
  };
  returns: {
    returnOnEquity: number | null;
    returnOnAssets: number | null;
    dividendYield: number | null;
    payoutRatio: number | null;
  };
  trading: {
    beta: number | null;
    fiftyTwoWeekLow: number | null;
    fiftyTwoWeekHigh: number | null;
    sharesOutstanding: number | null;
    shortPercentOfFloat: number | null;
    heldByInstitutions: number | null;
    heldByInsiders: number | null;
  };
  analyst: {
    recommendation: string | null;
    /** 1 = strong buy … 5 = strong sell. */
    recommendationMean: number | null;
    analystCount: number | null;
    currentPrice: number | null;
    targetMean: number | null;
    targetMedian: number | null;
    targetHigh: number | null;
    targetLow: number | null;
    breakdown: { strongBuy: number; buy: number; hold: number; sell: number; strongSell: number } | null;
  };
}
