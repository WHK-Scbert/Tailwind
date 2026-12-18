// Nightly pass (spec 6.4): pre-compute card scores through the Message Batches API (50% off).
// Submit at night, collect when the batch has ended (polled by the scheduler).
import { getDb } from "../../db";
import { stocks } from "../../db/schema";
import { latestScore } from "../../queries";
import { getRaw, setRaw } from "../../settings";
import { overBudget } from "../budget";
import { aiConfigured, answerText, buildParams, getClient, logUsage, usageFromResponse, validateAnswer } from "../client";
import { StockCardScore } from "../schemas";
import { checkCard, markCardStale, prepareCard, saveCard } from "./stockCard";

interface PendingBatch {
  batchId: string;
  submittedAt: string;
  items: Record<string, { stockId: number; hash: string }>;
}

const KEY = "pending_card_batch";

export async function submitNightlyBatch(): Promise<{ submitted: number; batchId?: string; reason?: string }> {
  if (!aiConfigured()) return { submitted: 0, reason: "Claude is not configured" };
  if (await getRaw<PendingBatch>(KEY)) return { submitted: 0, reason: "A batch is already pending" };
  if (await overBudget()) return { submitted: 0, reason: "Over the monthly budget; nightly pass skipped" };
  const ids = await (await getDb()).select({ id: stocks.id }).from(stocks).orderBy(stocks.id);
  const requests: { custom_id: string; params: ReturnType<typeof buildParams> }[] = [];
  const items: PendingBatch["items"] = {};
  for (const { id } of ids) {
    const ctx = await prepareCard(id);
    const prev = await latestScore(id);
    if (prev && prev.inputHash === ctx.hash && !prev.staleReason) continue; // unchanged input
    const custom_id = `card-${id}`;
    requests.push({
      custom_id,
      params: buildParams({ job: "stock_card", schema: StockCardScore, system: ctx.system }, [{ role: "user", content: ctx.user }]),
    });
    items[custom_id] = { stockId: id, hash: ctx.hash };
  }
  if (!requests.length) return { submitted: 0, reason: "No inputs changed" };
  const batch = await getClient().messages.batches.create({ requests });
  await setRaw(KEY, { batchId: batch.id, submittedAt: new Date().toISOString(), items } satisfies PendingBatch);
  return { submitted: requests.length, batchId: batch.id };
}

export async function collectNightlyBatch(): Promise<{ status: string; saved?: number; failed?: number }> {
  const pending = await getRaw<PendingBatch>(KEY);
  if (!pending) return { status: "none" };
  const client = getClient();
  const batch = await client.messages.batches.retrieve(pending.batchId);
  if (batch.processing_status !== "ended") return { status: batch.processing_status };
  let saved = 0;
  let failed = 0;
  for await (const r of await client.messages.batches.results(pending.batchId)) {
    const item = pending.items[r.custom_id];
    if (!item) continue;
    let ctx;
    try {
      ctx = await prepareCard(item.stockId);
    } catch {
      continue; // stock was removed
    }
    if (r.result.type !== "succeeded") {
      failed++;
      await markCardStale(ctx, `Nightly batch request ${r.result.type}`);
      continue;
    }
    const msg = r.result.message;
    await logUsage("stock_card", msg.model, usageFromResponse(msg.usage), true);
    const v = validateAnswer(answerText(msg.content), StockCardScore, (d) => checkCard(d, new Set(ctx.news.map((n) => n.id))));
    if (msg.stop_reason === "end_turn" && v.ok) {
      await saveCard(ctx, v.data, msg.model, item.hash);
      saved++;
    } else {
      // No retry in the batch path; the next brief-triggered run will rescore live.
      failed++;
      await markCardStale(ctx, `Nightly batch output failed validation${v.ok ? ` (stop reason ${msg.stop_reason})` : `: ${v.errors[0]}`}`);
    }
  }
  await setRaw(KEY, null);
  return { status: "ended", saved, failed };
}
