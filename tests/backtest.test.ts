import { describe, expect, it } from "vitest";
import { runBacktest } from "@/lib/backtest/engine";
import { checkStrategy, ruleText, Strategy, type Operand, type Rule } from "@/lib/backtest/formula";
import { checkTranslation } from "@/lib/backtest/translate";
import type { Candle } from "@/lib/chart/types";

const day = (i: number) => new Date(Date.UTC(2024, 0, 1) + i * 86400_000).toISOString().slice(0, 10);
const bars = (closes: number[]): Candle[] => closes.map((c, i) => ({ date: day(i), open: c, high: c * 1.01, low: c * 0.99, close: c, volume: 1000 }));
const op = (source: Operand["source"], extra: Partial<Operand> = {}): Operand => ({ source, length: null, length2: null, length3: null, mult: null, value: null, offset: null, pct: null, ...extra });
const rule = (r: Partial<Rule> & Pick<Rule, "type">): Rule => ({ left: null, op: null, right: null, bars: null, zones: null, ...r });
const strat = (over: Partial<Strategy> = {}): Strategy => ({
  name: "Test",
  summary: "",
  direction: "long",
  entry: { match: "all", rules: [rule({ type: "compare", left: op("close"), op: ">", right: op("number", { value: 105 }) })] },
  exit: { match: "all", rules: [rule({ type: "compare", left: op("close"), op: "<", right: op("number", { value: 100 }) })] },
  stop_loss_pct: null,
  take_profit_pct: null,
  trailing_stop_pct: null,
  max_bars_held: null,
  assumptions: [],
  unsupported: [],
  ...over,
});
const opts = { from: day(0), to: day(999), bankroll: 10_000, positionPct: 100, feePct: 0 };

describe("strategy formula", () => {
  it("accepts a complete strategy and describes it in words", () => {
    const s = strat({ entry: { match: "all", rules: [rule({ type: "crosses_above", left: op("ema", { length: 20 }), right: op("sma", { length: 50 }) })] } });
    expect(checkStrategy(s)).toEqual([]);
    expect(ruleText(s.entry.rules[0])).toBe("EMA(20) crosses above SMA(50)");
    expect(Strategy.safeParse(s).success).toBe(true);
  });
  it("rejects a strategy with no way out, a compare without op, and a number without value", () => {
    const errs = checkStrategy(
      strat({
        entry: { match: "all", rules: [rule({ type: "compare", left: op("close"), right: op("number") })] },
        exit: { match: "all", rules: [] },
      }),
    ).join(" ");
    expect(errs).toMatch(/no way out/);
    expect(errs).toMatch(/needs op/);
    expect(errs).toMatch(/needs a value/);
  });
  it("requires questions or a formula from Claude, and a formula when a draft was asked for", () => {
    expect(checkTranslation({ status: "needs_answers", questions: [], strategy: null }, false)).not.toEqual([]);
    expect(checkTranslation({ status: "needs_answers", questions: [{ question: "q", why: "w", options: ["a", "b"] }], strategy: null }, false)).toEqual([]);
    expect(checkTranslation({ status: "needs_answers", questions: [{ question: "q", why: "w", options: [] }], strategy: null }, true)).not.toEqual([]);
    expect(checkTranslation({ status: "ready", questions: [], strategy: strat() }, true)).toEqual([]);
  });
});

describe("backtest engine", () => {
  it("enters at the next open after the signal and exits at the next open after the exit signal", () => {
    // Signal on bar 2 (close 106 > 105): fill at bar 3 open (110). Exit signal on bar 5 (99 < 100): fill at bar 6 open (98).
    const r = runBacktest(bars([100, 104, 106, 110, 112, 99, 98, 97]), strat(), opts);
    expect(r.trades).toHaveLength(1);
    const t = r.trades[0];
    expect(t.entryDate).toBe(day(3));
    expect(t.entryPrice).toBe(110);
    expect(t.exitDate).toBe(day(6));
    expect(t.exitPrice).toBe(98);
    expect(t.reason).toBe("rule");
    expect(r.endEquity).toBeCloseTo(10_000 * (98 / 110), 6);
  });
  it("hits the stop inside a bar at the stop price", () => {
    const c = bars([100, 106, 110, 110, 110]);
    c[3] = { ...c[3], low: 95 };
    const r = runBacktest(c, strat({ exit: { match: "all", rules: [] }, stop_loss_pct: 5 }), opts);
    expect(r.trades[0].reason).toBe("stop");
    expect(r.trades[0].exitPrice).toBeCloseTo(104.5, 6);
  });
  it("charges fees on both sides and closes an open trade at the end", () => {
    const r = runBacktest(bars([100, 106, 110, 120]), strat({ exit: { match: "all", rules: [] }, max_bars_held: 100 }), { ...opts, feePct: 1 });
    expect(r.openAtEnd).toBe(true);
    expect(r.trades[0].reason).toBe("end");
    expect(r.feesPaid).toBeGreaterThan(0);
    expect(r.endEquity).toBeLessThan(10_000 * (120 / 110));
  });
  it("makes money on a short in a falling market", () => {
    const s = strat({
      direction: "short",
      entry: { match: "all", rules: [rule({ type: "compare", left: op("close"), op: "<", right: op("number", { value: 95 }) })] },
      exit: { match: "all", rules: [] },
      take_profit_pct: 10,
    });
    const r = runBacktest(bars([100, 96, 94, 90, 85, 80, 75]), s, opts);
    expect(r.trades[0].reason).toBe("target");
    expect(r.trades[0].pnl).toBeGreaterThan(0);
    expect(r.endEquity).toBeGreaterThan(10_000);
  });
  it("uses earlier bars only to warm up indicators, and compares with buy and hold", () => {
    const closes = Array.from({ length: 300 }, (_, i) => 100 + i);
    const s = strat({ entry: { match: "all", rules: [rule({ type: "compare", left: op("close"), op: ">", right: op("sma", { length: 50 }) })] }, exit: { match: "all", rules: [] }, max_bars_held: 10 });
    const r = runBacktest(bars(closes), s, { ...opts, from: day(200) });
    expect(r.from).toBe(day(200));
    expect(r.trades[0].entryDate).toBe(day(201));
    expect(r.buyHoldPct).toBeCloseTo((399 / 300 - 1) * 100, 6);
  });
});

describe("percent shift on an operand", () => {
  it("reads as text and is checked", () => {
    const rule: Rule = { type: "compare", left: op("volume"), op: ">", right: op("volume_sma", { length: 20, pct: 10 }), bars: null, zones: null };
    expect(ruleText(rule)).toBe("the volume > average volume(20) +10%");
    expect(ruleText({ ...rule, right: op("sma", { length: 50, pct: -3 }) })).toContain("SMA(50) -3%");
  });

  it("still reads strategies saved before the field existed", async () => {
    const { parseStrategy } = await import("@/lib/backtest/formula");
    const legacy = (source: string, extra = {}) => ({ source, length: null, length2: null, length3: null, mult: null, value: null, offset: null, ...extra });
    const saved = {
      name: "Old",
      summary: "",
      direction: "long",
      entry: { match: "all", rules: [{ type: "compare", left: legacy("close"), op: ">", right: legacy("sma", { length: 20 }), bars: null, zones: null }] },
      exit: { match: "any", rules: [] },
      stop_loss_pct: 5,
      take_profit_pct: null,
      trailing_stop_pct: null,
      max_bars_held: null,
      assumptions: [],
      unsupported: [],
    };
    const parsed = parseStrategy(saved);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.entry.rules[0].right?.pct).toBeNull();
  });
});
