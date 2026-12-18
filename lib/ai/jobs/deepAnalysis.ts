// Deep analysis job (spec 3.2 Analysis tab, 6.1). Streams partial JSON to the caller.
import { eq } from "drizzle-orm";
import { getDb } from "../../db";
import { analyses, stocks } from "../../db/schema";
import { loadCandles, loadCompanyNews, loadEarnings } from "../../data/cache";
import { nyToday } from "../../market/hours";
import { activeFactors, exposuresFor, latestAnalysis, latestBrief, latestScore } from "../../queries";
import { indicatorReads, snapshotFromCandles } from "../../scoring/technical";
import { assertBudget } from "../budget";
import { hashInput, runStructured } from "../client";
import { deepAnalysisSystem, deepAnalysisUser } from "../prompts/deepAnalysis";
import { DeepAnalysis } from "../schemas";

export function checkAnalysis(d: DeepAnalysis, factorNames: string[], newsIds: Set<string>): string[] {
  const errors: string[] = [];
  const names = new Set(factorNames);
  for (const f of d.factor_links) if (!names.has(f.factor)) errors.push(`factor_links has unknown factor "${f.factor}".`);
  const text = [...d.bull_points, ...d.bear_points, d.thesis_today, ...d.watch_next].join(" ");
  for (const m of text.matchAll(/\[((?:fh|fx|ws)-[A-Za-z0-9_-]+)\]/g)) {
    if (!newsIds.has(m[1])) errors.push(`Cited id "${m[1]}" is not an input news id.`);
  }
  return errors;
}

export async function prepareAnalysis(stockId: number) {
  const [stock] = await (await getDb()).select().from(stocks).where(eq(stocks.id, stockId));
  if (!stock) throw new Error(`Stock ${stockId} not found`);
  const snap = snapshotFromCandles(await loadCandles(stockId, 420));
  const brief = await latestBrief();
  const score = await latestScore(stockId);
  const news = (await loadCompanyNews(stockId, 7)).slice(0, 25);
  const earn = await loadEarnings(stockId);
  const exposures = await exposuresFor(stockId);
  const input = {
    ticker: stock.ticker,
    name: stock.name,
    sector: stock.sector,
    today: nyToday(),
    brief: brief ? { summary: brief.summary, drivers: brief.drivers.map((d) => ({ headline: d.headline })) } : null,
    factorScores: brief ? brief.factors.map((f) => ({ name: f.name, score: f.score, rationale: f.rationale })) : [],
    exposures: exposures.map((e) => ({ factor: e.factor, weight: e.weight })),
    scores: score
      ? { outlook: score.outlook, market_exposure: score.marketExposure, technical: score.technical, news: score.news, earnings: score.earnings, confidence: score.confidence }
      : null,
    technicalTable: indicatorReads(snap),
    support: snap.support.map((n) => +n.toFixed(2)),
    resistance: snap.resistance.map((n) => +n.toFixed(2)),
    news: news.map((n) => ({ id: n.id, headline: n.headline, summary: n.summary, publishedAt: n.publishedAt, sentiment: n.sentiment })),
    earningsLines: earn.history.map((e) => `${e.period}: EPS ${e.epsActual ?? "?"} vs est ${e.epsEstimate ?? "?"}; revenue ${e.revenueActual ?? "?"} vs est ${e.revenueEstimate ?? "?"}`),
    nextReportDate: earn.nextReportDate,
  };
  return { stock, brief, input, hash: hashInput("deep_analysis", input), newsIds: new Set(news.map((n) => n.id)) };
}

export async function runDeepAnalysis(
  stockId: number,
  opts: { confirm?: boolean; force?: boolean; onText?: (snapshot: string) => void } = {},
): Promise<{ id: number; skipped: boolean; content: DeepAnalysis; model: string; runAt: string }> {
  const p = await prepareAnalysis(stockId);
  const prev = await latestAnalysis(stockId);
  if (!opts.force && prev && prev.inputHash === p.hash) {
    return { id: prev.id, skipped: true, content: JSON.parse(prev.contentJson), model: prev.model, runAt: prev.runAt };
  }
  await assertBudget(Boolean(opts.confirm));
  const factorNames = (await activeFactors()).map((f) => f.name);
  const res = await runStructured({
    job: "deep_analysis",
    schema: DeepAnalysis,
    system: deepAnalysisSystem(),
    user: deepAnalysisUser(p.input),
    check: (d) => checkAnalysis(d, factorNames, p.newsIds),
    onText: opts.onText,
  });
  const runAt = new Date().toISOString();
  const [row] = await (await getDb())
    .insert(analyses)
    .values({ stockId, runAt, contentJson: JSON.stringify(res.data), model: res.model, briefId: p.brief?.id ?? null, inputHash: p.hash })
    .returning({ id: analyses.id });
  return { id: row.id, skipped: false, content: res.data, model: res.model, runAt };
}
