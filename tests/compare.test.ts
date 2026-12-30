import { describe, expect, it } from "vitest";
import { validTicker } from "../lib/asset";
import { correlation, MAX_COMPARE, parseTickers, perfStats, rangeStart, rebase, type ClosePoint } from "../lib/compare/math";
import { bestIndex, METRIC_GROUPS } from "../lib/compare/metrics";
import { fixtureFundamentals, fixturePeers } from "../lib/data/fixture";

describe("compare math", () => {
  it("rebases every series to percent change from the first shared date in range", () => {
    const a: ClosePoint[] = [["2026-01-02", 100], ["2026-01-05", 110], ["2026-01-06", 120], ["2026-01-07", 90]];
    const b: ClosePoint[] = [["2026-01-05", 50], ["2026-01-07", 60]];
    const r = rebase([a, b], "2026-01-01");
    // Only dates both series traded on count, starting where both have a price.
    expect(r.dates).toEqual(["2026-01-05", "2026-01-07"]);
    expect(r.values[0][0]).toBe(0);
    expect(r.values[0][1]).toBeCloseTo((90 / 110 - 1) * 100, 10);
    expect(r.values[1][1]).toBeCloseTo(20, 10);
  });

  it("respects the start of the range", () => {
    const a: ClosePoint[] = [["2025-06-01", 10], ["2026-01-05", 20], ["2026-02-05", 30]];
    expect(rebase([a], "2026-01-01").dates).toEqual(["2026-01-05", "2026-02-05"]);
  });

  it("works out range starts", () => {
    expect(rangeStart("YTD", "2026-12-29")).toBe("2026-01-01");
    expect(rangeStart("1Y", "2026-12-29")).toBe("2025-12-29");
    expect(rangeStart("3M", "2026-12-29")).toBe("2026-09-29");
  });

  it("computes change, worst drop and correlation", () => {
    const [s0, s1] = perfStats([
      [0, 10, -12, 5],
      [0, 20, -24, 10],
    ]);
    expect(s0.change).toBeCloseTo(5, 10);
    expect(s0.maxDrawdown).toBeCloseTo((0.88 / 1.1 - 1) * 100, 10);
    expect(s0.correlation).toBeNull();
    expect(s1.correlation).toBeGreaterThan(0.95);
    expect(s0.volatility).toBeGreaterThan(0);
  });

  it("correlation is -1 for mirrored moves", () => {
    expect(correlation([0.01, -0.02, 0.03, -0.01], [-0.01, 0.02, -0.03, 0.01])).toBeCloseTo(-1, 10);
  });

  it("parses tickers: upper case, unique, valid, capped", () => {
    expect(parseTickers(" aapl, msft,AAPL  btc-usd, bad!!", validTicker)).toEqual(["AAPL", "MSFT", "BTC-USD"]);
    expect(parseTickers("A,B,C,D,E,F,G,H", validTicker)).toHaveLength(MAX_COMPARE);
    expect(parseTickers(null, validTicker)).toEqual([]);
  });
});

describe("peer table", () => {
  it("picks the best value by direction and skips ineligible ones", () => {
    expect(bestIndex([20, 15, null, 30], "low")).toBe(1);
    expect(bestIndex([20, -5, 30], "low", (n) => n > 0)).toBe(0);
    expect(bestIndex([0.1, 0.3, 0.2], "high")).toBe(1);
    expect(bestIndex([5, 6], null)).toBe(-1);
    // One value is nothing to compare against.
    expect(bestIndex([5, null], "high")).toBe(-1);
  });

  it("every metric reads and formats sample fundamentals", () => {
    const f = fixtureFundamentals("AAPL");
    expect(f.name).toContain("Apple");
    for (const g of METRIC_GROUPS) {
      for (const m of g.rows) {
        const v = m.get(f);
        if (v !== null) expect(typeof m.fmt(v, f)).toBe("string");
      }
    }
  });

  it("sample peers stay within the asset class, same sector first", () => {
    const p = fixturePeers("AAPL");
    expect(p[0]).toBe("MSFT");
    expect(p).not.toContain("AAPL");
    expect(p.some((t) => t.endsWith("-USD"))).toBe(false);
    expect(fixturePeers("BTC-USD").every((t) => t.endsWith("-USD"))).toBe(true);
  });
});
