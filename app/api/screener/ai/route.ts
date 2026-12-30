// POST { description, current?, confirm? } -> { screen, summary, assumptions, unsupported }
// Turns a description in plain words into screener filters. Counts as one AI request.
import { NextResponse } from "next/server";
import { BadRequestError, handleError, readJson } from "@/lib/api";
import { assertBudget } from "@/lib/ai/budget";
import { LIMITS, translateScreen } from "@/lib/screener/translate";
import { parseScreen } from "@/lib/screener/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const body = await readJson<{ description: string; current: unknown; confirm: boolean }>(req);
    const description = typeof body.description === "string" ? body.description.trim() : "";
    if (!description) throw new BadRequestError("Describe the stocks you want first.");
    if (description.length > LIMITS.description) throw new BadRequestError(`Keep the description under ${LIMITS.description} characters.`);
    const current = body.current ? parseScreen(body.current) : null;
    await assertBudget(body.confirm === true);
    return NextResponse.json(await translateScreen(description, current));
  } catch (e) {
    return handleError(e);
  }
}
