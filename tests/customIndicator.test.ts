import { describe, expect, it } from "vitest";
import { codeProblems, draftProblems, RUNTIME_SOURCE, type IndicatorDraft } from "@/lib/chart/customIndicator";
import { sma } from "@/lib/indicators";
import { anchorFromPos, anchorPos } from "@/lib/chart/timeframe";
import { DRAWING_TYPES, POINTS_NEEDED, TOOLS } from "@/lib/chart/types";

const candles = Array.from({ length: 60 }, (_, i) => {
  const close = 100 + Math.sin(i / 4) * 8 + i * 0.3;
  return { date: `2026-01-${String(i + 1).padStart(2, "0")}`, open: close - 1, high: close + 2, low: close - 2, close, volume: 1000 + i * 10 };
});

// The runtime is plain JavaScript text (it is loaded into a Web Worker); these tests run it directly on trusted code.
const run = new Function(`${RUNTIME_SOURCE}; return runIndicator;`)() as (code: string, bars: typeof candles) => (number | null)[][];

describe("custom indicator runtime", () => {
  it("ta.sma matches the app's own moving average", () => {
    const [out] = run("return [ta.sma(ta.close, 10)];", candles);
    const want = sma(candles.map((c) => c.close), 10);
    expect(out).toHaveLength(candles.length);
    out.forEach((v, i) => (want[i] === null ? expect(v).toBeNull() : expect(v).toBeCloseTo(want[i]!, 9)));
  });

  it("runs a multi-plot indicator and pads every series to one value per bar", () => {
    const out = run("const m = ta.macd(ta.close, 12, 26, 9); return [m.macd, m.signal, m.hist];", candles);
    expect(out).toHaveLength(3);
    for (const s of out) expect(s).toHaveLength(candles.length);
    const last = candles.length - 1;
    expect(out[2][last]).toBeCloseTo(out[0][last]! - out[1][last]!, 9);
    expect(out[0][0]).toBeNull();
  });

  it("keeps RSI between 0 and 100 and turns bad numbers into gaps", () => {
    const [rsi, bad] = run("return [ta.rsi(ta.close, 14), ta.map(ta.close, (v, i) => (i % 2 ? NaN : v))];", candles);
    for (const v of rsi) if (v !== null) expect(v >= 0 && v <= 100).toBe(true);
    expect(bad[1]).toBeNull();
    expect(bad[2]).toBe(candles[2].close);
  });

  it("accepts a single series and rejects a result that is not a series", () => {
    expect(run("return ta.close;", candles)).toHaveLength(1);
    expect(() => run("return 5;", candles)).toThrow(/array of series/);
  });
});

describe("custom indicator checks", () => {
  const draft: IndicatorDraft = { name: "Z-score", summary: "", pane: "pane", plots: [{ name: "Z", color: "#8ea2ff", style: "line" }], guides: [0], code: "return [ta.close];", notes: [] };

  it("passes clean code and names what is not allowed", () => {
    expect(draftProblems(draft)).toEqual([]);
    expect(codeProblems("return [fetch('/x')];")[0]).toMatch(/fetch/);
    expect(codeProblems("const f = ta.close.constructor; return [f];")[0]).toMatch(/constructor/);
    expect(codeProblems("ta.close;")[0]).toMatch(/returns/);
  });

  it("rejects a bad colour and too many plots", () => {
    expect(draftProblems({ ...draft, plots: [{ name: "Z", color: "blue", style: "line" }] })[0]).toMatch(/hex/);
    expect(draftProblems({ ...draft, plots: Array.from({ length: 7 }, () => draft.plots[0]) })[0]).toMatch(/1 to 6/);
  });
});

describe("drawing anchors", () => {
  it("round-trips positions on, between and past the bars", () => {
    for (const pos of [0, 12, 59, 59.5, 80, 3.25]) expect(anchorPos(candles, anchorFromPos(candles, pos, 1))).toBeCloseTo(pos, 3);
    expect(anchorFromPos(candles, 80, 1)).toEqual({ date: candles[59].date, price: 1, shift: 21 });
    expect(anchorFromPos(candles, 12, 1)).toEqual({ date: candles[12].date, price: 1 });
  });

  it("lists every tool once with a point count", () => {
    expect(new Set(DRAWING_TYPES).size).toBe(TOOLS.length);
    expect(TOOLS.length).toBeGreaterThan(55);
    for (const t of TOOLS) expect(POINTS_NEEDED[t.type]).toBe(t.points);
  });
});
