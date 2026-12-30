// Intraday bars and the extended-hours price for the Chart page, for any ticker. Server only.
// Bars come from the data provider on demand and are never stored: see lib/data/intraday.ts.
import { validTicker } from "../asset";
import { BadRequestError } from "../errors";
import { loadChartIntraday, loadExtendedQuote, type IntradayChart } from "../data/intraday";
import { chartCandles } from "./candles";
import { INTRADAY_INTERVALS, type ExtendedQuote, type IntradayInterval } from "./types";

function cleanTicker(raw: string) {
  const ticker = raw.trim().toUpperCase();
  if (!validTicker(ticker)) throw new BadRequestError(`"${raw}" is not a valid ticker.`);
  return ticker;
}

/** Sample data starts near the stock's last daily close, so the intraday chart lines up with the daily one. */
const lastDailyClose = (ticker: string) => async () => {
  const c = (await chartCandles(ticker)).candles;
  return c[c.length - 1]?.close ?? 100;
};

export async function chartIntraday(rawTicker: string, rawInterval: string): Promise<IntradayChart> {
  const ticker = cleanTicker(rawTicker);
  if (!(INTRADAY_INTERVALS as readonly string[]).includes(rawInterval)) throw new BadRequestError(`Interval must be one of ${INTRADAY_INTERVALS.join(", ")}.`);
  return loadChartIntraday(ticker, rawInterval as IntradayInterval, lastDailyClose(ticker));
}

export async function chartExtendedQuote(rawTicker: string): Promise<ExtendedQuote | null> {
  const ticker = cleanTicker(rawTicker);
  return loadExtendedQuote(ticker, lastDailyClose(ticker));
}
