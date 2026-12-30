// POST: Time Machine for a trade plan drawn on the chart. Body: { plan, explain?, confirm? }.
// Fetches about 60 days of 5-minute bars, replays the rest of the session (lib/chart/timemachine.ts)
// and answers:
//   explain false: the result as JSON.
//   explain true:  NDJSON. {"t":"result","v":{…}} first, then Claude's write-up like the stock chat:
//                  {"t":"text","v":"…"}  {"t":"error","v":"…"}  {"t":"done"}
import { z } from "zod";
import { BadRequestError, handleError, notFound, tickerParam } from "@/lib/api";
import { assertBudget } from "@/lib/ai/budget";
import { requireChartTools } from "@/lib/auth/users";
import { TIME_MACHINE_INSTRUCTIONS, TIME_MACHINE_JOB } from "@/lib/ai/chartAnalysis";
import { streamChatReply } from "@/lib/ai/chat";
import { getLocale } from "@/lib/i18n/server";
import { getClient } from "@/lib/ai/client";
import { chartContextSchema } from "@/lib/chart/context";
import { summarizeChart } from "@/lib/chart/summary";
import { runTimeMachine, summaryText, TimeMachineError } from "@/lib/chart/timemachine";
import { loadCandles } from "@/lib/data/cache";
import { loadIntradayBars } from "@/lib/data/intraday";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const time = z.string().regex(/^\d{1,2}:\d{2}$/);
const bodySchema = z.object({
  plan: z.object({
    entry: z.number().finite().positive(),
    stop: z.number().finite().positive(),
    target: z.number().finite().positive(),
    entryTime: time,
    until: time,
    replays: z.number().int().min(100).max(50_000).optional(),
    seed: z.number().int().min(0).max(2 ** 31).optional(),
  }),
  explain: z.boolean().default(false),
  confirm: z.boolean().default(false),
});

export async function POST(req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker, stock } = await tickerParam(params);
  if (!stock) return notFound(ticker);
  try {
    await requireChartTools("The Time Machine");
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new BadRequestError(`Invalid plan: ${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}`);
    const { plan, explain, confirm } = parsed.data;
    // Check Claude setup and budget before the slow part, so those errors come back at once.
    const client = explain ? getClient() : null;
    if (explain) await assertBudget(confirm);

    const daily = (await loadCandles(stock.id)).map((c) => ({ date: c.date, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume }));
    const lastClose = daily[daily.length - 1]?.close ?? plan.entry;
    const { bars, source } = await loadIntradayBars(stock.ticker, lastClose);
    let result;
    try {
      result = runTimeMachine(bars, plan);
    } catch (e) {
      if (e instanceof TimeMachineError) throw new BadRequestError(e.message);
      throw e;
    }
    const payload = { ...result, dataSource: source };
    if (!explain || !client) return Response.json(payload);

    const ctx = summarizeChart(daily, chartContextSchema.parse({ timeframe: "D" }));
    const snapshot = JSON.stringify(
      {
        dataSource: source,
        stock: { ticker: stock.ticker, name: stock.name },
        printedSummary: summaryText(result, stock.ticker),
        result: { ...result, fan: undefined, samplePaths: undefined, histogram: undefined },
        dailyContext: ctx
          ? { lastBar: ctx.lastBar, atr: ctx.volatility.atr, trend: ctx.marketStructure.trend, unbrokenSwingHigh: ctx.marketStructure.unbrokenSwingHigh, unbrokenSwingLow: ctx.marketStructure.unbrokenSwingLow, movingAverages: ctx.movingAverages, swingSupportResistance: ctx.swingSupportResistance }
          : null,
      },
      null,
      1,
    );
    return streamChatReply({
      client,
      snapshot,
      messages: [{ role: "user", content: "Run the time machine on this plan and report the result." }],
      signal: req.signal,
      instructions: TIME_MACHINE_INSTRUCTIONS,
      job: TIME_MACHINE_JOB,
      dataTag: "time_machine",
      prelude: [{ t: "result", v: payload }],
      locale: await getLocale(),
    });
  } catch (e) {
    return handleError(e);
  }
}
