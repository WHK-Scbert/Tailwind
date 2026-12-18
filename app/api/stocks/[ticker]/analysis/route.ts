// GET: latest stored analysis. POST: run deep analysis now, streamed as NDJSON lines:
//   {"type":"partial","data":{...}}  partial JSON parsed as it arrives
//   {"type":"done","analysis":{...}} the validated, stored result
//   {"type":"error","error":"...","kind":"..."}
import { NextResponse } from "next/server";
import { handleError, notFound, readJson, tickerParam } from "@/lib/api";
import { analysisView } from "@/lib/views";
import { runDeepAnalysis } from "@/lib/ai/jobs/deepAnalysis";
import { assertBudget } from "@/lib/ai/budget";
import { aiConfigured, AiNotConfiguredError } from "@/lib/ai/client";
import { partialParse } from "@anthropic-ai/sdk/_vendor/partial-json-parser/parser";

export const dynamic = "force-dynamic";
export const maxDuration = 180;

export async function GET(_req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker, stock } = await tickerParam(params);
  if (!stock) return notFound(ticker);
  try {
    return NextResponse.json({ analysis: await analysisView(stock.id) });
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker, stock } = await tickerParam(params);
  if (!stock) return notFound(ticker);
  const body = await readJson<{ confirm: boolean; force: boolean }>(req);
  // Fail fast with a normal JSON error before the stream starts.
  try {
    if (!aiConfigured()) throw new AiNotConfiguredError();
    await assertBudget(Boolean(body.confirm));
  } catch (e) {
    return handleError(e);
  }
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      let last = 0;
      try {
        const r = await runDeepAnalysis(stock.id, {
          confirm: true,
          force: body.force !== false,
          onText: (snap) => {
            const now = Date.now();
            if (now - last < 150) return;
            last = now;
            try {
              send({ type: "partial", data: partialParse(snap) });
            } catch {
              /* not parseable yet */
            }
          },
        });
        send({ type: "done", analysis: { id: r.id, runAt: r.runAt, model: r.model, content: r.content } });
      } catch (e) {
        const res = handleError(e);
        const j = await res.json();
        send({ type: "error", ...j });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
