import { describe, expect, it } from "vitest";
import { chartContextSchema, splitLevels } from "../lib/chart/context";
import { marketStructure } from "../lib/chart/structure";
import { computeStudy, makeStudy, sanitizeStudy } from "../lib/chart/studies";
import { summarizeChart } from "../lib/chart/summary";
import { aggregateCandles, heikinAshi, indexOfDate } from "../lib/chart/timeframe";
import { fibPrice, type Candle } from "../lib/chart/types";
import { volumeProfile } from "../lib/chart/volumeProfile";
import { atr, stdDev } from "../lib/indicators";

/** Daily bars from a list of closes: open = previous close, high/low one point beyond the body. Weekdays only. */
function bars(closes: number[], start = "2026-01-05", volume = 1000): Candle[] {
  const out: Candle[] = [];
  const d = new Date(`${start}T00:00:00Z`);
  closes.forEach((close, i) => {
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
    const open = i === 0 ? close : closes[i - 1];
    out.push({ date: d.toISOString().slice(0, 10), open, high: Math.max(open, close) + 1, low: Math.min(open, close) - 1, close, volume });
    d.setUTCDate(d.getUTCDate() + 1);
  });
  return out;
}

describe("indicators added for the chart", () => {
  it("stdDev is the population standard deviation of the window", () => {
    const s = stdDev([2, 4, 4, 4, 5, 5, 7, 9], 8);
    expect(s.slice(0, 7).every((v) => v === null)).toBe(true);
    expect(s[7]).toBeCloseTo(2, 10);
  });

  it("atr equals the bar range when every bar has the same range and no gaps", () => {
    const c = bars(new Array(30).fill(100));
    const a = atr(c, 14);
    expect(a[13]).toBeNull();
    expect(a[29]).toBeCloseTo(2, 10);
  });
});

describe("timeframes", () => {
  it("builds weekly bars that keep open, high, low, close and total volume", () => {
    const daily = bars([10, 11, 12, 13, 14, 20, 19, 18, 17, 16]); // two full weeks from Monday 5 Jan 2026
    const weekly = aggregateCandles(daily, "W");
    expect(weekly).toHaveLength(2);
    expect(weekly[0]).toMatchObject({ date: "2026-01-05", open: 10, close: 14, high: 15, low: 9, volume: 5000 });
    expect(weekly[1]).toMatchObject({ date: "2026-01-12", open: 14, close: 16, high: 21, volume: 5000 });
  });

  it("builds monthly bars and leaves daily untouched", () => {
    const daily = bars(Array.from({ length: 45 }, (_, i) => 100 + i));
    expect(aggregateCandles(daily, "D")).toBe(daily);
    const monthly = aggregateCandles(daily, "M");
    expect(monthly.map((m) => m.date.slice(0, 7))).toEqual(["2026-01", "2026-02", "2026-03"]);
    expect(monthly.reduce((s, m) => s + m.volume, 0)).toBe(45000);
  });

  it("indexOfDate finds the last bar on or before a date", () => {
    const daily = bars([1, 2, 3, 4, 5]);
    expect(indexOfDate(daily, "2026-01-07")).toBe(2);
    expect(indexOfDate(daily, "2026-01-10")).toBe(4); // a Saturday maps to Friday
    expect(indexOfDate(daily, "2020-01-01")).toBe(0);
  });

  it("heikin ashi closes are the average of the bar", () => {
    const daily = bars([10, 12]);
    const ha = heikinAshi(daily);
    expect(ha[1].close).toBeCloseTo((daily[1].open + daily[1].high + daily[1].low + daily[1].close) / 4);
    expect(ha[1].open).toBeCloseTo((ha[0].open + ha[0].close) / 2);
  });
});

describe("market structure", () => {
  // Up-leg to 20, pullback to 14, break above 20 (bullish BOS), then a fall through the 14 low (bearish CHoCH).
  const path = [10, 12, 14, 16, 18, 20, 18, 16, 14, 16, 18, 20, 22, 24, 26, 24, 22, 20, 18, 16, 14, 12, 10, 8];
  const ms = marketStructure(bars(path), 2);

  it("finds the swing highs and lows", () => {
    expect(ms.swings.filter((s) => s.kind === "high").map((s) => s.price)).toEqual([21, 27]);
    expect(ms.swings.filter((s) => s.kind === "low").map((s) => s.price)).toEqual([13]);
    expect(ms.swings.find((s) => s.price === 27)?.label).toBe("HH");
  });

  it("marks a break with the trend as BOS and a break against it as CHoCH", () => {
    expect(ms.events.map((e) => `${e.direction} ${e.type} ${e.level}`)).toEqual(["bullish BOS 21", "bearish CHoCH 13"]);
    expect(ms.trend).toBe("bearish");
  });

  it("only breaks a level on a close beyond it, after the swing is confirmed", () => {
    for (const e of ms.events) {
      expect(e.breakIndex).toBeGreaterThanOrEqual(e.swingIndex + 2);
      const close = path[e.breakIndex];
      if (e.direction === "bullish") expect(close).toBeGreaterThan(e.level);
      else expect(close).toBeLessThan(e.level);
    }
  });

  it("returns nothing for too little data", () => {
    const empty = marketStructure(bars([1, 2, 3]), 5);
    expect(empty.swings).toEqual([]);
    expect(empty.events).toEqual([]);
    expect(empty.trend).toBeNull();
  });
});

