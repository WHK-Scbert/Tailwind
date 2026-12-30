// Daily candles for the chart, for any ticker. A stock on the account's watchlist is read from the
// database as before. Any other ticker comes from the data provider and is kept in doc_cache, so
// opening the same chart again does not spend another provider call.
import { validTicker } from "../asset";
import { BadRequestError } from "../errors";
import { ensureFreshCandles, getStockByTicker, loadCandles } from "../data/cache";
import { getProvider } from "../data/composite";
import { getDoc, isFresh, putDoc } from "../data/docCache";
import { ProviderError } from "../data/provider";
import { watches } from "../queries";
import { candleView } from "../views";


const KIND = "chart_candles";
const FRESH_MS = 6 * 3600_000;
const YEARS = 5;

interface Bar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ChartCandles {
  ticker: string;
  name: string;
  /** On this account's watchlist: scores, AI analysis and the Time Machine work on it. */
  watched: boolean;
  candles: Bar[];
  earningsDates: string[];
}

const bar = (c: Bar): Bar => ({ date: c.date, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume });

export async function chartCandles(rawTicker: string): Promise<ChartCandles> {
  const ticker = rawTicker.trim().toUpperCase();
  if (!validTicker(ticker)) throw new BadRequestError(`"${rawTicker}" is not a valid ticker.`);

  const stock = await getStockByTicker(ticker);
  // Stored candles only grow when something fetches the missing days: do that here when they are behind.
  if (stock) await ensureFreshCandles(stock.id, stock.ticker);
  if (stock && (await watches(stock.id))) {
    const view = await candleView(stock.id, "ALL");
    return { ticker, name: stock.name, watched: true, candles: view.candles.map(bar), earningsDates: view.earningsDates };
  }
  const name = stock?.name ?? ticker;
  // Price history is market data, shared by all accounts: use what is stored when another account follows the stock.
  if (stock) {
    const stored = await loadCandles(stock.id);
    if (stored.length > 0) return { ticker, name, watched: false, candles: stored.map(bar), earningsDates: [] };
  }

  const doc = await getDoc<Bar[]>(KIND, ticker);
  if (doc && isFresh(doc, FRESH_MS)) return { ticker, name, watched: false, candles: doc.data, earningsDates: [] };
  try {
    const now = new Date();
    const fetched = (await getProvider().getDailyCandles(ticker, new Date(now.getTime() - YEARS * 366 * 86400_000), now)).map(bar);
    if (fetched.length === 0) throw new ProviderError(getProvider().name, `no price history found for ${ticker}.`, 404);
    await putDoc(KIND, ticker, fetched);
    return { ticker, name, watched: false, candles: fetched, earningsDates: [] };
  } catch (e) {
    // The provider is down or out of calls: an older copy is better than no chart.
    if (doc) return { ticker, name, watched: false, candles: doc.data, earningsDates: [] };
    throw e;
  }
}
