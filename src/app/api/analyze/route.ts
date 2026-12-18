import { z } from "zod";
import { MODEL, REPORT_REQUEST, streamReply } from "@/lib/claude";
import { dbEnabled, saveReport } from "@/lib/db";
import { errorResponse } from "@/lib/http";
import { getSnapshot, normalizeSymbol } from "@/lib/market";

export const maxDuration = 300;

const Body = z.object({ symbol: z.string().min(1).max(20) });

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Expected { symbol }." }, { status: 400 });
  try {
    const symbol = normalizeSymbol(parsed.data.symbol);
    const snapshot = await getSnapshot(symbol);
    return streamReply({
      snapshot,
      effort: "high",
      messages: [{ role: "user", content: REPORT_REQUEST }],
      signal: req.signal,
      onComplete: dbEnabled()
        ? (content) => saveReport({ symbol, content, model: MODEL, source: snapshot.source })
        : undefined,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
