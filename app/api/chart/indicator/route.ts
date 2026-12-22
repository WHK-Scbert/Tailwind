// POST { language, text, previous?, error?, confirm? } -> { draft, costUsd }
// Claude writes a custom chart indicator from plain words, Python or R.
import { NextResponse } from "next/server";
import { BadRequestError, handleError, readJson } from "@/lib/api";
import { assertBudget } from "@/lib/ai/budget";
import { requireChartTools } from "@/lib/auth/users";
import { INDICATOR_LANGUAGES, INDICATOR_LIMITS, IndicatorDraft, type IndicatorLanguage } from "@/lib/chart/customIndicator";
import { writeIndicator } from "@/lib/chart/indicatorWriter";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    await requireChartTools("Making your own indicator");
    const body = await readJson<{ language: string; text: string; previous: unknown; error: string; confirm: boolean }>(req);
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text) throw new BadRequestError("Describe the indicator, or paste its code, first.");
    if (text.length > INDICATOR_LIMITS.text) throw new BadRequestError(`Keep it under ${INDICATOR_LIMITS.text} characters.`);
    const language = INDICATOR_LANGUAGES.includes(body.language as IndicatorLanguage) ? (body.language as IndicatorLanguage) : "plain";
    let previous: IndicatorDraft | null = null;
    if (body.previous) {
      const p = IndicatorDraft.safeParse(body.previous);
      if (!p.success) throw new BadRequestError("The current indicator is not in the expected format.");
      previous = { ...p.data, code: p.data.code.slice(0, INDICATOR_LIMITS.code) };
    }
    await assertBudget(body.confirm === true);
    return NextResponse.json(await writeIndicator({ language, text, previous, error: typeof body.error === "string" && body.error ? body.error : null }));
  } catch (e) {
    return handleError(e);
  }
}
