import { NextResponse } from "next/server";
import { handleError, notFound } from "@/lib/api";
import { removeStock } from "@/lib/portfolio";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker } = await params;
  try {
    return (await removeStock(decodeURIComponent(ticker))) ? NextResponse.json({ ok: true }) : notFound(ticker.toUpperCase());
  } catch (e) {
    return handleError(e);
  }
}
