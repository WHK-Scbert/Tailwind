import { describe, expect, it } from "vitest";
import { DEFAULT_STUDIES, fitStudies, makeStudy } from "../lib/chart/studies";
import { PLANS } from "../lib/plans";

describe("chart access by plan", () => {
  it("gives Free two indicators and no paid tools", () => {
    expect(PLANS.free.chartIndicators).toBe(2);
    expect(PLANS.free.chartTools).toBe(false);
    for (const id of ["plus", "pro", "owner"] as const) {
      expect(PLANS[id].chartTools).toBe(true);
      expect(PLANS[id].chartIndicators).toBeGreaterThan(20);
    }
  });

  it("keeps volume and the first indicators that fit", () => {
    const fitted = fitStudies(DEFAULT_STUDIES(), 2, false);
    expect(fitted.map((s) => s.kind)).toEqual(["volume", "sma", "sma"]);
  });

  it("drops custom indicators without the paid tools, and leaves a paid layout alone", () => {
    const all = DEFAULT_STUDIES();
    const withCustom = [makeStudy("custom", []), ...all];
    expect(fitStudies(withCustom, 2, false).some((s) => s.kind === "custom")).toBe(false);
    expect(fitStudies(withCustom, 100, true)).toHaveLength(withCustom.length);
  });
});
