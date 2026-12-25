// Stock card score job (spec 4.4 and 6.1). Code computes market exposure and technical
// sub-scores; Claude (Haiku) scores news and earnings and writes the one-line reason.
import { desc, eq } from "drizzle-orm";
import { getDb } from "../../db";
import { newsItems, stockScores, stocks } from "../../db/schema";
import { loadCandles, loadCompanyNews, loadEarnings } from "../../data/cache";
import { nyToday } from "../../market/hours";
import { currentFactorScoreMap, exposuresFor, latestScore } from "../../queries";
import { isCrypto } from "../../asset";
import { compositeOutlook, outlookConfidence, weightsFor } from "../../scoring/composite";
import { marketExposureScore, type ExposureResult } from "../../scoring/exposure";
import { snapshotFromCandles, technicalScore, type TechnicalScore } from "../../scoring/technical";
import { getSettings } from "../../settings";
import { assertBudget } from "../budget";
import { aiConfigured, AiOutputError, hashInput, runStructured } from "../client";
import { JOBS } from "../models";
import { stockCardSystem, stockCardUser } from "../prompts/stockCard";
import { StockCardScore } from "../schemas";

export interface CardContext {
  stock: typeof stocks.$inferSelect;
  briefId: number | null;
  tech: TechnicalScore;
  exposure: ExposureResult;
  news: Awaited<ReturnType<typeof loadCompanyNews>>;
  earnings: Awaited<ReturnType<typeof loadEarnings>>;
  system: string;
  user: string;
  hash: string;
}

/**
 * Semantic checks. Items citing an id that was not in the input, or the same id twice, are
 * dropped first (in place), so a single mis-copied id does not fail the whole run.
 */
export function checkCard(d: StockCardScore, newsIds: Set<string>): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  d.news_items = d.news_items.filter((n) => newsIds.has(n.id) && !seen.has(n.id) && seen.add(n.id));
  if (newsIds.size === 0 && d.news_score !== 0) errors.push("There is no company news, so news_score must be 0.");
  if (d.news_score !== 0 && !d.news_items.some((n) => newsIds.has(n.id) && n.sentiment !== "neutral")) {
    errors.push("news_score is non-zero but no input news item is rated positive or negative; link the score to the items behind it.");
  }
  return errors;
}

export async function prepareCard(stockId: number): Promise<CardContext> {
  const db = await getDb();
  const [stock] = await db.select().from(stocks).where(eq(stocks.id, stockId));
  if (!stock) throw new Error(`Stock ${stockId} not found`);
  const candles = await loadCandles(stockId, 420);
  const tech = technicalScore(snapshotFromCandles(candles));
  const { briefId, map } = await currentFactorScoreMap();
  const exposure = marketExposureScore(
    (await exposuresFor(stockId)).map((e) => ({ factor: e.factor, weight: e.weight })),
    map,
  );
  const news = (await loadCompanyNews(stockId, 7)).slice(0, 25);
  const earnings = await loadEarnings(stockId);
  const today = nyToday();
  const input = {
    ticker: stock.ticker,
    name: stock.name,
    sector: stock.sector,
    industry: stock.industry,
    marketExposure: exposure.score,
    technical: tech.score,
    technicalTrend: tech.trend,
    news: news.map((n) => ({ id: n.id, headline: n.headline, summary: n.summary, source: n.source, publishedAt: n.publishedAt })),
    earnings: earnings.history.map((e) => ({
      period: e.period,
      epsActual: e.epsActual,
      epsEstimate: e.epsEstimate,
      revenueActual: e.revenueActual,
      revenueEstimate: e.revenueEstimate,
      reportDate: e.reportDate,
    })),
    nextReportDate: earnings.nextReportDate,
    today,
  };
  return {
    stock,
    briefId,
    tech,
    exposure,
    news,
    earnings,
    system: stockCardSystem(),
    user: stockCardUser(input),
    hash: hashInput("stock_card", input),
  };
}

/** Store a validated Claude result as the stock's new score. */
export async function saveCard(ctx: CardContext, d: StockCardScore, model: string, hash = ctx.hash): Promise<number> {
  const db = await getDb();
  const w = weightsFor(isCrypto(ctx.stock.ticker), (await getSettings()).compositeWeights);
  const sub = { market_exposure: ctx.exposure.score, technical: ctx.tech.score, news: d.news_score, earnings: d.earnings_score };
  const { outlook } = compositeOutlook(sub, w);
  const confidence = outlookConfidence(sub, { newsCount: ctx.news.length, missingTechnicalHistory: ctx.tech.missingHistory });
  const known = new Set(ctx.news.map((n) => n.id));
  return db.transaction(async (tx) => {
    for (const n of d.news_items) {
      if (!known.has(n.id)) continue;
      await tx.update(newsItems).set({ sentiment: n.sentiment, whyItMatters: n.why_it_matters }).where(eq(newsItems.id, n.id));
    }
    const [row] = await tx
      .insert(stockScores)
      .values({
        stockId: ctx.stock.id,
        runAt: new Date().toISOString(),
        outlook,
        marketExposure: sub.market_exposure,
        technical: sub.technical,
        news: sub.news,
        earnings: sub.earnings,
        confidence,
        oneLineReason: d.one_line_reason,
        model,
        inputHash: hash,
        evidenceJson: JSON.stringify(evidence(ctx, d)),
        briefId: ctx.briefId,
        staleReason: null,
      })
      .returning({ id: stockScores.id });
    return row.id;
  });
}

