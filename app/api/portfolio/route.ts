import { NextResponse } from "next/server";
import { apiError, handleError, readJson } from "@/lib/api";
import { portfolio } from "@/lib/queries";
import { addStock } from "@/lib/portfolio";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET() {
  try {
    return NextResponse.json({ items: await portfolio() });
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(req: Request) {
  const body = await readJson<{ ticker: string; confirm: boolean }>(req);
  if (!body.ticker || typeof body.ticker !== "string") return apiError("bad_request", "Send { ticker }.", 400);
  try {
    const r = await addStock(body.ticker, { confirm: Boolean(body.confirm) });
    return NextResponse.json(r, { status: r.existed ? 200 : 201 });
  } catch (e) {
    return handleError(e);
  }
}

/** Manual sort order: { order: ["NVDA", "JPM", ...] } */
export async function PATCH(req: Request) {
  const body = await readJson<{ order: string[] }>(req);
  const order = body.order;
  if (!Array.isArray(order)) return apiError("bad_request", "Send { order: [tickers] }.", 400);
  try {
    const { getDb } = await import("@/lib/db");
    const { stocks } = await import("@/lib/db/schema");
    const { eq } = await import("drizzle-orm");
    const db = await getDb();
    await db.transaction(async (tx) => {
      for (const [i, t] of order.entries()) {
        await tx.update(stocks).set({ sortOrder: i + 1 }).where(eq(stocks.ticker, String(t).toUpperCase()));
      }
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
