// Compare page data: closing prices and fundamentals for a handful of tickers, and a list of
// similar stocks to start from. Server only. Prices go through chartCandles, so a ticker that is
// not on any watchlist is fetched once and kept in doc_cache like on the Chart page.
import { isCrypto, validTicker } from "../asset";
import { chartCandles } from "../chart/candles";
import { dataMode } from "../data/composite";
import { getDoc, isFresh, putDoc } from "../data/docCache";
import { fixturePeers } from "../data/fixture";
import { fundamentalsEmpty, loadFundamentals } from "../data/fundamentals";
import { getSimilarSymbols } from "../data/yahoo";
import { BadRequestError } from "../errors";
import { MAX_COMPARE, parseTickers } from "./math";
import type { CompareEntry } from "./types";

export type { CompareEntry };


const msg = (e: unknown) => (e as Error)?.message?.replace(/^\w+: /, "") ?? "could not be loaded";

async function entry(ticker: string): Promise<CompareEntry> {
  const [candles, fundamentals] = await Promise.all([
    chartCandles(ticker).catch((e: unknown) => e as Error),
    isCrypto(ticker) ? Promise.resolve(null) : loadFundamentals(ticker).catch(() => null),
  ]);
  const f = fundamentals && !fundamentalsEmpty(fundamentals) ? fundamentals : null;
  if (candles instanceof Error) return { ticker, name: f?.name ?? ticker, closes: [], fundamentals: f, error: msg(candles) };
  const name = candles.name !== ticker ? candles.name : (f?.name ?? ticker);
  return { ticker, name, closes: candles.candles.map((c) => [c.date, c.close]), fundamentals: f };
}

export async function compareData(raw: string | null): Promise<CompareEntry[]> {
  const tickers = parseTickers(raw, validTicker);
  if (tickers.length === 0) throw new BadRequestError("Give one or more tickers, for example ?t=AAPL,MSFT.");
  return Promise.all(tickers.map(entry));
}

const PEERS_KIND = "peers";
const PEERS_FRESH_MS = 7 * 86400_000;
const CRYPTO_PEERS = ["BTC-USD", "ETH-USD", "SOL-USD", "XRP-USD", "BNB-USD", "DOGE-USD"];

/** Up to five stocks similar to this one: Yahoo's "people also watch" list, kept for a week. */
export async function findPeers(rawTicker: string): Promise<{ peers: string[]; source: "yahoo" | "sample" | "list" }> {
  const ticker = rawTicker.trim().toUpperCase();
  if (!validTicker(ticker)) throw new BadRequestError(`"${rawTicker}" is not a valid ticker.`);
  const limit = MAX_COMPARE - 1;
  const clean = (list: string[]) => list.map((t) => t.toUpperCase()).filter((t) => t !== ticker && validTicker(t)).slice(0, limit);
  if (dataMode() === "fixture") return { peers: clean(fixturePeers(ticker)), source: "sample" };
  if (isCrypto(ticker)) return { peers: clean(CRYPTO_PEERS), source: "list" };
  const doc = await getDoc<string[]>(PEERS_KIND, ticker);
  if (doc && isFresh(doc, PEERS_FRESH_MS)) return { peers: clean(doc.data), source: "yahoo" };
  try {
    const found = clean(await getSimilarSymbols(ticker));
    await putDoc(PEERS_KIND, ticker, found);
    return { peers: found, source: "yahoo" };
  } catch (e) {
    if (doc) return { peers: clean(doc.data), source: "yahoo" };
    throw e;
  }
}