function evidence(ctx: CardContext, d: StockCardScore | null) {
  return {
    newsIds: d ? d.news_items.filter((n) => n.sentiment !== "neutral").map((n) => n.id) : [],
    allNewsIds: ctx.news.map((n) => n.id),
    earningsPeriods: ctx.earnings.history.map((e) => e.period),
    earningsSummary: d?.earnings_summary ?? null,
    technical: { rules: ctx.tech.rules, raw: ctx.tech.raw, trend: ctx.tech.trend },
    exposure: { working: ctx.exposure.working, raw: ctx.exposure.raw, missingFactors: ctx.exposure.missingFactors },
  };
}

/**
 * When Claude cannot produce a valid result: keep the previous score and tag it stale.
 * If there is no previous score, store a code-only score (market and technical only)
 * so the card still shows something, tagged stale with the reason.
 */
export async function markCardStale(ctx: CardContext, reason: string): Promise<number> {
  const db = await getDb();
  const prev = await latestScore(ctx.stock.id);
  if (prev) {
    await db.update(stockScores).set({ staleReason: reason }).where(eq(stockScores.id, prev.id));
    return prev.id;
  }
  const w = weightsFor(isCrypto(ctx.stock.ticker), (await getSettings()).compositeWeights);
  const sub = { market_exposure: ctx.exposure.score, technical: ctx.tech.score, news: 0, earnings: 0 };
  const { outlook } = compositeOutlook(sub, w);
  const [row] = await db
    .insert(stockScores)
    .values({
      stockId: ctx.stock.id,
      runAt: new Date().toISOString(),
      outlook,
      marketExposure: sub.market_exposure,
      technical: sub.technical,
      news: 0,
      earnings: 0,
      confidence: "low",
      oneLineReason: "Market and technical only; news and earnings not scored yet.",
      model: "code-only",
      inputHash: "",
      evidenceJson: JSON.stringify(evidence(ctx, null)),
      briefId: ctx.briefId,
      staleReason: reason,
    })
    .returning({ id: stockScores.id });
  return row.id;
}

export interface CardRunResult {
  ok: boolean;
  skipped?: boolean;
  scoreId: number | null;
  error?: string;
}

export async function scoreStock(stockId: number, opts: { confirm?: boolean; force?: boolean; scheduled?: boolean } = {}): Promise<CardRunResult> {
  const ctx = await prepareCard(stockId);
  const prev = await latestScore(stockId);
  if (!opts.force && prev && prev.inputHash === ctx.hash && !prev.staleReason) return { ok: true, skipped: true, scoreId: prev.id };
  if (!aiConfigured()) {
    const id = await markCardStale(ctx, "Claude is not configured (no ANTHROPIC_API_KEY), so news and earnings are not scored.");
    return { ok: false, scoreId: id, error: "Claude is not configured" };
  }
  if (!opts.scheduled) await assertBudget(Boolean(opts.confirm));
  const newsIds = new Set(ctx.news.map((n) => n.id));
  try {
    const res = await runStructured({
      job: "stock_card",
      schema: StockCardScore,
      system: ctx.system,
      user: ctx.user,
      check: (d) => checkCard(d, newsIds),
    });
    return { ok: true, scoreId: await saveCard(ctx, res.data, res.model) };
  } catch (e) {
    if (e instanceof AiOutputError) {
      const id = await markCardStale(ctx, `Latest scoring run failed validation: ${e.details.slice(0, 2).join("; ") || e.message}`);
      return { ok: false, scoreId: id, error: e.message };
    }
    throw e;
  }
}

/** Score every stock, one after another. Used after the market brief. */
export async function scoreAllStocks(opts: { confirm?: boolean; force?: boolean; scheduled?: boolean } = {}) {
  const ids = await (await getDb()).select({ id: stocks.id }).from(stocks).orderBy(desc(stocks.id));
  const results: (CardRunResult & { stockId: number })[] = [];
  for (const { id } of ids) {
    try {
      results.push({ stockId: id, ...(await scoreStock(id, opts)) });
    } catch (e) {
      results.push({ stockId: id, ok: false, scoreId: null, error: (e as Error).message });
      // A budget stop applies to every stock, so stop early.
      if ((e as Error).name === "BudgetConfirmRequiredError") throw e;
    }
  }
  return results;
}

export const STOCK_CARD_MODEL = JOBS.stock_card.model;
