// Picks the MarketDataProvider (spec 5.2). The default is Yahoo Finance, which needs no key.
// With Finnhub and Twelve Data keys the composite below is used instead:
// Finnhub for quotes, news, earnings, profile and search; Twelve Data for daily candles.
import { FinnhubProvider } from "./finnhub";
import { FixtureProvider } from "./fixture";
import { ConfigError, type MarketDataProvider } from "./provider";
import { TwelveDataProvider } from "./twelvedata";
import { YahooProvider } from "./yahoo";

export class CompositeProvider implements MarketDataProvider {
  readonly name = "finnhub+twelvedata";
  constructor(
    private finnhub: FinnhubProvider,
    private twelve: TwelveDataProvider,
  ) {}
  getQuote(t: string) {
    return this.finnhub.getQuote(t);
  }
  getDailyCandles(t: string, from: Date, to: Date) {
    return this.twelve.getDailyCandles(t, from, to);
  }
  getCompanyProfile(t: string) {
    return this.finnhub.getCompanyProfile(t);
  }
  getCompanyNews(t: string, from: Date, to: Date) {
    return this.finnhub.getCompanyNews(t, from, to);
  }
  getMarketNews() {
    return this.finnhub.getMarketNews();
  }
  getEarningsHistory(t: string) {
    return this.finnhub.getEarningsHistory(t);
  }
  getEarningsCalendar(t: string) {
    return this.finnhub.getEarningsCalendar(t);
  }
  searchSymbols(q: string) {
    return this.finnhub.searchSymbols(q);
  }
}

let cached: MarketDataProvider | null = null;

/** Which market data source is in use. */
export type DataMode = "fixture" | "finnhub" | "yahoo";

/**
 * Provider selection, from the environment:
 * - MARKET_DATA_PROVIDER=fixture: offline sample data.
 * - MARKET_DATA_PROVIDER=finnhub: Finnhub + Twelve Data (both keys required).
 * - unset or "live", with both FINNHUB_API_KEY and TWELVEDATA_API_KEY present: Finnhub + Twelve Data.
 * - anything else (including "yahoo", and "live" without both keys): Yahoo Finance, which needs no key.
 */
export function resolveDataMode(env: Record<string, string | undefined> = process.env): DataMode {
  const want = (env.MARKET_DATA_PROVIDER ?? "").trim().toLowerCase();
  if (want === "fixture") return "fixture";
  if (want === "finnhub") return "finnhub";
  const bothKeys = Boolean(env.FINNHUB_API_KEY && env.TWELVEDATA_API_KEY);
  if ((want === "" || want === "live") && bothKeys) return "finnhub";
  return "yahoo";
}

export function dataMode(): DataMode {
  return resolveDataMode();
}

/** Short description of the data source for status lines. */
export function dataSourceLabel(mode: DataMode = dataMode()): string {
  if (mode === "fixture") return "offline sample data (MARKET_DATA_PROVIDER=fixture)";
  if (mode === "finnhub") return "Finnhub and Twelve Data (API keys)";
  return "Yahoo Finance (no API key needed)";
}

export function getProvider(): MarketDataProvider {
  if (cached) return cached;
  const mode = dataMode();
  if (mode === "fixture") {
    cached = new FixtureProvider();
    return cached;
  }
  if (mode === "yahoo") {
    cached = new YahooProvider();
    return cached;
  }
  const fh = process.env.FINNHUB_API_KEY;
  const td = process.env.TWELVEDATA_API_KEY;
  const missing = [!fh && "FINNHUB_API_KEY", !td && "TWELVEDATA_API_KEY"].filter(Boolean);
  if (missing.length) {
    throw new ConfigError(`MARKET_DATA_PROVIDER=finnhub needs ${missing.join(" and ")} in .env.local. Remove MARKET_DATA_PROVIDER to use Yahoo Finance, which needs no key.`);
  }
  cached = new CompositeProvider(new FinnhubProvider(fh!), new TwelveDataProvider(td!));
  return cached;
}

/** For tests. */
export function setProvider(p: MarketDataProvider | null) {
  cached = p;
}
