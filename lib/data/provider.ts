// Market data provider interface (spec 5.1). Every data access goes through it,
// so providers can be swapped without touching the rest of the app.
import type { Candle, CompanyProfile, EarningsDate, EarningsQuarter, NewsItem, Quote, SymbolMatch } from "../types";

export interface MarketDataProvider {
  readonly name: string;
  getQuote(ticker: string): Promise<Quote>;
  getDailyCandles(ticker: string, from: Date, to: Date): Promise<Candle[]>;
  getCompanyProfile(ticker: string): Promise<CompanyProfile>;
  getCompanyNews(ticker: string, from: Date, to: Date): Promise<NewsItem[]>;
  getMarketNews(): Promise<NewsItem[]>;
  getEarningsHistory(ticker: string): Promise<EarningsQuarter[]>;
  getEarningsCalendar(ticker: string): Promise<EarningsDate | null>;
  searchSymbols(query: string): Promise<SymbolMatch[]>;
}

export class ProviderError extends Error {
  constructor(
    public provider: string,
    message: string,
    public status?: number,
  ) {
    super(`${provider}: ${message}`);
    this.name = "ProviderError";
  }
}

/** Thrown when a provider keeps answering HTTP 429 after backoff. `retryAt` is when to try again. */
export class RateLimitedError extends ProviderError {
  constructor(
    provider: string,
    public retryAt: Date,
  ) {
    super(provider, `rate limited, retry after ${retryAt.toISOString()}`, 429);
    this.name = "RateLimitedError";
  }
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}
