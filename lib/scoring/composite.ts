// Outlook score (spec 4.4):
// outlook = round(0.30*market_exposure + 0.25*technical + 0.30*news + 0.15*earnings), clamped to [-5, +5].
import type { CompositeWeights, Confidence, SubScores } from "../types";
import { clampScore, roundHalfAway } from "./util";

export const DEFAULT_WEIGHTS: CompositeWeights = { market_exposure: 0.3, technical: 0.25, news: 0.3, earnings: 0.15 };

/** A cryptocurrency has no earnings: its earnings weight is shared out among the other three, in proportion. */
export function weightsFor(crypto: boolean, w: CompositeWeights = DEFAULT_WEIGHTS): CompositeWeights {
  const rest = w.market_exposure + w.technical + w.news;
  if (!crypto || rest <= 0) return w;
  const k = (rest + w.earnings) / rest;
  return { market_exposure: w.market_exposure * k, technical: w.technical * k, news: w.news * k, earnings: 0 };
}

export function compositeOutlook(sub: SubScores, w: CompositeWeights = DEFAULT_WEIGHTS): { outlook: number; raw: number } {
  const raw = w.market_exposure * sub.market_exposure + w.technical * sub.technical + w.news * sub.news + w.earnings * sub.earnings;
  return { outlook: clampScore(roundHalfAway(raw)), raw };
}

/**
 * low when data is thin (fewer than 3 news items, or missing technical history),
 * high when all four sub-scores agree in sign, otherwise medium.
 * A zero sub-score does not agree in sign with anything.
 */
export function outlookConfidence(sub: SubScores, opts: { newsCount: number; missingTechnicalHistory: boolean }): Confidence {
  if (opts.newsCount < 3 || opts.missingTechnicalHistory) return "low";
  const vals = [sub.market_exposure, sub.technical, sub.news, sub.earnings];
  if (vals.every((v) => v > 0) || vals.every((v) => v < 0)) return "high";
  return "medium";
}
