import { describe, expect, it } from "vitest";
import { buildParams, validateAnswer } from "@/lib/ai/client";
import { clip, DeepAnalysis, MarketBrief } from "@/lib/ai/schemas";

describe("clip", () => {
  it("leaves short text alone", () => {
    expect(clip("  short  ", 20)).toBe("short");
  });
  it("cuts at a word break and stays within the limit", () => {
    const out = clip("The company raised guidance again, beating every estimate this quarter.", 40);
    expect(out.length).toBeLessThanOrEqual(40);
    expect(out.endsWith("…")).toBe(true);
    expect(out).toBe("The company raised guidance again…");
  });
});

describe("Claude output that runs long", () => {
  it("is trimmed, not rejected", () => {
    const long = "word ".repeat(100);
    const answer = {
      thesis_today: long,
      factor_links: [{ factor: "Rates", effect: long }],
      bull_points: [long, "b", "c", "d", "e"],
      bear_points: ["x"],
      watch_next: [long],
    };
    const r = validateAnswer(JSON.stringify(answer), DeepAnalysis);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.thesis_today.length).toBeLessThanOrEqual(500);
    expect(r.data.factor_links[0].effect.length).toBeLessThanOrEqual(250);
    expect(r.data.bull_points).toHaveLength(4);
    expect(r.data.bull_points[0].length).toBeLessThanOrEqual(200);
    expect(r.data.watch_next[0].length).toBeLessThanOrEqual(160);
  });

  it("keeps at most six brief drivers but still needs one", () => {
    const driver = { headline: "h", explanation: "e", affected_factors: [], source_ids: [] };
    const brief = (n: number) => JSON.stringify({ summary: "s", drivers: Array(n).fill(driver), factors: [] });
    const r = validateAnswer(brief(9), MarketBrief);
    expect(r.ok && r.data.drivers.length).toBe(6);
    expect(validateAnswer(brief(0), MarketBrief).ok).toBe(false);
  });

  it("sends the schema without the SDK parser, so the app's retry handles bad output", () => {
    const params = buildParams({ job: "deep_analysis", schema: DeepAnalysis, system: "s" } as never, []);
    const format = params.output_config?.format as unknown as Record<string, unknown>;
    expect(format.type).toBe("json_schema");
    expect("parse" in format).toBe(false);
    expect(JSON.stringify(format.schema)).toContain("At most 250 characters");
  });
});
