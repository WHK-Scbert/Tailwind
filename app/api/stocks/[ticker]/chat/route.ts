// POST: ask Claude about one portfolio stock. Body: { messages: [{ role, content }], confirm? }.
// Setup, budget and input problems return a normal JSON error; otherwise the reply streams as
// NDJSON lines: {"t":"text","v":"…"}  {"t":"error","v":"…"}  {"t":"done"}
import { handleError, notFound, tickerParam } from "@/lib/api";
import { assertBudget } from "@/lib/ai/budget";
import { buildChatSnapshot, streamChatReply } from "@/lib/ai/chat";
import { getClient } from "@/lib/ai/client";
import { parseChatBody } from "@/lib/chatInput";
import { getLocale } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker, stock } = await tickerParam(params);
  if (!stock) return notFound(ticker);
  try {
    const { messages, confirm } = parseChatBody(await req.json().catch(() => null));
    const client = getClient(); // throws AiNotConfiguredError when no key is set
    await assertBudget(confirm);
    const snapshot = await buildChatSnapshot(stock.ticker);
    if (snapshot === null) return notFound(ticker);
    return streamChatReply({ client, snapshot, messages, signal: req.signal, locale: await getLocale() });
  } catch (e) {
    return handleError(e);
  }
}
