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
    const { stocks, userStocks } = await import("@/lib/db/schema");
    const { and, eq } = await import("drizzle-orm");
    const { uid } = await import("@/lib/auth/current");
    const { listStocks } = await import("@/lib/queries");
    const db = await getDb();
    const user = await uid();
    const mine = new Map((await listStocks()).map((s) => [s.ticker, s.id]));
    await db.transaction(async (tx) => {
      for (const [i, t] of order.slice(0, 500).entries()) {
        const id = mine.get(String(t).toUpperCase());
        if (!id) continue;
        if (user) await tx.update(userStocks).set({ sortOrder: i + 1 }).where(and(eq(userStocks.userId, user), eq(userStocks.stockId, id)));
        else await tx.update(stocks).set({ sortOrder: i + 1 }).where(eq(stocks.id, id));
      }
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
