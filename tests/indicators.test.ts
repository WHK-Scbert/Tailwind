import { describe, expect, it } from "vitest";
import { bollinger, ema, macd, rsi, sma } from "@/lib/indicators";

// Reference data: the worked 10-day EMA and 14-day RSI examples published in
// the StockCharts ChartSchool articles (values rounded to 2 dp there).
const EMA_CLOSES = [
  22.27, 22.19, 22.08, 22.17, 22.18, 22.13, 22.23, 22.43, 22.24, 22.29, 22.15, 22.39, 22.38, 22.61, 23.36, 24.05, 23.75,
  23.83, 23.95, 23.63, 23.82, 23.87, 23.65, 23.19, 23.1, 23.33, 22.68, 23.1, 22.4, 22.17,
];
const EMA_EXPECTED = [
  22.22, 22.21, 22.24, 22.27, 22.33, 22.52, 22.8, 22.97, 23.13, 23.28, 23.34, 23.43, 23.51, 23.54, 23.47, 23.4, 23.39, 23.26,
  23.23, 23.08, 22.92,
];

const RSI_CLOSES = [
  44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.1, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28, 46.0, 46.03, 46.41,
  46.22, 45.64, 46.21, 46.25, 45.71, 46.45, 45.78, 45.35, 44.03,
];
const RSI_EXPECTED = [70.46, 66.25, 66.48, 69.35, 66.29, 57.92, 62.88, 63.21, 56.01, 62.34, 54.67, 50.39, 40.02];

describe("sma", () => {
  it("averages a sliding window", () => {
    expect(sma([1, 2, 3, 4, 5, 6], 3)).toEqual([null, null, 2, 3, 4, 5]);
  });
  it("returns all nulls when there is not enough data", () => {
    expect(sma([1, 2], 3)).toEqual([null, null]);
  });
});

describe("ema", () => {
  it("matches the published 10-day EMA example", () => {
    const out = ema(EMA_CLOSES, 10);
    expect(out.slice(0, 9).every((v) => v === null)).toBe(true);
    const got = out.slice(9) as number[];
    expect(got).toHaveLength(EMA_EXPECTED.length);
    got.forEach((v, i) => expect(v).toBeCloseTo(EMA_EXPECTED[i], 1)); // published values are rounded per step
    got.forEach((v, i) => expect(Math.abs(v - EMA_EXPECTED[i])).toBeLessThanOrEqual(0.011));
  });
  it("of a constant series is the constant", () => {
    expect(ema(new Array(30).fill(7), 12).slice(11).every((v) => v === 7)).toBe(true);
  });
});

describe("rsi (Wilder)", () => {
  it("matches the published 14-day RSI example", () => {
    const out = rsi(RSI_CLOSES, 14);
    expect(out.slice(0, 14).every((v) => v === null)).toBe(true);
    const got = out.slice(14) as number[];
    got.forEach((v, i) => expect(Math.abs(v - RSI_EXPECTED[i])).toBeLessThanOrEqual(0.01));
  });
  it("is 100 for a series that only rises and 0 for one that only falls", () => {
    const up = Array.from({ length: 30 }, (_, i) => 10 + i);
    const down = Array.from({ length: 30 }, (_, i) => 50 - i);
    expect(rsi(up)[29]).toBe(100);
    expect(rsi(down)[29]).toBe(0);
  });
  it("stays near 50 for equal alternating gains and losses", () => {
    const alt = Array.from({ length: 40 }, (_, i) => (i % 2 === 0 ? 10 : 11));
    const v = rsi(alt)[39] as number;
    expect(v).toBeGreaterThan(45);
    expect(v).toBeLessThan(55);
  });
});

describe("macd", () => {
  it("is exactly 7 on a straight line (EMA lag (n-1)/2: 12.5 - 5.5)", () => {
    const line = Array.from({ length: 80 }, (_, i) => 100 + i);
    const m = macd(line);
    expect(m.macd[24]).toBeNull();
    expect(m.macd[25]).toBeCloseTo(7, 10);
    expect(m.macd[79]).toBeCloseTo(7, 10);
    expect(m.signal[33]).toBeCloseTo(7, 10); // first signal value: 26 + 9 - 2
    expect(m.signal[32]).toBeNull();
    expect(m.histogram[79]).toBeCloseTo(0, 10);
  });
  it("is zero on a flat series", () => {
    const m = macd(new Array(60).fill(50));
    expect(m.macd[59]).toBe(0);
    expect(m.signal[59]).toBe(0);
  });
});

describe("bollinger", () => {
  it("collapses to the mean on a constant series", () => {
    const b = bollinger(new Array(25).fill(10));
    expect(b.upper[24]).toBe(10);
    expect(b.lower[24]).toBe(10);
  });
  it("uses population standard deviation", () => {
    // window [1..20]: mean 10.5, population sd = sqrt((20^2-1)/12) = 5.766
    const b = bollinger(Array.from({ length: 20 }, (_, i) => i + 1), 20, 2);
    expect(b.middle[19]).toBeCloseTo(10.5, 10);
    expect(b.upper[19]).toBeCloseTo(10.5 + 2 * Math.sqrt(399 / 12), 10);
  });
});
