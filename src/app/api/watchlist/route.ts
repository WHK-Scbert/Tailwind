import type { NextRequest } from "next/server";
import { z } from "zod";
import { addToWatchlist, dbEnabled, listWatchlist, removeFromWatchlist } from "@/lib/db";
import { normalizeSymbol } from "@/lib/market";

const Body = z.object({ symbols: z.array(z.string().min(1).max(20)).min(1).max(200) });

const failed = (err: unknown) => {
  console.error(err);
  return Response.json({ error: "The watchlist database request failed." }, { status: 502 });
};

/** `enabled: false` means no database is configured and the browser keeps the list itself. */
export async function GET() {
  if (!dbEnabled()) return Response.json({ enabled: false, symbols: [] });
  try {
    return Response.json({ enabled: true, symbols: await listWatchlist() });
  } catch (err) {
    return failed(err);
  }
}

/** Add `{ symbols: [...] }`. Returns the full list. */
export async function POST(req: Request) {
  if (!dbEnabled()) return Response.json({ error: "No database configured." }, { status: 503 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Expected { symbols: string[] }." }, { status: 400 });
  let symbols: string[];
  try {
    symbols = [...new Set(parsed.data.symbols.map(normalizeSymbol))];
  } catch {
    return Response.json({ error: "Invalid symbol." }, { status: 400 });
  }
  try {
    await addToWatchlist(symbols);
    return Response.json({ enabled: true, symbols: await listWatchlist() });
  } catch (err) {
    return failed(err);
  }
}

/** Remove `?symbol=AAPL`. Returns the full list. */
export async function DELETE(req: NextRequest) {
  if (!dbEnabled()) return Response.json({ error: "No database configured." }, { status: 503 });
  let symbol: string;
  try {
    symbol = normalizeSymbol(req.nextUrl.searchParams.get("symbol") ?? "");
  } catch {
    return Response.json({ error: "Invalid symbol." }, { status: 400 });
  }
  try {
    await removeFromWatchlist(symbol);
    return Response.json({ enabled: true, symbols: await listWatchlist() });
  } catch (err) {
    return failed(err);
  }
}
