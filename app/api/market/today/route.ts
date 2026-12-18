import { NextResponse } from "next/server";
import { latestBrief } from "@/lib/queries";
import { handleError } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ brief: await latestBrief() });
  } catch (e) {
    return handleError(e);
  }
}
