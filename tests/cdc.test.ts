import { describe, expect, it } from "vitest";
import { cdcActionZone } from "@/lib/chart/cdc";
import { computeStudy, makeStudy } from "@/lib/chart/studies";
import type { Candle } from "@/lib/chart/types";

const bars = (closes: number[]): Candle[] => closes.map((c, i) => ({ date: `2026-01-${String(i + 1).padStart(2, "0")}`, open: c, high: c, low: c, close: c, volume: 1 }) as Candle);

describe("CDC Action Zone", () => {
  it("is green in a steady rise and red in a steady fall", () => {
    const up = cdcActionZone(bars(Array.from({ length: 30 }, (_, i) => 100 + i)), 3, 6);
    expect(up.zone.at(-1)).toBe("green");
    const down = cdcActionZone(bars(Array.from({ length: 30 }, (_, i) => 100 - i)), 3, 6);
    expect(down.zone.at(-1)).toBe("red");
  });

  it("has no zone before the slow EMA has enough bars", () => {
    const r = cdcActionZone(bars(Array.from({ length: 10 }, (_, i) => 100 + i)), 3, 6);
    expect(r.zone.slice(0, 5).every((z) => z === null)).toBe(true);
  });

  it("marks one sell when an uptrend turns down, and one buy when it turns up again", () => {
    const path = [...Array.from({ length: 15 }, (_, i) => 100 + i), ...Array.from({ length: 15 }, (_, i) => 114 - 2 * i), ...Array.from({ length: 20 }, (_, i) => 86 + 2 * i)];
    const r = cdcActionZone(bars(path), 3, 6);
    const sides = r.signals.map((s) => s.side);
    expect(sides).toEqual(["buy", "sell", "buy"]);
    for (const s of r.signals) expect(r.zone[s.index]).toBe(s.side === "buy" ? "green" : "red");
  });

  it("is a no-plot-pane overlay that colours bars and adds markers", () => {
    const study = makeStudy("cdc", []);
    expect(study.params).toEqual({ fast: 12, slow: 26, smooth: 1 });
    const out = computeStudy(study, bars(Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 5) * 10)));
    expect(out.plots.map((p) => p.key)).toEqual(["fast", "slow"]);
    expect(out.barColors).toHaveLength(60);
    expect(out.markers?.length).toBeGreaterThan(0);
  });
});
