// What the chart workspace tells the server when the user asks for an AI analysis: the timeframe,
// the studies on the chart and the user's own drawings. Pure (no server imports), validated with Zod
// on the server. The numbers themselves are always recomputed on the server from stored candles.
import { z } from "zod";
import { STUDY_KINDS } from "./studies";
import { DRAWING_TYPES, TIMEFRAMES } from "./types";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const chartContextSchema = z.object({
  timeframe: z.enum(TIMEFRAMES),
  studies: z
    .array(z.object({ kind: z.enum(STUDY_KINDS), params: z.record(z.string(), z.number().finite()) }))
    .max(24)
    .default([]),
  drawings: z
    .array(
      z.object({
        type: z.enum(DRAWING_TYPES),
        points: z.array(z.object({ date: day, price: z.number().finite() })).min(1).max(2),
        text: z.string().max(80).optional(),
        source: z.literal("ai").optional(),
      }),
    )
    .max(40)
    .default([]),
  /** Dates of the first and last bar on screen. */
  visible: z.object({ from: day, to: day }).nullish(),
});

export type ChartContext = z.infer<typeof chartContextSchema>;

/** A price level Claude suggests plotting. Parsed from the fenced `levels` block that ends an analysis. */
export const aiLevelSchema = z.object({
  price: z.number().finite().positive(),
  label: z.string().min(1).max(40),
  kind: z.enum(["support", "resistance", "target", "stop", "pivot"]),
});
export type AiLevel = z.infer<typeof aiLevelSchema>;

const LEVELS_BLOCK = /```levels\s*([\s\S]*?)```/;

/**
 * Split an analysis into the text to show and the levels to plot. While the reply is still
 * streaming the block may be half written; it is hidden from the text either way.
 */
export function splitLevels(markdown: string): { text: string; levels: AiLevel[] } {
  const m = LEVELS_BLOCK.exec(markdown);
  if (!m) {
    const open = markdown.indexOf("```levels");
    return { text: (open >= 0 ? markdown.slice(0, open) : markdown).trimEnd(), levels: [] };
  }
  const text = (markdown.slice(0, m.index) + markdown.slice(m.index + m[0].length)).trim();
  let levels: AiLevel[] = [];
  try {
    const parsed = z.array(z.unknown()).safeParse(JSON.parse(m[1]));
    if (parsed.success) levels = parsed.data.flatMap((x) => (aiLevelSchema.safeParse(x).success ? [aiLevelSchema.parse(x)] : [])).slice(0, 10);
  } catch {
    // Not valid JSON: show the analysis without levels.
  }
  return { text, levels };
}
