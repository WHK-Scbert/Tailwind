import { describe, expect, it } from "vitest";
import { barsInLastDays, extendedFromBars, fourHourBars, regularSession } from "../lib/chart/timeframe";
import { CHART_TIMEFRAMES, intervalFor, isIntraday, type Candle } from "../lib/chart/types";
import { localStamp, pickExtended, sessionOf, stampToIso, toChartCandles } from "../lib/data/intraday";

const US = { open: 570, close: 960 };
const bar = (date: string, close: number, session?: "pre" | "post"): Candle => ({ date, open: close, high: close + 1, low: close - 1, close, volume: 10, ...(session ? { session } : {}) });

describe("intraday timeframes", () => {
  it("lists intraday timeframes before daily ones and maps 4h onto 1h bars", () => {
    expect(CHART_TIMEFRAMES).toEqual(["1m", "5m", "15m", "30m", "1h", "4h", "D", "W", "M"]);
    expect(isIntraday("15m")).toBe(true);
    expect(isIntraday("D")).toBe(false);
    expect(intervalFor("4h")).toBe("1h");
    expect(intervalFor("5m")).toBe("5m");
  });

  it("tags pre-market, regular and after-hours bars by the exchange clock", () => {
    expect(sessionOf(4 * 60, US)).toBe("pre");
    expect(sessionOf(9 * 60 + 29, US)).toBe("pre");
    expect(sessionOf(9 * 60 + 30, US)).toBeUndefined();
    expect(sessionOf(15 * 60 + 59, US)).toBeUndefined();
    expect(sessionOf(16 * 60, US)).toBe("post");
    expect(sessionOf(3 * 60, null)).toBeUndefined();
  });

  it("stamps bars on the exchange clock and back", () => {
    const at = new Date("2026-12-29T14:30:00Z"); // 9:30 in New York
    expect(localStamp(at, -5 * 3600)).toBe("2026-12-29 09:30");
    expect(stampToIso("2026-12-29 09:30", -5 * 3600)).toBe(at.toISOString());
  });

  it("folds Yahoo's off-grid live bar into the bar it belongs to, but keeps a short bar where sessions meet", () => {
    const raw = [
      { date: new Date("2026-12-29T14:00:00Z"), open: 1, high: 2, low: 1, close: 2, volume: 5 }, // 9:00 pre-market hour
      { date: new Date("2026-12-29T14:30:00Z"), open: 2, high: 3, low: 2, close: 3, volume: 5 }, // 9:30 regular
      { date: new Date("2026-12-29T15:30:00Z"), open: 3, high: 4, low: 3, close: 4, volume: 5 }, // 10:30
      { date: new Date("2026-12-29T15:47:00Z"), open: 4, high: 6, low: 3, close: 5, volume: 7 }, // live point
    ];
    const c = toChartCandles(raw, 60, -5 * 3600, US);
    expect(c.map((x) => [x.date, x.session])).toEqual([
      ["2026-12-29 09:00", "pre"],
      ["2026-12-29 09:30", undefined],
      ["2026-12-29 10:30", undefined],
    ]);
    expect(c[2]).toMatchObject({ high: 6, low: 3, close: 5, volume: 12 });
  });

  it("builds 4-hour bars from the regular open and keeps sessions apart", () => {
    const hourly = [
      bar("2026-12-29 08:00", 1, "pre"),
      bar("2026-12-29 09:00", 2, "pre"),
      ...["09:30", "10:30", "11:30", "12:30", "13:30", "14:30", "15:30"].map((t, i) => bar(`2026-12-29 ${t}`, 10 + i)),
      bar("2026-12-29 16:00", 20, "post"),
      bar("2026-12-30 09:30", 30),
    ];
    const four = fourHourBars(hourly, 570);
    expect(four.map((b) => b.date)).toEqual(["2026-12-29 08:00", "2026-12-29 09:30", "2026-12-29 13:30", "2026-12-29 16:00", "2026-12-30 09:30"]);
    expect(four[1]).toMatchObject({ open: 10, close: 13, volume: 40 });
    expect(four[2]).toMatchObject({ open: 14, close: 16, volume: 30 });
  });

  it("drops extended-hours bars when asked and counts bars in the last trading days", () => {
    const bars = [bar("2026-12-28 09:30", 1), bar("2026-12-28 16:00", 2, "post"), bar("2026-12-29 08:00", 3, "pre"), bar("2026-12-29 09:30", 4), bar("2026-12-29 10:30", 5)];
    expect(regularSession(bars).map((b) => b.close)).toEqual([1, 4, 5]);
    expect(barsInLastDays(bars, 1)).toBe(3);
    expect(barsInLastDays(bars, 5)).toBe(5);
  });
});

describe("pre-market and after-hours price", () => {
  it("comes from the last extended bar, against the last regular close", () => {
    const bars = [bar("2026-12-29 15:55", 100), bar("2026-12-29 16:00", 101, "post"), bar("2026-12-29 19:55", 102, "post")];
    const q = extendedFromBars(bars, (s) => stampToIso(s, -5 * 3600));
    expect(q).toMatchObject({ session: "post", price: 102, change: 2 });
    expect(q?.changePct).toBeCloseTo(2, 10);
    expect(extendedFromBars(bars.slice(0, 1), (s) => s)).toBeNull();
  });

  it("picks the newer of Yahoo's pre- and post-market prices, and none in the regular session", () => {
    const base = { regularMarketPrice: 100, regularMarketTime: new Date("2026-12-29T21:00:00Z") };
    const post = { postMarketPrice: 101, postMarketChange: 1, postMarketChangePercent: 1, postMarketTime: new Date("2026-12-30T00:59:00Z") };
    const pre = { preMarketPrice: 99, preMarketChange: -1, preMarketChangePercent: -1, preMarketTime: new Date("2026-12-30T12:00:00Z") };
    expect(pickExtended({ ...base, ...post, marketState: "POST" })).toMatchObject({ session: "post", price: 101 });
    expect(pickExtended({ ...base, ...post, ...pre, marketState: "PRE" })).toMatchObject({ session: "pre", price: 99, changePct: -1 });
    expect(pickExtended({ ...base, ...post, marketState: "REGULAR" })).toBeNull();
    // A pre-market price older than the last regular trade is stale.
    expect(pickExtended({ ...base, preMarketPrice: 98, preMarketTime: new Date("2026-12-29T13:00:00Z"), marketState: "CLOSED" })).toBeNull();
  });
});
