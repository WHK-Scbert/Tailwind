// Market brief job (spec 6.1): headlines -> summary, key drivers and one score per factor.
import { createHash } from "node:crypto";
import { getDb } from "../../db";
import { factorScores, marketBriefs, newsItems } from "../../db/schema";
import { loadMarketNews, refreshMarketNews } from "../../data/cache";
import { nyToday } from "../../market/hours";
import { activeFactors, factorScoresForBrief, latestBriefRow } from "../../queries";
import { getSettings, setRaw } from "../../settings";
import { assertBudget } from "../budget";
import { AiOutputError, hashInput, runStructured, type CheckContext } from "../client";
import { JOBS } from "../models";
import { marketBriefSystem, marketBriefUser } from "../prompts/marketBrief";
import { MarketBrief } from "../schemas";

export interface BriefRunResult {
  ok: boolean;
  skipped?: boolean;
  briefId: number | null;
  error?: string;
  costUsd?: number;
}

export function webSourceId(url: string) {
  return `ws-${createHash("sha256").update(url).digest("hex").slice(0, 16)}`;
}

/** Semantic checks beyond the schema. Exported for tests. */
export function checkBrief(data: MarketBrief, factorNames: string[], knownIds: Set<string>, ctx: CheckContext): string[] {
  const errors: string[] = [];
  const names = new Set(factorNames);
  const webUrls = new Set(ctx.webSources.map((w) => w.url));
  data.drivers.forEach((d, i) => {
    if (!d.source_ids.length) errors.push(`drivers[${i}] has no source_ids; every driver must cite at least one input news id.`);
    for (const id of d.source_ids) {
      if (!knownIds.has(id) && !webUrls.has(id)) errors.push(`drivers[${i}].source_ids contains "${id}", which is not an input news id.`);
    }
    for (const f of d.affected_factors) if (!names.has(f)) errors.push(`drivers[${i}].affected_factors has unknown factor "${f}".`);
  });
  const seen = new Set<string>();
  for (const f of data.factors) {
    if (!names.has(f.name)) errors.push(`factors has unknown factor "${f.name}". Use the exact names from the factor list.`);
    if (seen.has(f.name)) errors.push(`factor "${f.name}" appears twice.`);
    seen.add(f.name);
    for (const i of f.driver_indexes) if (i < 0 || i >= data.drivers.length) errors.push(`factor "${f.name}" has driver_index ${i}, out of range.`);
    if (f.score !== 0 && !f.driver_indexes.some((i) => i >= 0 && i < data.drivers.length)) {
      errors.push(`factor "${f.name}" has a non-zero score but no driver_indexes; link it to the driver(s) that moved it or score it 0.`);
    }
  }
  for (const n of factorNames) if (!seen.has(n)) errors.push(`factor "${n}" is missing; give every factor in the list a score.`);
  return errors;
}

