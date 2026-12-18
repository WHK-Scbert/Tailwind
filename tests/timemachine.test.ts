import { describe, expect, it } from "vitest";
import { fullSessions, parseTime, runTimeMachine, SESSION_BARS, seeded, slotToTime, summaryText, TimeMachineError, verdictLines, type Bar5 } from "../lib/chart/timemachine";
import { nySlot } from "../lib/data/intraday";

/** `days` full sessions of 5-minute bars from a seeded random walk. */
function sessions(days: number, vol = 0.002, seed = 7): Bar5[] {
  const r = seeded(seed);
  const out: Bar5[] = [];
  let price = 100;
  for (let d = 0; d < days; d++) {
    const date = `2026-0${1 + Math.floor(d / 28)}-${String((d % 28) + 1).padStart(2, "0")}`;
    for (let slot = 0; slot < SESSION_BARS; slot++) {
      const open = price;
      const close = open * (1 + (r() - 0.5) * 2 * vol);
      out.push({ date, slot, open, close, high: Math.max(open, close) * (1 + r() * vol), low: Math.min(open, close) * (1 - r() * vol) });
      price = close;
    }
  }
  return out;
}

const plan = { entry: 100, stop: 99, target: 101, entryTime: "10:15", until: "16:00" };

describe("time machine", () => {
  const bars = sessions(30);

  it("keeps only complete sessions", () => {
    const partial = bars.filter((b) => !(b.date === bars[0].date && b.slot === 40));
    expect(fullSessions(partial)).toHaveLength(29);
    expect(fullSessions(bars)[0]).toHaveLength(SESSION_BARS);
  });

  it("converts times and slots", () => {
    expect(parseTime("10:15")).toBe(615);
    expect(parseTime("25:00")).toBeNull();
    expect(slotToTime(0)).toBe("9:30");
    expect(slotToTime(78)).toBe("16:00");
    // 14:15 UTC on 19 Oct 2026 is 10:15 in New York (EDT), slot 9.
    expect(nySlot(new Date("2026-10-19T14:15:00Z"))).toEqual({ date: "2026-10-19", slot: 9 });
    expect(nySlot(new Date("2026-10-19T20:00:00Z"))).toBeNull();
  });

  it("is repeatable with the same seed and the odds add up", () => {
    const a = runTimeMachine(bars, { ...plan, replays: 2000 });
    const b = runTimeMachine(bars, { ...plan, replays: 2000 });
    expect(a.odds).toEqual(b.odds);
    expect(a.odds.targetFirst + a.odds.stopFirst + a.odds.neither).toBeCloseTo(100, 6);
    expect(a.odds.green).toBeGreaterThanOrEqual(a.odds.targetFirst);
    expect(a.bars).toBe(69); // 10:15 to 16:00
    expect(a.fan).toHaveLength(69);
    expect(a.fan[68].time).toBe("16:00");
    expect(a.histogram.reduce((s, h) => s + h.count, 0)).toBe(2000);
    expect(a.history.target + a.history.stop + a.history.neither).toBe(30);
    expect(a.priceAtUntil.p5).toBeLessThanOrEqual(a.priceAtUntil.median);
    expect(a.priceAtUntil.median).toBeLessThanOrEqual(a.priceAtUntil.p95);
    const c = runTimeMachine(bars, { ...plan, replays: 2000, seed: 20 });
    expect(c.odds).not.toEqual(a.odds);
  });

  it("a symmetric 1R bracket on a driftless walk is close to a coin flip", () => {
    const r = runTimeMachine(sessions(40, 0.002, 3), { ...plan, stop: 99.5, target: 100.5 });
    expect(Math.abs(r.odds.targetFirst - r.odds.stopFirst)).toBeLessThan(6);
    expect(r.verdict[0]).toMatch(/^Close to a coin flip/);
  });

  it("a far target and a near stop lean toward the stop", () => {
    const r = runTimeMachine(bars, { ...plan, stop: 99.8, target: 103 });
    expect(r.odds.stopFirst).toBeGreaterThan(r.odds.targetFirst);
    expect(r.targetR).toBeCloseTo(15, 6);
  });

  it("handles shorts", () => {
    const r = runTimeMachine(bars, { ...plan, stop: 101, target: 99, replays: 1000 });
    expect(r.side).toBe("short");
    expect(r.odds.targetFirst + r.odds.stopFirst + r.odds.neither).toBeCloseTo(100, 6);
  });

  it("refuses plans that make no sense or too little data", () => {
    expect(() => runTimeMachine(bars, { ...plan, stop: 101 })).toThrow(TimeMachineError);
    expect(() => runTimeMachine(bars, { ...plan, entryTime: "10:17" })).toThrow(/5-minute grid/);
    expect(() => runTimeMachine(bars, { ...plan, entryTime: "9:30" })).toThrow(/9:35/);
    expect(() => runTimeMachine(bars, { ...plan, until: "10:00" })).toThrow(/after the entry/);
    expect(() => runTimeMachine(sessions(10), plan)).toThrow(/at least 20/);
  });

  it("verdict weighs the target's R", () => {
    // 2R plan: 24.1 % target, 50.5 % stop. Needs 33 % of the replays that hit a side; got 32 %.
    expect(verdictLines({ targetFirst: 24.1, stopFirst: 50.5, neither: 25.4, green: 30 }, 2, -0.1, "16:00")[0]).toBe("Close to break-even: target first 24.1 % vs stop first 50.5 %.");
    expect(verdictLines({ targetFirst: 29.4, stopFirst: 25.5, neither: 45.1, green: 51.7 }, 1, 0.034, "16:00")).toEqual([
      "Close to a coin flip: target first 29.4 % vs stop first 25.5 %.",
      "45.1 % of the replays hit neither by 16:00; the price at 16:00 decides those.",
    ]);
    expect(verdictLines({ targetFirst: 60, stopFirst: 30, neither: 10, green: 62 }, 1, 0.3, "16:00")[0]).toMatch(/^Strongly toward the target/);
    expect(verdictLines({ targetFirst: 40, stopFirst: 50, neither: 10, green: 45 }, 1, 0.02, "16:00")).toContain("Average R is +0.020, against that lean, because of the replays that hit neither.");
  });

  it("prints a summary with the seed and the verdict", () => {
    const r = runTimeMachine(bars, { ...plan, replays: 500 });
    const t = summaryText(r, "TEST");
    expect(t).toContain("seed 19");
    expect(t).toContain(r.verdict[0]);
  });
});
