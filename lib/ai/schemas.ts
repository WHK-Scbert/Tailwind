// Zod schemas for every Claude job (spec 6.2). These are the source of truth:
// the JSON Schema sent to the API is generated from them, and every response
// is validated against them before it is stored.
import { z } from "zod";

const Score = z.number().int().min(-5).max(5);

/** Cut text to n characters, at a word break where possible, ending with an ellipsis. */
export function clip(s: string, n: number): string {
  const t = s.trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n - 1);
  const space = cut.lastIndexOf(" ");
  return (space > n * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.\-–—]+$/, "") + "…";
}

// The structured-output API cannot enforce lengths: the SDK passes them to Claude only as a
// hint in the schema description. So a slightly long answer is trimmed instead of rejected.
export const text = (n: number) => z.string().describe(`At most ${n} characters.`).overwrite((s) => clip(s, n));
export const list = <T extends z.ZodType>(item: T, n: number) =>
  z
    .array(item)
    .describe(`At most ${n} items.`)
    .overwrite((a) => a.slice(0, n));

export const MarketBrief = z.object({
  summary: text(600),
  drivers: z
    .array(
      z.object({
        headline: text(120),
        explanation: text(300),
        affected_factors: z.array(z.string()),
        source_ids: z.array(z.string()), // ids of input news items
      }),
    )
    .min(1)
    .describe("1 to 6 items.")
    .overwrite((a) => a.slice(0, 6)),
  factors: z.array(
    z.object({
      name: z.string(),
      score: Score,
      rationale: text(300),
      driver_indexes: z.array(z.number().int()),
      confidence: z.enum(["low", "medium", "high"]),
    }),
  ),
});
export type MarketBrief = z.infer<typeof MarketBrief>;

export const StockCardScore = z.object({
  news_score: Score,
  earnings_score: Score,
  one_line_reason: text(90),
  news_items: z.array(
    z.object({
      id: z.string(),
      sentiment: z.enum(["positive", "neutral", "negative"]),
      why_it_matters: text(140),
    }),
  ),
  // Added beyond the spec's schema: the Earnings tab's short summary of the latest report.
  earnings_summary: text(280),
});
export type StockCardScore = z.infer<typeof StockCardScore>;

export const DeepAnalysis = z.object({
  thesis_today: text(500),
  factor_links: z.array(
    z.object({
      factor: z.string(),
      effect: text(250),
    }),
  ),
  bull_points: list(text(200), 4),
  bear_points: list(text(200), 4),
  watch_next: list(text(160), 4),
});
export type DeepAnalysis = z.infer<typeof DeepAnalysis>;

export const ExposureProposal = z.object({
  exposures: z.array(
    z.object({
      factor: z.string(),
      weight: z.number().min(0).max(1),
      reason: text(140),
    }),
  ),
});
export type ExposureProposal = z.infer<typeof ExposureProposal>;
