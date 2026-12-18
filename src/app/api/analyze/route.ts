import { z } from "zod";
import { REPORT_REQUEST, streamReply } from "@/lib/claude";
import { errorResponse } from "@/lib/http";
import { getSnapshot, normalizeSymbol } from "@/lib/market";

export const maxDuration = 300;

const Body = z.object({ symbol: z.string().min(1).max(20) });

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Expected { symbol }." }, { status: 400 });
  try {
    const snapshot = await getSnapshot(normalizeSymbol(parsed.data.symbol));
    return streamReply({
      snapshot,
      effort: "high",
      messages: [{ role: "user", content: REPORT_REQUEST }],
      signal: req.signal,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
