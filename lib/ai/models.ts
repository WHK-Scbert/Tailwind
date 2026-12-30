// Model ids, per-job settings and prices, all in one place (spec 6.1).
// Checked against Anthropic's model list on 18 Dec 2026. Re-check
// https://platform.claude.com/docs/en/about-claude/pricing before relying on the cost figures.
import type Anthropic from "@anthropic-ai/sdk";

export type JobName = "market_brief" | "stock_card" | "deep_analysis" | "exposures" | "strategy" | "indicator" | "earnings_call" | "portfolio_review" | "screener";

export const MODELS = {
  opus: "claude-opus-5-5",
  sonnet: "claude-sonnet-5-5",
  haiku: "claude-haiku-5-5",
} as const;

export interface JobConfig {
  model: string;
  maxTokens: number;
  effort: "low" | "medium" | "high";
  /**
   * Thinking is switched off for these short structured jobs so that max_tokens is spent on the answer.
   * - Claude Sonnet 5.5 rejects {type:"disabled"}; {type:"between_tools"} is its documented "off" setting
   *   (accepted at effort high or below).
   * - Claude Haiku 5.5 accepts {type:"disabled"} at effort high or below.
   * If you switch a job to adaptive thinking, raise its maxTokens, since thinking counts against it.
   */
  thinking: Anthropic.ThinkingConfigParam;
}

export const JOBS: Record<JobName, JobConfig> = {
  market_brief: { model: MODELS.sonnet, maxTokens: 6000, effort: "medium", thinking: { type: "between_tools" } },
  stock_card: { model: MODELS.haiku, maxTokens: 3000, effort: "low", thinking: { type: "disabled" } },
  deep_analysis: { model: MODELS.sonnet, maxTokens: 4000, effort: "medium", thinking: { type: "between_tools" } },
  exposures: { model: MODELS.haiku, maxTokens: 1500, effort: "low", thinking: { type: "disabled" } },
  // Backtest strategies: turning loose trading rules into an exact formula, and spotting what the
  // user left out, benefits from thinking. Opus 5.5 cannot switch thinking off anyway.
  // Reads the latest earnings report and call coverage through web search, then summarises it.
  earnings_call: { model: MODELS.sonnet, maxTokens: 6000, effort: "medium", thinking: { type: "between_tools" } },
  portfolio_review: { model: MODELS.sonnet, maxTokens: 3500, effort: "medium", thinking: { type: "between_tools" } },
  strategy: { model: MODELS.opus, maxTokens: 16000, effort: "medium", thinking: { type: "adaptive" } },
  // Custom chart indicators: writing correct code from a description, Python or R.
  indicator: { model: MODELS.opus, maxTokens: 16000, effort: "medium", thinking: { type: "adaptive" } },
  // Stock screener: a plain-words description turned into filters. Short and well bounded.
  screener: { model: MODELS.sonnet, maxTokens: 3000, effort: "low", thinking: { type: "between_tools" } },
};

/** USD per million tokens. Cache writes (5-minute TTL) cost 1.25x input. Batch API is 50% off. */
export interface Price {
  input: number;
  output: number;
  cacheRead: number;
  /** Haiku 5.5 charges more above 100k input tokens per request. */
  longContext?: { threshold: number; input: number; output: number; cacheRead: number };
}

export const PRICES: Record<string, Price> = {
  "claude-opus-5-5": { input: 4.0, output: 20.0, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2.0, output: 10.0, cacheRead: 0.1 },
  "claude-haiku-5-5": {
    input: 0.1,
    output: 0.5,
    cacheRead: 0.01,
    longContext: { threshold: 100_000, input: 0.5, output: 2.5, cacheRead: 0.05 },
  },
};

export const CACHE_WRITE_MULTIPLIER = 1.25;
export const BATCH_DISCOUNT = 0.5;

export interface UsageNumbers {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  webSearches?: number;
}

/** Web search is billed per search on top of tokens ($10 per 1,000 searches at the time of writing). */
export const WEB_SEARCH_PER_SEARCH_USD = 0.01;

export function estimateCostUsd(model: string, u: UsageNumbers, batch = false): number {
  const p = PRICES[model];
  if (!p) return 0;
  const totalIn = u.inputTokens + u.cacheReadTokens + u.cacheWriteTokens;
  const tier = p.longContext && totalIn > p.longContext.threshold ? p.longContext : p;
  const cost =
    (u.inputTokens * tier.input +
      u.cacheWriteTokens * tier.input * CACHE_WRITE_MULTIPLIER +
      u.cacheReadTokens * tier.cacheRead +
      u.outputTokens * tier.output) /
    1_000_000;
  return (batch ? cost * BATCH_DISCOUNT : cost) + (u.webSearches ?? 0) * WEB_SEARCH_PER_SEARCH_USD;
}

/** Bump when a prompt changes so input hashes change and stored results are recomputed. */
export const PROMPT_VERSION = "v4";
