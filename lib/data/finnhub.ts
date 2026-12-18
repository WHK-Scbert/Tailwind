// Finnhub implementation: quotes, profile, company and market news, earnings, symbol search.
// Docs: https://finnhub.io/docs/api . Free-plan coverage changes: check https://finnhub.io/pricing.
// Candles are not taken from Finnhub (its candle endpoint is not on the free plan); see twelvedata.ts.
import { z } from "zod";
import type { Candle, CompanyProfile, EarningsDate, EarningsQuarter, NewsItem, Quote, SymbolMatch } from "../types";
import { ProviderError, ymd, type MarketDataProvider } from "./provider";
import { fetchJsonWithBackoff, TokenBucket } from "./rateLimiter";

const BASE = "https://finnhub.io/api/v1";

// Reported free limit is 60 calls/minute; stay a little under it.
const bucket = new TokenBucket(20, 50 / 60);

const QuoteSchema = z.object({
  c: z.number(), // current
  d: z.number().nullable(), // change
  dp: z.number().nullable(), // percent change
  pc: z.number(), // previous close
  t: z.number(),
});

const ProfileSchema = z
  .object({
    name: z.string().optional(),
    ticker: z.string().optional(),
    exchange: z.string().optional(),
    finnhubIndustry: z.string().optional(),
    marketCapitalization: z.number().optional(),
    weburl: z.string().optional(),
  })
  .passthrough();

const NewsSchema = z.array(
  z.object({
    id: z.number(),
    headline: z.string(),
    summary: z.string().default(""),
    source: z.string().default(""),
    url: z.string().default(""),
    datetime: z.number(),
  }),
);

const EarningsSurpriseSchema = z.array(
  z.object({
    actual: z.number().nullable(),
    estimate: z.number().nullable(),
    period: z.string(),
    quarter: z.number().optional(),
    year: z.number().optional(),
  }),
);

const CalendarSchema = z.object({
  earningsCalendar: z
    .array(
      z.object({
        date: z.string(),
        epsActual: z.number().nullable().optional(),
        epsEstimate: z.number().nullable().optional(),
        revenueActual: z.number().nullable().optional(),
        revenueEstimate: z.number().nullable().optional(),
        quarter: z.number().nullable().optional(),
        year: z.number().nullable().optional(),
      }),
    )
    .default([]),
});

const SearchSchema = z.object({
  result: z.array(z.object({ symbol: z.string(), description: z.string(), type: z.string().optional() })).default([]),
});

// Finnhub's industry labels are coarse; use them as both sector and industry.
export class FinnhubProvider implements MarketDataProvider {
  readonly name = "finnhub";
  constructor(private apiKey: string) {}

