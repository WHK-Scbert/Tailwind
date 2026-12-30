// Yahoo Finance implementation (via yahoo-finance2). Needs no API key, so it is the default
// provider: the app then runs with only a Claude key. Yahoo's endpoints are unofficial and
// can change or rate limit without notice; every call is wrapped so failures surface as
// ProviderError and the rest of the app keeps showing what is already stored in the database.
import YahooFinance from "yahoo-finance2";
import type { Candle, CompanyProfile, EarningsDate, EarningsQuarter, Fundamentals, InsiderActivity, InsiderTrade, NewsItem, Quote, SymbolMatch } from "../types";
import { isCrypto } from "../asset";
import { ProviderError, RateLimitedError, ymd, type MarketDataProvider } from "./provider";

const NAME = "yahoo";
const TIMEOUT_MS = 20_000;

// Yahoo changes response shapes from time to time; skip the library's strict schema check
// and read fields defensively instead, so drift degrades to missing values, not errors.
const LOOSE = { validateResult: false } as const;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

let yf: InstanceType<typeof YahooFinance> | null = null;
function client() {
  if (!yf) yf = new YahooFinance({ suppressNotices: ["yahooSurvey"] });
  return yf;
}

const num = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (v && typeof v === "object" && "raw" in v) return num((v as Any).raw);
  return null;
};