describe("volume profile", () => {
  it("conserves volume and puts the point of control where most volume traded", () => {
    const c: Candle[] = [
      { date: "2026-01-05", open: 10, high: 12, low: 10, close: 12, volume: 100 },
      { date: "2026-01-06", open: 18, high: 20, low: 18, close: 19, volume: 900 },
      { date: "2026-01-07", open: 19, high: 20, low: 18, close: 18, volume: 900 },
    ];
    const vp = volumeProfile(c, 10)!;
    expect(vp.total).toBeCloseTo(1900, 6);
    expect(vp.bins.reduce((s, b) => s + b.volume, 0)).toBeCloseTo(1900, 6);
    expect(vp.poc).toBeGreaterThan(18);
    expect(vp.valueAreaLow).toBeGreaterThanOrEqual(18 - 1e-9);
    expect(vp.valueAreaHigh).toBeCloseTo(20, 6);
  });

  it("handles a flat range and empty input", () => {
    expect(volumeProfile([], 10)).toBeNull();
    const vp = volumeProfile([{ date: "2026-01-05", open: 5, high: 5, low: 5, close: 5, volume: 50 }], 4)!;
    expect(vp.total).toBeCloseTo(50, 6);
  });
});

describe("studies", () => {
  it("clamps settings to their allowed range", () => {
    const s = sanitizeStudy({ ...makeStudy("rsi", []), params: { length: 99999 } });
    expect(s.params.length).toBe(500);
    expect(sanitizeStudy({ ...makeStudy("bb", []), params: { length: Number.NaN, mult: 2.345 } }).params).toEqual({ length: 20, mult: 2.35 });
  });

  it("computes one aligned series per plot", () => {
    const c = bars(Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 4) * 5));
    for (const kind of ["sma", "ema", "bb", "volume", "rsi", "macd", "stddev", "atr"] as const) {
      const out = computeStudy(makeStudy(kind, []), c);
      expect(out.plots.length).toBeGreaterThan(0);
      for (const p of out.plots) expect(p.values).toHaveLength(60);
    }
    expect(computeStudy(makeStudy("structure", []), c).plots).toEqual([]);
  });
});

describe("AI chart context", () => {
  it("fib level 0 sits on the second anchor and 1 on the first", () => {
    expect(fibPrice(100, 200, 0)).toBe(200);
    expect(fibPrice(100, 200, 1)).toBe(100);
    expect(fibPrice(100, 200, 0.5)).toBe(150);
  });

  it("splits the levels block from the analysis and validates it", () => {
    const md = 'Bias: neutral.\n\n```levels\n[{"price": 101.5, "label": "Swing low", "kind": "support"}, {"price": -3, "label": "bad", "kind": "support"}, {"price": 9, "label": "x", "kind": "nonsense"}]\n```';
    const { text, levels } = splitLevels(md);
    expect(text).toBe("Bias: neutral.");
    expect(levels).toEqual([{ price: 101.5, label: "Swing low", kind: "support" }]);
  });

  it("hides a half-streamed levels block and tolerates broken JSON", () => {
    expect(splitLevels('Text\n\n```levels\n[{"price": 1').text).toBe("Text");
    expect(splitLevels("Text\n\n```levels\nnot json\n```")).toEqual({ text: "Text", levels: [] });
    expect(splitLevels("No block")).toEqual({ text: "No block", levels: [] });
  });

  it("rejects malformed context", () => {
    expect(chartContextSchema.safeParse({ timeframe: "H", studies: [], drawings: [] }).success).toBe(false);
    expect(chartContextSchema.safeParse({ timeframe: "D", drawings: [{ type: "hline", points: [{ date: "yesterday", price: 1 }] }] }).success).toBe(false);
    expect(chartContextSchema.parse({ timeframe: "W" })).toMatchObject({ studies: [], drawings: [] });
  });

  it("summarises the chart, including the user's drawings", () => {
    const c = bars(Array.from({ length: 300 }, (_, i) => 100 + i * 0.1 + Math.sin(i / 6) * 4));
    const ctx = chartContextSchema.parse({
      timeframe: "D",
      studies: [{ kind: "ema", params: { length: 9 } }, { kind: "rsi", params: { length: 7 } }],
      drawings: [
        { type: "hline", points: [{ date: c[299].date, price: 150 }], text: "My resistance" },
        { type: "fib", points: [{ date: c[200].date, price: 100 }, { date: c[250].date, price: 200 }] },
        { type: "extended", points: [{ date: c[100].date, price: 100 }, { date: c[200].date, price: 110 }] },
      ],
    });
    const s = summarizeChart(c, ctx)!;
    expect(s.lastBar.date).toBe(c[299].date);
    expect(s.recentBars.rows).toHaveLength(120);
    expect(s.rsi.length).toBe(7);
    expect(s.movingAverages.map((m) => m.name)).toEqual(["SMA 20", "SMA 50", "SMA 200", "EMA 9", "EMA 21"]);
    expect(s.userDrawings[0]).toMatchObject({ tool: "hline", price: 150, label: "My resistance" });
    expect((s.userDrawings[1] as { levels: { level: number; price: number }[] }).levels.find((l) => l.level === 0.5)?.price).toBe(150);
    expect(s.userDrawings[2]).toMatchObject({ slopePerBar: 0.1, priceAtLastBar: 119.9 });
    expect(JSON.stringify(s)).not.toContain("NaN");
    expect(summarizeChart([], ctx)).toBeNull();
  });
});
