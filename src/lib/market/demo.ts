/**
 * Offline demo provider: deterministic synthetic data so the app can run without
 * network access to Yahoo Finance (MARKET_DATA=demo). Nothing here is real.
 */
import type { Candle, ChartRange, Quote, SearchResult, StockSnapshot } from "../types";
import { SymbolNotFoundError } from "./yahoo";

const UNIVERSE: Record<string, { name: string; sector: string; industry: string; base: number; type?: string }> = {
  AAPL: { name: "Apple Inc. (demo)", sector: "Technology", industry: "Consumer Electronics", base: 210 },
  MSFT: { name: "Microsoft Corporation (demo)", sector: "Technology", industry: "Software", base: 440 },
  NVDA: { name: "NVIDIA Corporation (demo)", sector: "Technology", industry: "Semiconductors", base: 135 },
  GOOGL: { name: "Alphabet Inc. (demo)", sector: "Communication Services", industry: "Internet Content", base: 180 },
  AMZN: { name: "Amazon.com, Inc. (demo)", sector: "Consumer Cyclical", industry: "Internet Retail", base: 200 },
  TSLA: { name: "Tesla, Inc. (demo)", sector: "Consumer Cyclical", industry: "Auto Manufacturers", base: 260 },
  META: { name: "Meta Platforms, Inc. (demo)", sector: "Communication Services", industry: "Internet Content", base: 580 },
  JPM: { name: "JPMorgan Chase & Co. (demo)", sector: "Financial Services", industry: "Banks", base: 240 },
  "^GSPC": { name: "S&P 500 (demo)", sector: "", industry: "", base: 5900, type: "INDEX" },
  "^IXIC": { name: "NASDAQ Composite (demo)", sector: "", industry: "", base: 19200, type: "INDEX" },
  "^DJI": { name: "Dow Jones Industrial Average (demo)", sector: "", industry: "", base: 43500, type: "INDEX" },
  "^VIX": { name: "CBOE Volatility Index (demo)", sector: "", industry: "", base: 16, type: "INDEX" },
};

function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STEP: Record<ChartRange, { count: number; seconds: number }> = {
  "1D": { count: 78, seconds: 300 },
  "5D": { count: 130, seconds: 900 },
  "1M": { count: 22, seconds: 86_400 },
  "6M": { count: 126, seconds: 86_400 },
  YTD: { count: 180, seconds: 86_400 },
  "1Y": { count: 252, seconds: 86_400 },
  "5Y": { count: 260, seconds: 7 * 86_400 },
  MAX: { count: 240, seconds: 30 * 86_400 },
};

function meta(symbol: string) {
  const m = UNIVERSE[symbol];
  if (!m) throw new SymbolNotFoundError(symbol);
  return m;
}

export async function candles(symbol: string, range: ChartRange): Promise<Candle[]> {
  const { base } = meta(symbol);
  const { count, seconds } = STEP[range];
  const rand = rng(symbol);
  const vol = (UNIVERSE[symbol].type ? 0.008 : 0.016) * Math.sqrt(seconds / 86_400);
  const drift = 0.0003 * (seconds / 86_400);
  // Generate backwards from a fixed "today" price so every range ends at the same close.
  const end = Math.floor(Date.now() / 1000 / seconds) * seconds;
  const closes = [base];
  for (let i = 1; i <= count; i++) {
    const z = Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
    closes.push(closes[i - 1] / Math.exp(drift + vol * z));
  }
  closes.reverse();
  const out: Candle[] = [];
  for (let i = 1; i < closes.length; i++) {
    const open = closes[i - 1];
    const close = closes[i];
    const wick = Math.abs(close - open) * (0.3 + rand()) + close * vol * 0.3 * rand();
    out.push({
      time: end - (closes.length - 1 - i) * seconds,
      open,
      close,
      high: Math.max(open, close) + wick,
      low: Math.min(open, close) - wick,
      volume: Math.round((20 + 60 * rand()) * 1e6 * Math.sqrt(seconds / 86_400)),
    });
  }
  return out;
}

async function quote(symbol: string): Promise<Quote> {
  const m = meta(symbol);
  const year = await candles(symbol, "1Y");
  const last = year[year.length - 1];
  const prev = year[year.length - 2];
  const closes = year.map((c) => c.close);
  const rand = rng(symbol + "q");
  return {
    symbol,
    name: m.name,
    exchange: "Demo Exchange",
    currency: "USD",
    quoteType: m.type ?? "EQUITY",
    marketState: "CLOSED",
    price: last.close,
    change: last.close - prev.close,
    changePct: last.close / prev.close - 1,
    previousClose: prev.close,
    open: last.open,
    dayLow: last.low,
    dayHigh: last.high,
    volume: last.volume,
    avgVolume: Math.round(year.reduce((a, c) => a + c.volume, 0) / year.length),
    marketCap: m.type ? null : last.close * (2 + 12 * rand()) * 1e9,
    fiftyTwoWeekLow: Math.min(...closes),
    fiftyTwoWeekHigh: Math.max(...closes),
  };
}

