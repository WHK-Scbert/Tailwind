// Twelve Data implementation: daily candles for charts and indicators.
// Docs: https://twelvedata.com/docs . Basic (free) plan as listed on twelvedata.com/pricing
// in Dec 2026: 8 API credits per minute, 800 per day.
import { z } from "zod";
import type { Candle } from "../types";
import { ProviderError, ymd, type MarketDataProvider } from "./provider";
import { fetchJsonWithBackoff, TokenBucket } from "./rateLimiter";

const BASE = "https://api.twelvedata.com";
const bucket = new TokenBucket(8, 7 / 60);

const TimeSeriesSchema = z.object({
  status: z.literal("ok"),
  values: z.array(
    z.object({
      datetime: z.string(),
      open: z.coerce.number(),
      high: z.coerce.number(),
      low: z.coerce.number(),
      close: z.coerce.number(),
      volume: z.coerce.number().optional().default(0),
    }),
  ),
});

const ErrorSchema = z.object({ status: z.literal("error"), code: z.number().optional(), message: z.string().optional() });

export class TwelveDataProvider implements Pick<MarketDataProvider, "getDailyCandles" | "name"> {
  readonly name = "twelvedata";
  constructor(private apiKey: string) {}

  async getDailyCandles(ticker: string, from: Date, to: Date): Promise<Candle[]> {
    const qs = new URLSearchParams({
      symbol: ticker,
      interval: "1day",
      start_date: ymd(from),
      end_date: ymd(to),
      outputsize: "5000",
      order: "ASC",
      apikey: this.apiKey,
    });
    const body = await fetchJsonWithBackoff(`${BASE}/time_series?${qs}`, {
      provider: this.name,
      bucket,
      isRateLimitBody: (b) => ErrorSchema.safeParse(b).success && (b as { code?: number }).code === 429,
    });
    const err = ErrorSchema.safeParse(body);
    if (err.success) throw new ProviderError(this.name, err.data.message ?? "error", err.data.code);
    const parsed = TimeSeriesSchema.safeParse(body);
    if (!parsed.success) throw new ProviderError(this.name, `unexpected time_series response: ${parsed.error.message.slice(0, 300)}`);
    return parsed.data.values
      .map((v) => ({ date: v.datetime.slice(0, 10), open: v.open, high: v.high, low: v.low, close: v.close, volume: v.volume }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
}
