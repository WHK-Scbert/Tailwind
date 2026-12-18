import YahooFinance from "yahoo-finance2";
import type { Candle, ChartRange, NewsItem, Quote, SearchResult, StockSnapshot } from "../types";

const yf = new YahooFinance({ suppressNotices: ["yahooSurvey"] });

// Yahoo occasionally changes response shapes; don't let schema drift take the app down.
const LOOSE = { validateResult: false } as const;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

const num = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (v && typeof v === "object" && "raw" in v) return num((v as Any).raw);
  return null;
};
const iso = (v: unknown): string | null => {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(typeof v === "number" && v < 1e12 ? v * 1000 : (v as Any));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

function toQuote(q: Any): Quote {
  return {
    symbol: q.symbol,
    name: q.longName ?? q.shortName ?? q.symbol,
    exchange: q.fullExchangeName ?? q.exchange,
    currency: q.currency,
    quoteType: q.quoteType,
    marketState: q.marketState,
    price: num(q.regularMarketPrice),
    change: num(q.regularMarketChange),
    changePct: num(q.regularMarketChangePercent) != null ? num(q.regularMarketChangePercent)! / 100 : null,
    previousClose: num(q.regularMarketPreviousClose),
    open: num(q.regularMarketOpen),
    dayLow: num(q.regularMarketDayLow),
    dayHigh: num(q.regularMarketDayHigh),
    volume: num(q.regularMarketVolume),
    avgVolume: num(q.averageDailyVolume3Month),
    marketCap: num(q.marketCap),
    fiftyTwoWeekLow: num(q.fiftyTwoWeekLow),
    fiftyTwoWeekHigh: num(q.fiftyTwoWeekHigh),
  };
}

export async function search(query: string): Promise<SearchResult[]> {
  const res: Any = await yf.search(query, { quotesCount: 8, newsCount: 0 }, LOOSE);
  return (res.quotes ?? [])
    .filter((q: Any) => q.symbol && q.isYahooFinance !== false)
    .map((q: Any) => ({
      symbol: q.symbol,
      name: q.longname ?? q.shortname ?? q.symbol,
      exchange: q.exchDisp ?? q.exchange,
      type: q.typeDisp ?? q.quoteType,
    }));
}

export async function quotes(symbols: string[]): Promise<Quote[]> {
  const res: Any = await yf.quote(symbols, {}, LOOSE);
  const list: Any[] = Array.isArray(res) ? res : [res];
  const bySymbol = new Map(list.filter(Boolean).map((q) => [q.symbol, toQuote(q)]));
  return symbols.map((s) => bySymbol.get(s)).filter((q): q is Quote => !!q);
}

const RANGES: Record<ChartRange, { days: number | "ytd" | "max"; interval: "5m" | "15m" | "1d" | "1wk" | "1mo" }> = {
  "1D": { days: 1, interval: "5m" },
  "5D": { days: 5, interval: "15m" },
  "1M": { days: 31, interval: "1d" },
  "6M": { days: 183, interval: "1d" },
  YTD: { days: "ytd", interval: "1d" },
  "1Y": { days: 366, interval: "1d" },
  "5Y": { days: 5 * 366, interval: "1wk" },
  MAX: { days: "max", interval: "1mo" },
};

export async function candles(symbol: string, range: ChartRange): Promise<Candle[]> {
  const { days, interval } = RANGES[range];
  const now = new Date();
  let period1: Date;
  if (days === "ytd") period1 = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  else if (days === "max") period1 = new Date("1970-01-02");
  // Pad intraday windows so weekends and holidays still return the last session(s).
  else period1 = new Date(now.getTime() - (days <= 5 ? days + 4 : days) * 86_400_000);

  const res: Any = await yf.chart(symbol, { period1, interval }, LOOSE);
  let out: Candle[] = (res.quotes ?? [])
    .filter((q: Any) => q.close != null && q.open != null)
    .map((q: Any) => ({
      time: Math.floor(new Date(q.date).getTime() / 1000),
      open: q.open,
      high: q.high ?? Math.max(q.open, q.close),
      low: q.low ?? Math.min(q.open, q.close),
      close: q.close,
      volume: q.volume ?? 0,
    }));

  if (typeof days === "number" && days <= 5 && out.length) {
    // Keep only the most recent `days` trading sessions.
    const sessions = [...new Set(out.map((c) => new Date(c.time * 1000).toISOString().slice(0, 10)))];
    const keep = new Set(sessions.slice(-days));
    out = out.filter((c) => keep.has(new Date(c.time * 1000).toISOString().slice(0, 10)));
  }
  return out;
}

async function news(symbol: string): Promise<NewsItem[]> {
  const res: Any = await yf.search(symbol, { quotesCount: 0, newsCount: 10 }, LOOSE);
  return (res.news ?? []).map((n: Any) => ({
    title: n.title,
    publisher: n.publisher,
    link: n.link,
    publishedAt: iso(n.providerPublishTime) ?? undefined,
  }));
}

export async function snapshot(symbol: string): Promise<Omit<StockSnapshot, "technicals" | "source" | "fetchedAt">> {
  const [quoteList, summary, newsItems] = await Promise.all([
    quotes([symbol]),
    yf
      .quoteSummary(
        symbol,
        {
          modules: [
            "summaryDetail",
            "defaultKeyStatistics",
            "financialData",
            "assetProfile",
            "recommendationTrend",
            "earnings",
            "calendarEvents",
          ],
        },
        LOOSE,
      )
      .catch(() => ({})) as Promise<Any>,
    news(symbol).catch(() => []),
  ]);
  const quote = quoteList[0];
  if (!quote) throw new SymbolNotFoundError(symbol);

  const sd = summary.summaryDetail ?? {};
  const ks = summary.defaultKeyStatistics ?? {};
  const fd = summary.financialData ?? {};
  const ap = summary.assetProfile ?? {};
  const trend = summary.recommendationTrend?.trend?.[0];
  const quarterly: Any[] = summary.earnings?.earningsChart?.quarterly ?? [];

  return {
    quote,
    fundamentals: {
      trailingPE: num(sd.trailingPE),
      forwardPE: num(sd.forwardPE) ?? num(ks.forwardPE),
      pegRatio: num(ks.pegRatio),
      priceToBook: num(ks.priceToBook),
      priceToSales: num(sd.priceToSalesTrailing12Months),
      evToEbitda: num(ks.enterpriseToEbitda),
      enterpriseValue: num(ks.enterpriseValue),
      eps: num(ks.trailingEps),
      forwardEps: num(ks.forwardEps),
      dividendYield: num(sd.dividendYield),
      payoutRatio: num(sd.payoutRatio),
      beta: num(sd.beta) ?? num(ks.beta),
      grossMargin: num(fd.grossMargins),
      operatingMargin: num(fd.operatingMargins),
      profitMargin: num(fd.profitMargins) ?? num(ks.profitMargins),
      returnOnEquity: num(fd.returnOnEquity),
      returnOnAssets: num(fd.returnOnAssets),
      revenue: num(fd.totalRevenue),
      revenueGrowth: num(fd.revenueGrowth),
      earningsGrowth: num(fd.earningsGrowth),
      ebitda: num(fd.ebitda),
      freeCashflow: num(fd.freeCashflow),
      totalCash: num(fd.totalCash),
      totalDebt: num(fd.totalDebt),
      debtToEquity: num(fd.debtToEquity),
      currentRatio: num(fd.currentRatio),
      sharesOutstanding: num(ks.sharesOutstanding),
      shortPercentOfFloat: num(ks.shortPercentOfFloat),
      heldByInstitutions: num(ks.heldPercentInstitutions),
      heldByInsiders: num(ks.heldPercentInsiders),
    },
    analyst: {
      recommendation: fd.recommendationKey ?? null,
      recommendationMean: num(fd.recommendationMean),
      analystCount: num(fd.numberOfAnalystOpinions),
      targetMean: num(fd.targetMeanPrice),
      targetHigh: num(fd.targetHighPrice),
      targetLow: num(fd.targetLowPrice),
      breakdown: trend
        ? {
            strongBuy: trend.strongBuy ?? 0,
            buy: trend.buy ?? 0,
            hold: trend.hold ?? 0,
            sell: trend.sell ?? 0,
            strongSell: trend.strongSell ?? 0,
          }
        : null,
    },
    profile: {
      sector: ap.sector ?? null,
      industry: ap.industry ?? null,
      country: ap.country ?? null,
      employees: num(ap.fullTimeEmployees),
      website: ap.website ?? null,
      summary: ap.longBusinessSummary ?? null,
    },
    earnings: {
      nextDate: iso(summary.calendarEvents?.earnings?.earningsDate?.[0]),
      quarters: quarterly.map((q) => ({
        period: String(q.date),
        actual: num(q.actual),
        estimate: num(q.estimate),
      })),
    },
    news: newsItems,
  };
}

export class SymbolNotFoundError extends Error {
  constructor(symbol: string) {
    super(`No data found for "${symbol}".`);
    this.name = "SymbolNotFoundError";
  }
}
