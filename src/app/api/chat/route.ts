import { z } from "zod";
import { streamReply } from "@/lib/claude";
import { errorResponse } from "@/lib/http";
import { getSnapshot, normalizeSymbol } from "@/lib/market";

export const maxDuration = 300;

const Body = z.object({
  symbol: z.string().min(1).max(20),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(20_000) }))
    .min(1)
    .max(60),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || parsed.data.messages.at(-1)?.role !== "user") {
    return Response.json({ error: "Expected { symbol, messages } ending with a user message." }, { status: 400 });
  }
  try {
    const snapshot = await getSnapshot(normalizeSymbol(parsed.data.symbol));
    return streamReply({
      snapshot,
      effort: "medium",
      messages: parsed.data.messages,
      signal: req.signal,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