  private async get<T>(path: string, params: Record<string, string>, schema: z.ZodType<T>): Promise<T> {
    const qs = new URLSearchParams(params).toString();
    const body = await fetchJsonWithBackoff(`${BASE}${path}?${qs}`, {
      provider: this.name,
      bucket,
      headers: { "X-Finnhub-Token": this.apiKey },
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new ProviderError(this.name, `unexpected response from ${path}: ${parsed.error.message.slice(0, 300)}`);
    return parsed.data;
  }

  async getQuote(ticker: string): Promise<Quote> {
    const q = await this.get("/quote", { symbol: ticker }, QuoteSchema);
    if (!q.c && !q.pc) throw new ProviderError(this.name, `no quote for ${ticker}`);
    const changePct = q.dp ?? (q.pc ? ((q.c - q.pc) / q.pc) * 100 : 0);
    return { ticker, price: q.c, changePct, previousClose: q.pc, fetchedAt: new Date().toISOString() };
  }

  async getDailyCandles(): Promise<Candle[]> {
    throw new ProviderError(this.name, "daily candles are served by Twelve Data in this app");
  }

  async getCompanyProfile(ticker: string): Promise<CompanyProfile> {
    const p = await this.get("/stock/profile2", { symbol: ticker }, ProfileSchema);
    if (!p.name) throw new ProviderError(this.name, `no profile for ${ticker}`);
    return {
      ticker,
      name: p.name,
      exchange: p.exchange,
      sector: p.finnhubIndustry,
      industry: p.finnhubIndustry,
      marketCap: p.marketCapitalization ? p.marketCapitalization * 1e6 : undefined,
      website: p.weburl,
    };
  }

  private mapNews(items: z.infer<typeof NewsSchema>): NewsItem[] {
    return items.map((n) => ({
      id: `fh-${n.id}`,
      headline: n.headline,
      summary: n.summary,
      source: n.source,
      url: n.url,
      publishedAt: new Date(n.datetime * 1000).toISOString(),
    }));
  }

  async getCompanyNews(ticker: string, from: Date, to: Date): Promise<NewsItem[]> {
    const items = await this.get("/company-news", { symbol: ticker, from: ymd(from), to: ymd(to) }, NewsSchema);
    return this.mapNews(items);
  }

  async getMarketNews(): Promise<NewsItem[]> {
    const items = await this.get("/news", { category: "general" }, NewsSchema);
    return this.mapNews(items);
  }

  async getEarningsHistory(ticker: string): Promise<EarningsQuarter[]> {
    // EPS actual vs estimate (free plan reportedly returns the last 4 quarters),
    // merged with the earnings calendar for revenue and report dates.
    const to = new Date();
    const from = new Date(to.getTime() - 2.2 * 365 * 86400_000);
    const [surprises, cal] = await Promise.all([
      this.get("/stock/earnings", { symbol: ticker }, EarningsSurpriseSchema).catch(() => []),
      this.get("/calendar/earnings", { symbol: ticker, from: ymd(from), to: ymd(to) }, CalendarSchema).catch(() => ({ earningsCalendar: [] })),
    ]);
    const byKey = new Map<string, EarningsQuarter>();
    for (const c of cal.earningsCalendar) {
      if (!c.year || !c.quarter) continue;
      byKey.set(`${c.year}Q${c.quarter}`, {
        period: quarterEnd(c.year, c.quarter),
        epsActual: c.epsActual ?? null,
        epsEstimate: c.epsEstimate ?? null,
        revenueActual: c.revenueActual ?? null,
        revenueEstimate: c.revenueEstimate ?? null,
        reportDate: c.date,
      });
    }
    for (const s of surprises) {
      const key = s.year && s.quarter ? `${s.year}Q${s.quarter}` : s.period;
      const prev = byKey.get(key);
      byKey.set(key, {
        period: s.period,
        epsActual: s.actual ?? prev?.epsActual ?? null,
        epsEstimate: s.estimate ?? prev?.epsEstimate ?? null,
        revenueActual: prev?.revenueActual ?? null,
        revenueEstimate: prev?.revenueEstimate ?? null,
        reportDate: prev?.reportDate ?? null,
      });
    }
    return [...byKey.values()]
      .filter((q) => q.epsActual !== null || q.revenueActual !== null)
      .sort((a, b) => a.period.localeCompare(b.period))
      .slice(-8);
  }

  async getEarningsCalendar(ticker: string): Promise<EarningsDate | null> {
    const from = new Date();
    const to = new Date(from.getTime() + 150 * 86400_000);
    const cal = await this.get("/calendar/earnings", { symbol: ticker, from: ymd(from), to: ymd(to) }, CalendarSchema);
    const next = cal.earningsCalendar.map((c) => c.date).sort()[0];
    return next ? { nextReportDate: next } : null;
  }

  async searchSymbols(query: string): Promise<SymbolMatch[]> {
    const r = await this.get("/search", { q: query }, SearchSchema);
    return r.result
      .filter((m) => !m.symbol.includes(".") && (m.type === undefined || m.type === "" || /stock|etp|etf|adr/i.test(m.type)))
      .slice(0, 12)
      .map((m) => ({ ticker: m.symbol, name: m.description, type: m.type }));
  }
}

function quarterEnd(year: number, q: number) {
  const month = q * 3;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${last}`;
}