const toDate = (v: unknown): Date | null => {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(typeof v === "number" && v < 1e12 ? v * 1000 : (v as Any));
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Run one Yahoo call with a timeout and turn any failure into a ProviderError. */
async function call<T>(what: string, fn: (y: InstanceType<typeof YahooFinance>) => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fn(client()),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${TIMEOUT_MS / 1000} s`)), TIMEOUT_MS);
      }),
    ]);
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    const msg = (e as Error)?.message ?? String(e);
    if (/429|too many requests|rate.?limit/i.test(msg)) throw new RateLimitedError(NAME, new Date(Date.now() + 60_000));
    const notFound = /not found|no data found|delisted|404/i.test(msg);
    throw new ProviderError(NAME, `${what} failed: ${msg.slice(0, 300)}`, notFound ? 404 : undefined);
  } finally {
    clearTimeout(timer);
  }
}

function mapNews(items: Any[]): NewsItem[] {
  const out: NewsItem[] = [];
  for (const n of items ?? []) {
    const published = toDate(n?.providerPublishTime);
    if (!n?.uuid || !n?.title || !published) continue;
    out.push({
      id: `yh-${n.uuid}`,
      headline: String(n.title),
      // Yahoo's search endpoint returns headlines only.
      summary: "",
      source: String(n.publisher ?? "Yahoo Finance"),
      url: String(n.link ?? ""),
      publishedAt: published.toISOString(),
    });
  }
  return out;
}

const MARKET_NEWS_QUERIES = ["stock market today", "Federal Reserve economy", "Wall Street earnings"];

export class YahooProvider implements MarketDataProvider {
  readonly name = NAME;

  async getQuote(ticker: string): Promise<Quote> {
    const q: Any = await call(`quote ${ticker}`, (y) => y.quote(ticker, {}, LOOSE));
    const price = num(q?.regularMarketPrice);
    if (price === null) throw new ProviderError(NAME, `no quote for ${ticker}`, 404);
    const prev = num(q.regularMarketPreviousClose);
    const changePct = num(q.regularMarketChangePercent) ?? (prev ? ((price - prev) / prev) * 100 : 0);
    return { ticker, price, changePct, previousClose: prev ?? undefined, fetchedAt: new Date().toISOString() };
  }

  async getDailyCandles(ticker: string, from: Date, to: Date): Promise<Candle[]> {
    const res: Any = await call(`candles ${ticker}`, (y) =>
      // period2 is exclusive, so step one day past `to` to include the latest session.
      y.chart(ticker, { period1: from, period2: new Date(to.getTime() + 86400_000), interval: "1d" }, LOOSE),
    );
    // Bars are stamped with the session open in UTC; shift by the exchange offset to get the local trading date.
    const offsetMs = (num(res?.meta?.gmtoffset) ?? 0) * 1000;
    const lo = ymd(from);
    const hi = ymd(to);
    const byDate = new Map<string, Candle>();
    for (const q of res?.quotes ?? []) {
      const d = toDate(q?.date);
      const open = num(q?.open);
      const close = num(q?.close);
      if (!d || open === null || close === null) continue;
      const date = ymd(new Date(d.getTime() + offsetMs));
      if (date < lo || date > hi) continue;
      byDate.set(date, {
        date,
        open,
        high: num(q.high) ?? Math.max(open, close),
        low: num(q.low) ?? Math.min(open, close),
        close,
        volume: num(q.volume) ?? 0,
      });
    }
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  async getCompanyProfile(ticker: string): Promise<CompanyProfile> {
    const [q, summary] = await Promise.all([
      call<Any>(`profile ${ticker}`, (y) => y.quote(ticker, {}, LOOSE)),
      // Funds and indexes have no assetProfile; that is not an error.
      call<Any>(`profile ${ticker}`, (y) => y.quoteSummary(ticker, { modules: ["assetProfile"] }, LOOSE)).catch(() => ({})),
    ]);
    const name = q?.longName ?? q?.shortName;
    if (!name) throw new ProviderError(NAME, `no profile for ${ticker}`, 404);
    const ap = summary?.assetProfile ?? {};
    return {
      ticker,
      name: String(name),
      exchange: q.fullExchangeName ?? q.exchange ?? undefined,
      sector: ap.sector ?? undefined,
      industry: ap.industry ?? undefined,
      marketCap: num(q.marketCap) ?? undefined,
      website: ap.website ?? undefined,
    };
  }

  async getCompanyNews(ticker: string, from: Date, to: Date): Promise<NewsItem[]> {
    const res: Any = await call(`news ${ticker}`, (y) => y.search(ticker, { quotesCount: 0, newsCount: 40 }, LOOSE));
    const want = ticker.toUpperCase();
    // Search results can include general stories; keep those Yahoo tags with this ticker
    // (items with no tags at all are kept, since the search itself was for the ticker).
    const relevant = (res?.news ?? []).filter((n: Any) => !Array.isArray(n?.relatedTickers) || n.relatedTickers.length === 0 || n.relatedTickers.includes(want));
    const lo = from.toISOString();
    const hi = to.toISOString();
    return mapNews(relevant).filter((n) => n.publishedAt >= lo && n.publishedAt <= hi);
  }

  async getMarketNews(): Promise<NewsItem[]> {
    const results = await Promise.allSettled(
      MARKET_NEWS_QUERIES.map((q) => call<Any>("market news", (y) => y.search(q, { quotesCount: 0, newsCount: 25 }, LOOSE))),
    );
    const ok = results.filter((r): r is PromiseFulfilledResult<Any> => r.status === "fulfilled");
    if (!ok.length) throw (results[0] as PromiseRejectedResult).reason;
    const seen = new Map<string, NewsItem>();
    for (const r of ok) for (const n of mapNews(r.value?.news)) if (!seen.has(n.id)) seen.set(n.id, n);
    return [...seen.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }

  async getEarningsHistory(ticker: string): Promise<EarningsQuarter[]> {
    const s: Any = await call(`earnings ${ticker}`, (y) => y.quoteSummary(ticker, { modules: ["earnings", "earningsHistory"] }, LOOSE));
    return mapEarnings(s);
  }

  async getEarningsCalendar(ticker: string): Promise<EarningsDate | null> {
    const s: Any = await call(`earnings calendar ${ticker}`, (y) => y.quoteSummary(ticker, { modules: ["calendarEvents"] }, LOOSE));
    const today = ymd(new Date());
    const next = ((s?.calendarEvents?.earnings?.earningsDate ?? []) as unknown[])
      .map(toDate)
      .filter((d): d is Date => d !== null)
      .map(ymd)
      .filter((d) => d >= today)
      .sort()[0];
    return next ? { nextReportDate: next } : null;
  }

  async searchSymbols(query: string): Promise<SymbolMatch[]> {
    const res: Any = await call("symbol search", (y) => y.search(query, { quotesCount: 15, newsCount: 0 }, LOOSE));
    return ((res?.quotes ?? []) as Any[])
      .filter((q) => q?.symbol && q.isYahooFinance !== false && /^(EQUITY|ETF|CRYPTOCURRENCY)$/i.test(q.quoteType ?? ""))
      // Same scope as the Finnhub provider: US listings only (foreign listings carry a ".XX" suffix).
      .filter((q) => !String(q.symbol).includes("."))
      // Cryptocurrencies only as priced in US dollars (BTC-USD), not every currency pair.
      .filter((q) => !/^CRYPTOCURRENCY$/i.test(q.quoteType ?? "") || isCrypto(String(q.symbol)))
      .slice(0, 12)
      .map((q) => ({
        ticker: String(q.symbol),
        name: String(q.longname ?? q.shortname ?? q.symbol),
        type: /^CRYPTOCURRENCY$/i.test(q.quoteType ?? "") ? "Crypto" : (q.typeDisp ?? q.quoteType),
      }));
  }
}

/** Yahoo reports the last four quarters: EPS actual vs estimate, plus revenue (no revenue estimate). Exported for tests. */
export function mapEarnings(s: Any): EarningsQuarter[] {
  const revenueByQuarter = new Map<string, number>();
  for (const f of s?.earnings?.financialsChart?.quarterly ?? []) {
    const rev = num(f?.revenue);
    if (f?.date && rev !== null) revenueByQuarter.set(String(f.date), rev);
  }
  const byPeriod = new Map<string, EarningsQuarter>();
  for (const q of s?.earnings?.earningsChart?.quarterly ?? []) {
    const end = toDate(q?.periodEndDate);
    if (!end) continue;
    const period = ymd(end);
    const reported = toDate(q.reportedDate);
    byPeriod.set(period, {
      period,
      epsActual: num(q.actual),
      epsEstimate: num(q.estimate),
      revenueActual: revenueByQuarter.get(String(q.date)) ?? null,
      revenueEstimate: null,
      reportDate: reported ? ymd(reported) : null,
    });
  }
  // earningsHistory covers the same quarters; use it to fill anything the chart lacks.
  for (const h of s?.earningsHistory?.history ?? []) {
    const end = toDate(h?.quarter);
    if (!end) continue;
    const period = ymd(end);
    const prev = byPeriod.get(period);
    byPeriod.set(period, {
      period,
      epsActual: prev?.epsActual ?? num(h.epsActual),
      epsEstimate: prev?.epsEstimate ?? num(h.epsEstimate),
      revenueActual: prev?.revenueActual ?? null,
      revenueEstimate: null,
      reportDate: prev?.reportDate ?? null,
    });
  }
  return [...byPeriod.values()]
    .filter((q) => q.epsActual !== null || q.revenueActual !== null)
    .sort((a, b) => a.period.localeCompare(b.period))
    .slice(-8);
}

const FUNDAMENTAL_MODULES = ["price", "summaryDetail", "defaultKeyStatistics", "financialData", "recommendationTrend"] as const;

/** Map a quoteSummary response to Fundamentals. Exported for tests. */
export function mapFundamentals(ticker: string, s: Any, fetchedAt = new Date().toISOString()): Fundamentals {
  const pr = s?.price ?? {};
  const sd = s?.summaryDetail ?? {};
  const ks = s?.defaultKeyStatistics ?? {};
  const fd = s?.financialData ?? {};
  const trend = s?.recommendationTrend?.trend?.[0];
  return {
    ticker,
    source: "yahoo",
    fetchedAt,
    currency: fd.financialCurrency ?? pr.currency ?? sd.currency ?? null,
    name: typeof (pr.longName ?? pr.shortName) === "string" ? String(pr.longName ?? pr.shortName) : null,
    valuation: {
      marketCap: num(pr.marketCap) ?? num(sd.marketCap),
      enterpriseValue: num(ks.enterpriseValue),
      trailingPE: num(sd.trailingPE),
      forwardPE: num(sd.forwardPE) ?? num(ks.forwardPE),
      pegRatio: num(ks.pegRatio),
      priceToBook: num(ks.priceToBook),
      priceToSales: num(sd.priceToSalesTrailing12Months),
      evToEbitda: num(ks.enterpriseToEbitda),
      evToRevenue: num(ks.enterpriseToRevenue),
      trailingEps: num(ks.trailingEps),
      forwardEps: num(ks.forwardEps),
    },
    growth: {
      revenue: num(fd.totalRevenue),
      revenueGrowth: num(fd.revenueGrowth),
      earningsGrowth: num(fd.earningsGrowth),
      earningsQuarterlyGrowth: num(ks.earningsQuarterlyGrowth),
    },
    margins: {
      grossMargin: num(fd.grossMargins),
      operatingMargin: num(fd.operatingMargins),
      ebitdaMargin: num(fd.ebitdaMargins),
      profitMargin: num(fd.profitMargins) ?? num(ks.profitMargins),
    },
    balanceSheet: {
      totalCash: num(fd.totalCash),
      totalDebt: num(fd.totalDebt),
      debtToEquity: num(fd.debtToEquity),
      currentRatio: num(fd.currentRatio),
      quickRatio: num(fd.quickRatio),
      ebitda: num(fd.ebitda),
      operatingCashflow: num(fd.operatingCashflow),
      freeCashflow: num(fd.freeCashflow),
    },
    returns: {
      returnOnEquity: num(fd.returnOnEquity),
      returnOnAssets: num(fd.returnOnAssets),
      dividendYield: num(sd.dividendYield),
      payoutRatio: num(sd.payoutRatio),
    },
    trading: {
      beta: num(sd.beta) ?? num(ks.beta),
      fiftyTwoWeekLow: num(sd.fiftyTwoWeekLow),
      fiftyTwoWeekHigh: num(sd.fiftyTwoWeekHigh),
      sharesOutstanding: num(ks.sharesOutstanding),
      shortPercentOfFloat: num(ks.shortPercentOfFloat),
      heldByInstitutions: num(ks.heldPercentInstitutions),
      heldByInsiders: num(ks.heldPercentInsiders),
    },
    analyst: {
      recommendation: typeof fd.recommendationKey === "string" && fd.recommendationKey !== "none" ? fd.recommendationKey : null,
      recommendationMean: num(fd.recommendationMean),
      analystCount: num(fd.numberOfAnalystOpinions),
      currentPrice: num(fd.currentPrice) ?? num(pr.regularMarketPrice),
      targetMean: num(fd.targetMeanPrice),
      targetMedian: num(fd.targetMedianPrice),
      targetHigh: num(fd.targetHighPrice),
      targetLow: num(fd.targetLowPrice),
      breakdown: trend
        ? {
            strongBuy: num(trend.strongBuy) ?? 0,
            buy: num(trend.buy) ?? 0,
            hold: num(trend.hold) ?? 0,
            sell: num(trend.sell) ?? 0,
            strongSell: num(trend.strongSell) ?? 0,
          }
        : null,
    },
  };
}

/** Live fundamentals and analyst consensus for one ticker. Not cached here; see lib/data/fundamentals.ts. */
export async function getFundamentals(ticker: string): Promise<Fundamentals> {
  const s: Any = await call(`fundamentals ${ticker}`, (y) => y.quoteSummary(ticker, { modules: [...FUNDAMENTAL_MODULES] }, LOOSE));
  return mapFundamentals(ticker, s);
}

/** Tickers Yahoo lists as similar to this one ("people also watch"), best match first. */
export async function getSimilarSymbols(ticker: string): Promise<string[]> {
  const r: Any = await call(`similar ${ticker}`, (y) => y.recommendationsBySymbol(ticker, {}, LOOSE));
  const row = Array.isArray(r) ? r[0] : r;
  return (row?.recommendedSymbols ?? []).map((x: Any) => String(x?.symbol ?? "")).filter(Boolean);
}

/** Stock splits since 1985, oldest first. `ratio` is new shares per old share. */
export async function getSplits(ticker: string): Promise<{ date: string; ratio: number }[]> {
  const res: Any = await call(`splits ${ticker}`, (y) => y.chart(ticker, { period1: new Date("1985-01-01"), interval: "3mo", events: "split" }, LOOSE));
  const raw = res?.events?.splits;
  const list: Any[] = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? Object.values(raw) : [];
  const out: { date: string; ratio: number }[] = [];
  for (const s of list) {
    const d = toDate(s?.date);
    const n = num(s?.numerator);
    const den = num(s?.denominator);
    if (d && n && den) out.push({ date: ymd(d), ratio: n / den });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Map a quoteSummary response to insider activity. Exported for tests. */
export function mapInsiders(ticker: string, s: Any, fetchedAt = new Date().toISOString()): InsiderActivity {
  const trades: InsiderTrade[] = [];
  for (const t of s?.insiderTransactions?.transactions ?? []) {
    const d = toDate(t?.startDate);
    if (!d || !t?.filerName) continue;
    const text = String(t.transactionText ?? "");
    const kind = /\b(sale|sold)\b/i.test(text) ? "sell" : /\b(purchase|bought|buy)\b/i.test(text) ? "buy" : "other";
    trades.push({ date: ymd(d), name: String(t.filerName), relation: String(t.filerRelation ?? ""), kind, shares: num(t.shares), value: num(t.value), text });
  }
  trades.sort((a, b) => b.date.localeCompare(a.date));
  const n = s?.netSharePurchaseActivity;
  return {
    ticker,
    source: "yahoo",
    fetchedAt,
    trades: trades.slice(0, 40),
    sixMonths: n
      ? { buyShares: num(n.buyInfoShares), sellShares: num(n.sellInfoShares), netShares: num(n.netInfoShares), buyCount: num(n.buyInfoCount), sellCount: num(n.sellInfoCount) }
      : null,
  };
}

export async function getInsiders(ticker: string): Promise<InsiderActivity> {
  const s: Any = await call(`insiders ${ticker}`, (y) => y.quoteSummary(ticker, { modules: ["insiderTransactions", "netSharePurchaseActivity"] }, LOOSE));
  return mapInsiders(ticker, s);
}
