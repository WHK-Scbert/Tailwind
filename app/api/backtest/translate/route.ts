// POST { description, answers?, previous?, draftNow?, confirm? }
//   -> { status: "needs_answers", questions } or { status: "ready", strategy }
import { NextResponse } from "next/server";
import { BadRequestError, handleError, readJson } from "@/lib/api";
import { assertBudget } from "@/lib/ai/budget";
import { requireChartTools } from "@/lib/auth/users";
import { parseStrategy } from "@/lib/backtest/formula";
import { LIMITS, translateStrategy, type TranslateInput } from "@/lib/backtest/translate";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    await requireChartTools("Backtesting");
    const body = await readJson<{ description: string; answers: unknown; previous: unknown; draftNow: boolean; confirm: boolean }>(req);
    const description = typeof body.description === "string" ? body.description.trim() : "";
    if (!description) throw new BadRequestError("Describe your rules first.");
    if (description.length > LIMITS.description) throw new BadRequestError(`Keep the description under ${LIMITS.description} characters.`);
    const answers = Array.isArray(body.answers)
      ? body.answers
          .slice(0, LIMITS.answers)
          .filter((a): a is { question: string; answer: string } => !!a && typeof a.question === "string" && typeof a.answer === "string" && a.answer.trim() !== "")
          .map((a) => ({ question: a.question.slice(0, 400), answer: a.answer.slice(0, LIMITS.answer) }))
      : [];
    let previous: TranslateInput["previous"] = null;
    if (body.previous) {
      const p = parseStrategy(body.previous);
      if (!p.success) throw new BadRequestError("The current formula is not in the expected format.");
      previous = p.data;
    }
    await assertBudget(body.confirm === true);
    return NextResponse.json(await translateStrategy({ description, answers, previous, draftNow: body.draftNow === true }));
  } catch (e) {
    return handleError(e);
  }
}
