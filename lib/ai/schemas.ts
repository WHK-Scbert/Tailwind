// Zod schemas for every Claude job (spec 6.2). These are the source of truth:
// the JSON Schema sent to the API is generated from them, and every response
// is validated against them before it is stored.
import { z } from "zod";

const Score = z.number().int().min(-5).max(5);

export const MarketBrief = z.object({
  summary: z.string().max(600),
  drivers: z
    .array(
      z.object({
        headline: z.string().max(120),
        explanation: z.string().max(300),
        affected_factors: z.array(z.string()),
        source_ids: z.array(z.string()), // ids of input news items
      }),
    )
    .min(1)
    .max(6),
  factors: z.array(
    z.object({
      name: z.string(),
      score: Score,
      rationale: z.string().max(300),
      driver_indexes: z.array(z.number().int()),
      confidence: z.enum(["low", "medium", "high"]),
    }),
  ),
});
export type MarketBrief = z.infer<typeof MarketBrief>;

export const StockCardScore = z.object({
  news_score: Score,
  earnings_score: Score,
  one_line_reason: z.string().max(90),
  news_items: z.array(
    z.object({
      id: z.string(),
      sentiment: z.enum(["positive", "neutral", "negative"]),
      why_it_matters: z.string().max(140),
    }),
  ),
  // Added beyond the spec's schema: the Earnings tab's short summary of the latest report.
  earnings_summary: z.string().max(280),
});
export type StockCardScore = z.infer<typeof StockCardScore>;

export const DeepAnalysis = z.object({
  thesis_today: z.string().max(500),
  factor_links: z.array(
    z.object({
      factor: z.string(),
      effect: z.string().max(250),
    }),
  ),
  bull_points: z.array(z.string().max(200)).max(4),
  bear_points: z.array(z.string().max(200)).max(4),
  watch_next: z.array(z.string().max(160)).max(4),
});
export type DeepAnalysis = z.infer<typeof DeepAnalysis>;

export const ExposureProposal = z.object({
  exposures: z.array(
    z.object({
      factor: z.string(),
      weight: z.number().min(0).max(1),
      reason: z.string().max(140),
    }),
  ),
});
export type ExposureProposal = z.infer<typeof ExposureProposal>;
