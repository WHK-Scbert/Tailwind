import { NextResponse } from "next/server";
import { usageSummary } from "@/lib/ai/budget";
import { handleError } from "@/lib/api";
import { requireOwner } from "@/lib/auth/users";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireOwner();
    return NextResponse.json(await usageSummary());
  } catch (e) {
    return handleError(e);
  }
}