export async function runMarketBrief(opts: { confirm?: boolean; force?: boolean; scheduled?: boolean; refreshNews?: boolean } = {}): Promise<BriefRunResult> {
  if (opts.refreshNews !== false) {
    try {
      await refreshMarketNews();
    } catch (e) {
      console.warn("[brief] market news refresh failed, using stored headlines:", (e as Error).message);
    }
  }
  const settings = await getSettings();
  const factors = await activeFactors();
  const factorNames = factors.map((f) => f.name);
  let headlines = await loadMarketNews(36, 50);
  if (headlines.length < 30) headlines = await loadMarketNews(72, 50);
  const prev = await latestBriefRow();
  const yesterday = prev ? (await factorScoresForBrief(prev.id)).map((f) => ({ name: f.name, score: f.score })) : [];
  const date = nyToday();
  const webSearch = settings.webSearchEnabled;

  const input = {
    date,
    headlines: headlines.map((h) => ({ id: h.id, headline: h.headline, summary: h.summary, source: h.source, publishedAt: h.publishedAt })),
    yesterday,
  };
  const hash = hashInput("market_brief", { input, factors: factors.map((f) => [f.name, f.description]), webSearch });
  if (!opts.force && prev && prev.inputHash === hash) return { ok: true, skipped: true, briefId: prev.id };
  if (!opts.scheduled) await assertBudget(Boolean(opts.confirm));

  const knownIds = new Set(input.headlines.map((h) => h.id));
  try {
    const res = await runStructured({
      job: "market_brief",
      schema: MarketBrief,
      system: marketBriefSystem(factors, webSearch),
      user: marketBriefUser(input),
      check: (d, ctx) => checkBrief(d, factorNames, knownIds, ctx),
      tools: webSearch ? [{ type: "web_search_20260318", name: "web_search", max_uses: settings.webSearchMaxUses }] : undefined,
    });
    const briefId = await saveBrief(res.data, { date, hash, model: res.model, webSources: res.webSources, prevBriefId: prev?.id ?? null, factors });
    await setRaw("brief_stale", null);
    return { ok: true, briefId, costUsd: res.costUsd };
  } catch (e) {
    if (e instanceof AiOutputError) {
      await setRaw("brief_stale", { reason: `Latest brief run failed validation: ${e.details.slice(0, 2).join("; ") || e.message}`, at: new Date().toISOString() });
      return { ok: false, briefId: prev?.id ?? null, error: e.message };
    }
    throw e;
  }
}

export async function saveBrief(
  data: MarketBrief,
  meta: { date: string; hash: string; model: string; webSources: { url: string; title: string }[]; prevBriefId: number | null; factors: { id: number; name: string }[] },
): Promise<number> {
  const db = await getDb();
  const now = new Date().toISOString();
  const webRows: (typeof newsItems.$inferInsert)[] = [];
  const webTitles = new Map(meta.webSources.map((w) => [w.url, w.title]));
  // Web-search URLs become stored news items so every driver links to a stored source.
  const drivers = data.drivers.map((d) => ({
    ...d,
    source_ids: d.source_ids.map((id) => {
      if (!webTitles.has(id)) return id;
      const wid = webSourceId(id);
      let host = "web";
      try {
        host = new URL(id).hostname;
      } catch {}
      webRows.push({ id: wid, stockId: null, headline: webTitles.get(id) || id, summary: "", source: host, url: id, publishedAt: now });
      return wid;
    }),
  }));
  const prevScores = new Map((meta.prevBriefId ? await factorScoresForBrief(meta.prevBriefId) : []).map((f) => [f.name, f.score]));
  const factorIds = new Map(meta.factors.map((f) => [f.name, f.id]));
  return db.transaction(async (tx) => {
    if (webRows.length) await tx.insert(newsItems).values(webRows).onConflictDoNothing();
    const [brief] = await tx
      .insert(marketBriefs)
      .values({ date: meta.date, runAt: now, summary: data.summary, driversJson: JSON.stringify(drivers), model: meta.model, inputHash: meta.hash })
      .returning({ id: marketBriefs.id });
    const scoreRows: (typeof factorScores.$inferInsert)[] = [];
    for (const f of data.factors) {
      const fid = factorIds.get(f.name);
      if (!fid) continue;
      const idx = f.driver_indexes.filter((i) => i >= 0 && i < drivers.length);
      const sourceIds = [...new Set(idx.flatMap((i) => drivers[i].source_ids))];
      const prev = prevScores.get(f.name);
      scoreRows.push({
        briefId: brief.id,
        factorId: fid,
        score: f.score,
        rationale: f.rationale,
        confidence: f.confidence,
        driverIdsJson: JSON.stringify({ driverIndexes: idx, sourceIds }),
        changeVsYesterday: prev === undefined ? null : f.score - prev,
      });
    }
    if (scoreRows.length) await tx.insert(factorScores).values(scoreRows);
    return brief.id;
  });
}

export const MARKET_BRIEF_MODEL = JOBS.market_brief.model;
