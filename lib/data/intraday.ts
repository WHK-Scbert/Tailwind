// Five-minute bars for the Time Machine. The app stores daily candles only, so these are fetched
// on demand (Yahoo keeps about 60 days of 5-minute bars) and cached in memory for a few minutes.
// In fixture mode they are generated, deterministic and clearly sample data.
import YahooFinance from "yahoo-finance2";
import { SESSION_BARS, type Bar5 } from "../chart/timemachine";
import { dataMode } from "./composite";
import { ProviderError, RateLimitedError } from "./provider";

const TTL_MS = 5 * 60_000;
const TIMEOUT_MS = 20_000;
const cache = new Map<string, { at: number; bars: Bar5[] }>();

const nyParts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** New York session date and 5-minute slot of a bar's start time, or null outside 9:30 to 16:00. */
export function nySlot(d: Date): { date: string; slot: number } | null {
  const p = Object.fromEntries(nyParts.formatToParts(d).map((x) => [x.type, x.value]));
  const minutes = Number(p.hour) * 60 + Number(p.minute) - (9 * 60 + 30);
  if (minutes < 0 || minutes % 5 !== 0) return null;
  const slot = minutes / 5;
  if (slot >= SESSION_BARS) return null;
  return { date: `${p.year}-${p.month}-${p.day}`, slot };
}

function fixtureBars(ticker: string, lastClose: number): Bar5[] {
  let h = 2166136261;
  for (const ch of `${ticker}:5m`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  let a = h >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const days: string[] = [];
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  while (days.length < 42) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) days.unshift(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() - 1);
  }
  const out: Bar5[] = [];
  let price = lastClose * 0.95;
  for (const date of days) {
    for (let slot = 0; slot < SESSION_BARS; slot++) {
      // Busier at the open and the close, like a real session.
      const vol = 0.0016 * (1 + 1.6 * Math.exp(-slot / 6) + 0.8 * Math.exp(-(SESSION_BARS - 1 - slot) / 6));
      const open = price * (1 + (slot === 0 ? (r() - 0.5) * 0.01 : 0));
      const close = open * (1 + (r() - 0.5) * 2 * vol + 0.00002);
      const high = Math.max(open, close) * (1 + r() * vol * 0.6);
      const low = Math.min(open, close) * (1 - r() * vol * 0.6);
      out.push({ date, slot, open, high, low, close });
      price = close;
    }
  }
  return out;
}

/** About 60 days of regular-session 5-minute bars, oldest first. */
export async function loadIntradayBars(ticker: string, lastClose: number): Promise<{ bars: Bar5[]; source: string }> {
  if (dataMode() === "fixture") return { bars: fixtureBars(ticker, lastClose), source: "SAMPLE DATA: synthetic 5-minute bars, not real market data" };
  const hit = cache.get(ticker);
  if (hit && Date.now() - hit.at < TTL_MS) return { bars: hit.bars, source: "Yahoo Finance 5-minute bars" };
  const yf = new YahooFinance({ suppressNotices: ["yahooSurvey"] });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let res: { quotes?: { date?: Date | string | number; open?: number | null; high?: number | null; low?: number | null; close?: number | null }[] };
  try {
    res = (await Promise.race([
      yf.chart(ticker, { period1: new Date(Date.now() - 59 * 86400_000), interval: "5m" }, { validateResult: false }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${TIMEOUT_MS / 1000} s`)), TIMEOUT_MS);
      }),
    ])) as typeof res;
  } catch (e) {
    const msg = (e as Error)?.message ?? String(e);
    if (/429|too many requests|rate.?limit/i.test(msg)) throw new RateLimitedError("yahoo", new Date(Date.now() + 60_000));
    throw new ProviderError("yahoo", `5-minute bars for ${ticker} failed: ${msg.slice(0, 300)}`);
  } finally {
    clearTimeout(timer);
  }
  const now = Date.now();
  const bars: Bar5[] = [];
  for (const q of res.quotes ?? []) {
    if (q.date == null || q.open == null || q.high == null || q.low == null || q.close == null) continue;
    const start = new Date(q.date);
    // Never use a bar that has not closed yet.
    if (Number.isNaN(start.getTime()) || start.getTime() + 5 * 60_000 > now) continue;
    const at = nySlot(start);
    if (at) bars.push({ ...at, open: q.open, high: q.high, low: q.low, close: q.close });
  }
  cache.set(ticker, { at: Date.now(), bars });
  return { bars, source: "Yahoo Finance 5-minute bars (unofficial, can lag)" };
}
