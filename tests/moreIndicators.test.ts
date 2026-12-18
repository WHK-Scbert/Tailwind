import { describe, expect, it } from "vitest";
import { ichimoku, parabolicSar, rollingVwap, stochastic, supertrend, tsi, waveTrend } from "@/lib/chart/moreIndicators";
import { computeStudy, makeStudy, STUDY_KINDS } from "@/lib/chart/studies";

const bar = (close: number, i: number) => ({ date: `2026-01-${String(i + 1).padStart(2, "0")}`, open: close, high: close + 1, low: close - 1, close, volume: 100 });
const rising = Array.from({ length: 120 }, (_, i) => bar(100 + i, i));
const falling = Array.from({ length: 120 }, (_, i) => bar(300 - i, i));

describe("added chart indicators", () => {
  it("supertrend sits under a rising market and over a falling one", () => {
    const up = supertrend(rising, 10, 3);
    const down = supertrend(falling, 10, 3);
    expect(up.up.at(-1)).toBe(true);
    expect(up.line.at(-1)!).toBeLessThan(rising.at(-1)!.low);
    expect(down.up.at(-1)).toBe(false);
    expect(down.line.at(-1)!).toBeGreaterThan(falling.at(-1)!.high);
  });

  it("parabolic SAR trails under a rising market and flips when it falls", () => {
    const up = parabolicSar(rising);
    expect(up.up.at(-1)).toBe(true);
    expect(up.sar.at(-1)!).toBeLessThan(rising.at(-1)!.low);
    const turn = [...rising, ...Array.from({ length: 30 }, (_, i) => bar(219 - i * 4, i))];
    expect(parabolicSar(turn).up.at(-1)).toBe(false);
  });

  it("stochastic reads high in a rising market and low in a falling one", () => {
    expect(stochastic(rising).k.at(-1)!).toBeGreaterThan(80);
    expect(stochastic(falling).k.at(-1)!).toBeLessThan(20);
    expect(stochastic(rising).k[14]).toBeNull();
  });

  it("rolling VWAP equals the typical price when every bar is the same", () => {
    const flat = Array.from({ length: 30 }, (_, i) => bar(50, i));
    expect(rollingVwap(flat, 20).at(-1)).toBeCloseTo(50);
    expect(rollingVwap(flat, 20)[18]).toBeNull();
  });

  it("rolling VWAP weights busy bars more", () => {
    const bars = [{ ...bar(10, 0), volume: 100 }, { ...bar(20, 1), volume: 300 }];
    expect(rollingVwap(bars, 2)[1]).toBeCloseTo(17.5);
  });

  it("ichimoku lines are midpoints, with spans moved forward and the lagging line moved back", () => {
    const r = ichimoku(rising, 9, 26, 52, 26);
    const i = 119;
    expect(r.tenkan[i]).toBeCloseTo((rising[i].high + rising[i - 8].low) / 2);
    expect(r.spanA[i]).toBeCloseTo((r.tenkan[i - 26]! + r.kijun[i - 26]!) / 2);
    expect(r.chikou[0]).toBe(rising[26].close);
    expect(r.chikou[i]).toBeNull();
  });

  it("TSI and WaveTrend are positive in a rising market, negative in a falling one", () => {
    expect(tsi(rising.map((b) => b.close)).tsi.at(-1)!).toBeGreaterThan(50);
    expect(tsi(falling.map((b) => b.close)).tsi.at(-1)!).toBeLessThan(-50);
    expect(waveTrend(rising).wt1.at(-1)!).toBeGreaterThan(0);
    expect(waveTrend(falling).wt1.at(-1)!).toBeLessThan(0);
  });

  it("every study kind computes without error and aligns with the candles", () => {
    for (const kind of STUDY_KINDS) {
      const out = computeStudy(makeStudy(kind, []), rising);
      for (const plot of out.plots) expect(plot.values.length).toBe(rising.length);
    }
  });
});
