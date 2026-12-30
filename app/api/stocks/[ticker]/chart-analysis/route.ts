// POST: "Analyze with AI" for the chart. Body: { messages: [{ role, content }], context, confirm? }
// where context describes the chart on screen (timeframe, studies, drawings). The technical
// snapshot is computed here from stored candles. Setup, budget and input problems return a normal
// JSON error; otherwise the reply streams as NDJSON like the stock chat:
// {"t":"text","v":"…"}  {"t":"error","v":"…"}  {"t":"done"}
import { BadRequestError, handleError, notFound, tickerParam } from "@/lib/api";
import { assertBudget } from "@/lib/ai/budget";
import { requireChartTools } from "@/lib/auth/users";
import { buildChartSnapshot, CHART_ANALYSIS_JOB, CHART_INSTRUCTIONS } from "@/lib/ai/chartAnalysis";
import { streamChatReply } from "@/lib/ai/chat";
import { getLocale } from "@/lib/i18n/server";
import { getClient } from "@/lib/ai/client";
import { chartContextSchema } from "@/lib/chart/context";
import { parseChatBody } from "@/lib/chatInput";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker, stock } = await tickerParam(params);
  if (!stock) return notFound(ticker);
  try {
    await requireChartTools("AI chart analysis");
    const body = await req.json().catch(() => null);
    const { messages, confirm } = parseChatBody(body);
    const ctx = chartContextSchema.safeParse((body as { context?: unknown } | null)?.context);
    if (!ctx.success) throw new BadRequestError(`Invalid chart context: ${ctx.error.issues[0]?.path.join(".")} ${ctx.error.issues[0]?.message}`);
    const client = getClient(); // throws AiNotConfiguredError when no key is set
    await assertBudget(confirm);
    const snapshot = await buildChartSnapshot(stock.ticker, ctx.data);
    if (snapshot === null) throw new BadRequestError(`${ticker} has no price history stored yet, so there is no chart to analyze.`);
    return streamChatReply({ client, snapshot, messages, signal: req.signal, instructions: CHART_INSTRUCTIONS, job: CHART_ANALYSIS_JOB, dataTag: "chart_data", locale: await getLocale() });
  } catch (e) {
    return handleError(e);
  }
}
