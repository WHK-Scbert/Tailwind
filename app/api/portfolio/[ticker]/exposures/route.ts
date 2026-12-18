import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, handleError, notFound, readJson, tickerParam } from "@/lib/api";
import { exposuresFor, saveExposures } from "@/lib/queries";

export const dynamic = "force-dynamic";

const Body = z.object({
  exposures: z.array(z.object({ factor: z.string(), weight: z.number().min(0).max(1), reason: z.string().max(200).nullish() })),
});

export async function GET(_req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker, stock } = await tickerParam(params);
  if (!stock) return notFound(ticker);
  return NextResponse.json({ exposures: await exposuresFor(stock.id) });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker, stock } = await tickerParam(params);
  if (!stock) return notFound(ticker);
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return apiError("bad_request", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), 400);
  try {
    await saveExposures(stock.id, parsed.data.exposures);
    return NextResponse.json({ exposures: await exposuresFor(stock.id) });
  } catch (e) {
    return handleError(e);
  }
}