export async function quotes(symbols: string[]): Promise<Quote[]> {
  return Promise.all(symbols.filter((s) => UNIVERSE[s]).map(quote));
}

export async function search(query: string): Promise<SearchResult[]> {
  const q = query.trim().toUpperCase();
  return Object.entries(UNIVERSE)
    .filter(([s, m]) => s.includes(q) || m.name.toUpperCase().includes(q))
    .map(([symbol, m]) => ({ symbol, name: m.name, exchange: "Demo", type: m.type ?? "Equity" }));
}

export async function snapshot(symbol: string): Promise<Omit<StockSnapshot, "technicals" | "source" | "fetchedAt">> {
  const m = meta(symbol);
  const q = await quote(symbol);
  const r = rng(symbol + "f");
  const price = q.price!;
  const eps = price / (14 + 30 * r());
  const isIndex = !!m.type;
  const between = (lo: number, hi: number) => lo + (hi - lo) * r();
  return {
    quote: q,
    fundamentals: isIndex
      ? {}
      : {
          trailingPE: price / eps,
          forwardPE: price / (eps * between(1.05, 1.25)),
          pegRatio: between(0.8, 3),
          priceToBook: between(2, 40),
          priceToSales: between(2, 25),
          evToEbitda: between(10, 45),
          enterpriseValue: q.marketCap! * between(0.95, 1.1),
          eps,
          forwardEps: eps * between(1.05, 1.25),
          dividendYield: between(0, 0.025),
          payoutRatio: between(0, 0.4),
          beta: between(0.8, 1.9),
          grossMargin: between(0.3, 0.75),
          operatingMargin: between(0.1, 0.45),
          profitMargin: between(0.08, 0.35),
          returnOnEquity: between(0.1, 0.6),
          returnOnAssets: between(0.04, 0.25),
          revenue: q.marketCap! / between(4, 15),
          revenueGrowth: between(-0.02, 0.4),
          earningsGrowth: between(-0.1, 0.6),
          ebitda: q.marketCap! / between(15, 40),
          freeCashflow: q.marketCap! / between(25, 60),
          totalCash: q.marketCap! * between(0.01, 0.06),
          totalDebt: q.marketCap! * between(0.01, 0.08),
          debtToEquity: between(10, 180),
          currentRatio: between(0.8, 3),
          sharesOutstanding: q.marketCap! / price,
          shortPercentOfFloat: between(0.005, 0.04),
          heldByInstitutions: between(0.45, 0.8),
          heldByInsiders: between(0.001, 0.13),
        },
    analyst: isIndex
      ? {}
      : {
          recommendation: "buy",
          recommendationMean: between(1.5, 2.6),
          analystCount: Math.round(between(20, 55)),
          targetMean: price * between(1.02, 1.2),
          targetHigh: price * between(1.25, 1.5),
          targetLow: price * between(0.7, 0.92),
          breakdown: { strongBuy: 12, buy: 21, hold: 9, sell: 2, strongSell: 1 },
        },
    profile: {
      sector: m.sector || null,
      industry: m.industry || null,
      country: "United States",
      employees: isIndex ? null : Math.round(between(20, 220)) * 1000,
      website: null,
      summary:
        "Demo mode: this profile and every figure on the page are synthetic placeholders generated locally, not real market data.",
    },
    earnings: {
      nextDate: null,
      quarters: isIndex
        ? []
        : ["Q1", "Q2", "Q3", "Q4"].map((p, i) => {
            const estimate = (eps / 4) * (0.9 + 0.05 * i);
            return { period: `${p} (demo)`, estimate, actual: estimate * between(0.93, 1.12) };
          }),
    },
    news: [
      "Sample headline: quarterly results land ahead of expectations",
      "Sample headline: analysts revisit price targets after product event",
      "Sample headline: sector rotation weighs on large caps",
    ].map((title, i) => ({
      title,
      publisher: "Demo Wire",
      link: "#",
      publishedAt: new Date(Date.now() - (i + 1) * 5 * 3_600_000).toISOString(),
    })),
  };
}
