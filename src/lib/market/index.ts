import { computeTechnicals } from "../indicators";
import type { Candle, ChartRange, MarketOverview, Quote, SearchResult, StockSnapshot } from "../types";
import * as demo from "./demo";
import * as yahoo from "./yahoo";

export { SymbolNotFoundError } from "./yahoo";

export const SOURCE: "yahoo" | "demo" = process.env.MARKET_DATA === "demo" ? "demo" : "yahoo";
const provider = SOURCE === "demo" ? demo : yahoo;

/** Tiny in-memory TTL cache: spares Yahoo repeat hits and keeps Claude's prompt prefix stable between chat turns. */
const cache = new Map<string, { expires: number; value: Promise<unknown> }>();
function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as Promise<T>;
  const value = load();
  cache.set(key, { expires: Date.now() + ttlMs, value });
  value.catch(() => cache.delete(key));
  if (cache.size > 500) {
    for (const [k, v] of cache) if (v.expires <= Date.now()) cache.delete(k);
  }
  return value;
}

export function normalizeSymbol(raw: string): string {
  const s = decodeURIComponent(raw).trim().toUpperCase();
  if (!/^[A-Z0-9.^=\-]{1,15}$/.test(s)) throw new yahoo.SymbolNotFoundError(raw);
  return s;
}

export function searchSymbols(query: string): Promise<SearchResult[]> {
  return cached(`search:${query.toLowerCase()}`, 10 * 60_000, () => provider.search(query));
}

export function getCandles(symbol: string, range: ChartRange): Promise<Candle[]> {
  const intraday = range === "1D" || range === "5D";
  return cached(`candles:${symbol}:${range}`, intraday ? 60_000 : 10 * 60_000, () => provider.candles(symbol, range));
}

export function getSnapshot(symbol: string): Promise<StockSnapshot> {
  return cached(`snapshot:${symbol}`, 5 * 60_000, async () => {
    const [base, daily] = await Promise.all([
      provider.snapshot(symbol),
      getCandles(symbol, "1Y").catch(() => [] as Candle[]),
    ]);
    return {
      source: SOURCE,
      fetchedAt: new Date().toISOString(),
      ...base,
      technicals: computeTechnicals(daily),
    };
  });
}

export function getQuotes(symbols: string[]): Promise<Quote[]> {
  const list = [...new Set(symbols)].slice(0, 30);
  return cached(`quotes:${list.join(",")}`, 60_000, () => provider.quotes(list));
}

export const INDEX_SYMBOLS = ["^GSPC", "^IXIC", "^DJI", "^VIX"];

export function getMarketOverview(): Promise<MarketOverview> {
  return cached("market", 60_000, async () => ({
    source: SOURCE,
    quotes: await provider.quotes(INDEX_SYMBOLS),
  }));
}
