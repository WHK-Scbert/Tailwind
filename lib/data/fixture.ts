// Offline sample provider (MARKET_DATA_PROVIDER=fixture). Deterministic synthetic
// data so the app, tests and demo run with no keys and no network. Every headline
// says it is sample data so it is never mistaken for real news.
import type { Candle, CompanyProfile, EarningsDate, EarningsQuarter, Fundamentals, NewsItem, Quote, SymbolMatch } from "../types";
import { ProviderError, ymd, type MarketDataProvider } from "./provider";

const KNOWN: Record<string, { name: string; sector: string; base: number; drift: number }> = {
  NVDA: { name: "NVIDIA Corp (sample)", sector: "Semiconductors", base: 120, drift: 0.0009 },
  JPM: { name: "JPMorgan Chase & Co (sample)", sector: "Banking", base: 210, drift: 0.0004 },
  XOM: { name: "Exxon Mobil Corp (sample)", sector: "Energy", base: 110, drift: 0.0002 },
  AAPL: { name: "Apple Inc (sample)", sector: "Technology", base: 190, drift: 0.0003 },
  MSFT: { name: "Microsoft Corp (sample)", sector: "Technology", base: 420, drift: 0.0004 },
  UNH: { name: "UnitedHealth Group (sample)", sector: "Health Care", base: 500, drift: -0.0003 },
};

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function meta(ticker: string) {
  return KNOWN[ticker] ?? { name: `${ticker} Inc (sample)`, sector: "Technology", base: 50 + (hash(ticker) % 200), drift: 0.0002 };
}

/** Business days between from and to, inclusive, oldest first. */
function businessDays(from: Date, to: Date): string[] {
  const out: string[] = [];
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  while (d <= to) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) out.push(ymd(d));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export function fixtureCandles(ticker: string, from: Date, to: Date): Candle[] {
  // Generate a fixed 6-year path ending "today" so every range is a slice of one series.
  const end = to;
  const start = new Date(end.getTime() - 6 * 365 * 86400_000);
  const days = businessDays(start, end);
  const m = meta(ticker);
  const r = rng(hash(ticker));
  let price = m.base * 0.45;
  const out: Candle[] = [];
  for (const date of days) {
    const shock = (r() - 0.5) * 0.04 + m.drift + Math.sin(out.length / 60) * 0.002;
    const open = price;
    const close = Math.max(1, price * (1 + shock));
    const high = Math.max(open, close) * (1 + r() * 0.012);
    const low = Math.min(open, close) * (1 - r() * 0.012);
    const volume = Math.round(5e6 + r() * 2e7);
    out.push({ date, open: round(open), high: round(high), low: round(low), close: round(close), volume });
    price = close;
  }
  const f = ymd(from);
  return out.filter((c) => c.date >= f);
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}

const TEMPLATES: [string, string][] = [
  ["{T} beats quarterly estimates on strong demand", "Sample item: the company reported results above consensus and raised its outlook."],
  ["Analysts trim {T} targets on margin worries", "Sample item: two brokers cut price targets, citing cost pressure."],
  ["{T} announces new product line", "Sample item: the launch targets enterprise customers in 2027."],
  ["Regulators open review touching {T}'s sector", "Sample item: a review could affect pricing across the industry."],
  ["{T} shares move with sector after macro data", "Sample item: the stock tracked its peers after the inflation print."],
];

export class FixtureProvider implements MarketDataProvider {
  readonly name = "fixture";

  async getQuote(ticker: string): Promise<Quote> {
    const c = fixtureCandles(ticker, new Date(Date.now() - 10 * 86400_000), new Date());
    if (c.length < 2) throw new ProviderError(this.name, "no data");
    const lastC = c[c.length - 1];
    const prev = c[c.length - 2];
    return {
      ticker,
      price: lastC.close,
      changePct: ((lastC.close - prev.close) / prev.close) * 100,
      previousClose: prev.close,
      fetchedAt: new Date().toISOString(),
    };
  }

  async getDailyCandles(ticker: string, from: Date, to: Date) {
    return fixtureCandles(ticker, from, to);
  }

