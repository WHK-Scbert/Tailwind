import { NextResponse } from "next/server";
import { usageSummary } from "@/lib/ai/budget";
import { handleError } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await usageSummary());
  } catch (e) {
    return handleError(e);
  }
}
