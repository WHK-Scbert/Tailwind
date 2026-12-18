// Saved backtest strategies.
//   GET                 { durable, strategies }
//   PUT { strategy }    insert or replace one (checked: it must be runnable)
//   DELETE ?id=...      remove one
import { NextResponse } from "next/server";
import { handleError, readJson } from "@/lib/api";
import { deleteStrategy, listStrategies, parseSaved, saveStrategy, strategyId } from "@/lib/backtest/store";
import { teamStoreIsDurable } from "@/lib/team/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // Without a lasting database the browser keeps the strategies itself.
    if (!teamStoreIsDurable()) return NextResponse.json({ durable: false, strategies: [] });
    return NextResponse.json({ durable: true, strategies: await listStrategies() });
  } catch (e) {
    return handleError(e);
  }
}

export async function PUT(req: Request) {
  try {
    const body = await readJson<{ strategy: unknown }>(req);
    const s = parseSaved(body.strategy);
    if (teamStoreIsDurable()) await saveStrategy(s);
    return NextResponse.json({ ok: true, strategy: s });
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const id = strategyId(new URL(req.url).searchParams.get("id"));
    if (teamStoreIsDurable()) await deleteStrategy(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