  async getCompanyProfile(ticker: string): Promise<CompanyProfile> {
    const m = meta(ticker);
    return { ticker, name: m.name, exchange: "NASDAQ (sample)", sector: m.sector, industry: m.sector };
  }

  async getCompanyNews(ticker: string, from: Date, to: Date): Promise<NewsItem[]> {
    const r = rng(hash(ticker + ymd(to)));
    const n = 3 + Math.floor(r() * 3);
    const out: NewsItem[] = [];
    for (let i = 0; i < n; i++) {
      const [h, s] = TEMPLATES[(hash(ticker) + i) % TEMPLATES.length];
      const t = new Date(to.getTime() - (i + 0.5) * ((to.getTime() - from.getTime()) / (n + 1)));
      out.push({
        id: `fx-${ticker}-${ymd(t)}-${i}`,
        headline: `[Sample] ${h.replace("{T}", ticker)}`,
        summary: s,
        source: "Sample Wire",
        url: "",
        publishedAt: t.toISOString(),
      });
    }
    return out;
  }

  async getMarketNews(): Promise<NewsItem[]> {
    const today = ymd(new Date());
    const items = [
      ["Fed holds rates steady, signals patience", "Sample item: policymakers kept the target range unchanged."],
      ["Chip stocks slip on export-rule reports", "Sample item: reports of tighter export rules weighed on semiconductor names."],
      ["Oil rises as supply talks stall", "Sample item: crude gained after producers failed to agree on output."],
      ["Bank earnings season opens with solid lending", "Sample item: large banks reported stronger net interest income."],
      ["Consumer sentiment edges lower", "Sample item: the monthly survey fell for a second month."],
      ["AI capex questions resurface after a big-cap miss", "Sample item: a cloud provider's guidance raised questions about AI spending."],
    ];
    return items.map(([h, s], i) => ({
      id: `fx-mkt-${today}-${i}`,
      headline: `[Sample] ${h}`,
      summary: s,
      source: "Sample Wire",
      url: "",
      publishedAt: new Date(Date.now() - i * 3600_000).toISOString(),
    }));
  }

  async getEarningsHistory(ticker: string): Promise<EarningsQuarter[]> {
    const r = rng(hash(ticker + "eps"));
    const out: EarningsQuarter[] = [];
    const now = new Date();
    let eps = 1 + r() * 2;
    let rev = 5e9 + r() * 2e10;
    for (let i = 8; i >= 1; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i * 3, 0));
      const est = round(eps);
      const act = round(eps * (1 + (r() - 0.4) * 0.15));
      out.push({
        period: ymd(d),
        epsEstimate: est,
        epsActual: act,
        revenueEstimate: Math.round(rev),
        revenueActual: Math.round(rev * (1 + (r() - 0.45) * 0.06)),
        reportDate: ymd(new Date(d.getTime() + 25 * 86400_000)),
      });
      eps *= 1.03;
      rev *= 1.02;
    }
    return out;
  }

  async getEarningsCalendar(ticker: string): Promise<EarningsDate | null> {
    const days = 10 + (hash(ticker) % 70);
    return { nextReportDate: ymd(new Date(Date.now() + days * 86400_000)) };
  }

  async searchSymbols(query: string): Promise<SymbolMatch[]> {
    const q = query.toUpperCase();
    const hits = Object.entries(KNOWN)
      .filter(([t, m]) => t.includes(q) || m.name.toUpperCase().includes(q))
      .map(([t, m]) => ({ ticker: t, name: m.name, type: "Common Stock" }));
    if (/^[A-Z.]{1,6}$/.test(q) && !hits.some((h) => h.ticker === q)) hits.push({ ticker: q, name: `${q} Inc (sample)`, type: "Common Stock" });
    return hits;
  }
}

