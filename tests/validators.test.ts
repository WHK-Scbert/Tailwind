import { describe, expect, it } from "vitest";
import { checkBrief, webSourceId } from "../lib/ai/jobs/marketBrief";
import { checkCard } from "../lib/ai/jobs/stockCard";
import { estimateCostUsd } from "../lib/ai/models";
import { TokenBucket } from "../lib/data/rateLimiter";
import type { MarketBrief, StockCardScore } from "../lib/ai/schemas";

const factors = ["General market", "Rates & Fed", "Tech"];
const ids = new Set(["fh-1", "fh-2"]);
const ctx = { webSources: [] as { url: string; title: string }[] };

function brief(over: Partial<MarketBrief> = {}): MarketBrief {
  return {
    summary: "Stocks rose.",
    drivers: [{ headline: "Fed holds", explanation: "Rates steady.", affected_factors: ["Rates & Fed"], source_ids: ["fh-1"] }],
    factors: [
      { name: "General market", score: 0, rationale: "Flat.", driver_indexes: [], confidence: "medium" },
      { name: "Rates & Fed", score: 1, rationale: "Steady rates.", driver_indexes: [0], confidence: "medium" },
      { name: "Tech", score: 0, rationale: "No news.", driver_indexes: [], confidence: "low" },
    ],
    ...over,
  };
}

describe("checkBrief", () => {
  it("accepts a brief whose scores link to cited drivers", () => {
    expect(checkBrief(brief(), factors, ids, ctx)).toEqual([]);
  });
  it("rejects a source id that was not in the input", () => {
    const b = brief();
    b.drivers[0].source_ids = ["fh-999"];
    expect(checkBrief(b, factors, ids, ctx).join(" ")).toMatch(/fh-999/);
  });
  it("accepts a web source the search tool returned", () => {
    const b = brief();
    b.drivers[0].source_ids = ["https://example.com/a"];
    expect(checkBrief(b, factors, ids, { webSources: [{ url: "https://example.com/a", title: "A" }] })).toEqual([]);
    expect(webSourceId("https://example.com/a")).toMatch(/^ws-[0-9a-f]{16}$/);
  });
  it("rejects a non-zero score with no driver, and a missing factor", () => {
    const b = brief();
    b.factors[1].driver_indexes = [];
    b.factors.pop();
    const errs = checkBrief(b, factors, ids, ctx).join(" ");
    expect(errs).toMatch(/non-zero score/);
    expect(errs).toMatch(/"Tech" is missing/);
  });
  it("rejects unknown factor names and out-of-range driver indexes", () => {
    const b = brief();
    b.factors[0].name = "Crypto";
    b.factors[1].driver_indexes = [3];
    const errs = checkBrief(b, factors, ids, ctx).join(" ");
    expect(errs).toMatch(/unknown factor "Crypto"/);
    expect(errs).toMatch(/out of range/);
  });
});

describe("checkCard", () => {
  const card = (over: Partial<StockCardScore> = {}): StockCardScore => ({
    news_score: 1,
    earnings_score: 0,
    one_line_reason: "Upbeat product news",
    news_items: [{ id: "fh-1", sentiment: "positive", why_it_matters: "New product." }],
    earnings_summary: "",
    ...over,
  });
  it("accepts a news score backed by a rated item", () => {
    expect(checkCard(card(), ids)).toEqual([]);
  });
  it("requires news_score 0 when there is no news", () => {
    expect(checkCard(card({ news_items: [] }), new Set()).join(" ")).toMatch(/must be 0/);
  });
  it("rejects a news score backed only by neutral items or unknown ids", () => {
    expect(checkCard(card({ news_items: [{ id: "fh-1", sentiment: "neutral", why_it_matters: "x" }] }), ids)).not.toEqual([]);
    expect(checkCard(card({ news_items: [{ id: "zz", sentiment: "positive", why_it_matters: "x" }] }), ids).join(" ")).toMatch(/zz/);
  });
});

describe("estimateCostUsd", () => {
  it("prices Sonnet input and output per million tokens", () => {
    expect(estimateCostUsd("claude-sonnet-5-5", { inputTokens: 1_000_000, outputTokens: 100_000, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBeCloseTo(3.0, 6);
  });
  it("applies cache write, cache read, batch discount and web search", () => {
    const u = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 1_000_000, cacheWriteTokens: 1_000_000, webSearches: 3 };
    // 1M cache read at 0.10 + 1M cache write at 2.00*1.25 = 2.60, halved for batch, plus 3 searches.
    expect(estimateCostUsd("claude-sonnet-5-5", u, true)).toBeCloseTo(1.3 + 0.03, 6);
  });
  it("uses Haiku's higher rate above 100k input tokens", () => {
    const small = estimateCostUsd("claude-haiku-5-5", { inputTokens: 100_000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 });
    const big = estimateCostUsd("claude-haiku-5-5", { inputTokens: 200_000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 });
    expect(small).toBeCloseTo(0.01, 6);
    expect(big).toBeCloseTo(0.1, 6);
  });
  it("returns 0 for an unknown model", () => {
    expect(estimateCostUsd("nope", { inputTokens: 5, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBe(0);
  });
});

describe("TokenBucket", () => {
  it("allows a burst up to capacity, then refills over time", () => {
    let t = 0;
    const b = new TokenBucket(2, 1, () => t);
    expect(b.tryTake()).toBe(true);
    expect(b.tryTake()).toBe(true);
    expect(b.tryTake()).toBe(false);
    expect(b.waitTime()).toBe(1000);
    t = 1000;
    expect(b.tryTake()).toBe(true);
  });
});