/** Deterministic made-up fundamentals for offline mode. `source: "sample"` so the UI labels them. */
export function fixtureFundamentals(ticker: string): Fundamentals {
  const r = rng(hash(`${ticker}-fundamentals`));
  const between = (lo: number, hi: number, dp = 2) => {
    const f = 10 ** dp;
    return Math.round((lo + r() * (hi - lo)) * f) / f;
  };
  const candles = fixtureCandles(ticker, new Date(Date.now() - 370 * 86400_000), new Date());
  const price = candles[candles.length - 1]?.close ?? meta(ticker).base;
  const shares = Math.round(between(0.5, 8) * 1e9);
  const marketCap = Math.round(price * shares);
  const eps = between(2, 12);
  const revenue = Math.round(marketCap / between(3, 9));
  const profitMargin = between(0.08, 0.3, 3);
  const ebitda = Math.round(revenue * (profitMargin + 0.1));
  const totalDebt = Math.round(revenue * between(0.1, 0.6));
  const totalCash = Math.round(revenue * between(0.1, 0.5));
  const enterpriseValue = marketCap + totalDebt - totalCash;
  const strongBuy = Math.round(between(2, 12, 0));
  const buy = Math.round(between(5, 20, 0));
  const hold = Math.round(between(3, 14, 0));
  const sell = Math.round(between(0, 4, 0));
  const strongSell = Math.round(between(0, 2, 0));
  const targetMean = Math.round(price * between(0.95, 1.25) * 100) / 100;
  return {
    ticker,
    source: "sample",
    // Fixed per day so the same sample is returned (and cached by Claude) all day.
    fetchedAt: `${ymd(new Date())}T00:00:00.000Z`,
    currency: "USD",
    valuation: {
      marketCap,
      enterpriseValue,
      trailingPE: Math.round((price / eps) * 100) / 100,
      forwardPE: Math.round((price / (eps * 1.1)) * 100) / 100,
      pegRatio: between(0.8, 3),
      priceToBook: between(1.5, 20),
      priceToSales: Math.round((marketCap / revenue) * 100) / 100,
      evToEbitda: Math.round((enterpriseValue / ebitda) * 100) / 100,
      evToRevenue: Math.round((enterpriseValue / revenue) * 100) / 100,
      trailingEps: eps,
      forwardEps: Math.round(eps * 110) / 100,
    },
    growth: {
      revenue,
      revenueGrowth: between(-0.05, 0.25, 3),
      earningsGrowth: between(-0.1, 0.35, 3),
      earningsQuarterlyGrowth: between(-0.1, 0.35, 3),
    },
    margins: {
      grossMargin: Math.round((profitMargin + between(0.15, 0.35, 3)) * 1000) / 1000,
      operatingMargin: Math.round((profitMargin + 0.05) * 1000) / 1000,
      ebitdaMargin: Math.round((profitMargin + 0.1) * 1000) / 1000,
      profitMargin,
    },
    balanceSheet: {
      totalCash,
      totalDebt,
      debtToEquity: between(20, 160, 1),
      currentRatio: between(0.8, 2.5),
      quickRatio: between(0.6, 2),
      ebitda,
      operatingCashflow: Math.round(revenue * profitMargin * 1.2),
      freeCashflow: Math.round(revenue * profitMargin * 0.9),
    },
    returns: {
      returnOnEquity: between(0.08, 0.45, 3),
      returnOnAssets: between(0.03, 0.2, 3),
      dividendYield: between(0, 0.03, 4),
      payoutRatio: between(0, 0.5, 3),
    },
    trading: {
      beta: between(0.7, 1.6),
      fiftyTwoWeekLow: Math.min(...candles.map((c) => c.low)),
      fiftyTwoWeekHigh: Math.max(...candles.map((c) => c.high)),
      sharesOutstanding: shares,
      shortPercentOfFloat: between(0.005, 0.05, 4),
      heldByInstitutions: between(0.5, 0.85, 3),
      heldByInsiders: between(0.001, 0.08, 4),
    },
    analyst: {
      recommendation: "buy",
      recommendationMean: between(1.6, 2.8),
      analystCount: strongBuy + buy + hold + sell + strongSell,
      currentPrice: price,
      targetMean,
      targetMedian: Math.round(targetMean * 1.01 * 100) / 100,
      targetHigh: Math.round(targetMean * 1.25 * 100) / 100,
      targetLow: Math.round(targetMean * 0.75 * 100) / 100,
      breakdown: { strongBuy, buy, hold, sell, strongSell },
    },
  };
}
