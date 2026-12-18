// Market exposure sub-score (spec 4.4): today's factor scores weighted by the
// stock's exposures. Weighted average, rounded, clamped.
import { clampScore, roundHalfAway } from "./util";

export interface ExposureInput {
  factor: string;
  weight: number; // 0..1
}

export interface ExposureResult {
  score: number;
  raw: number | null;
  working: { factor: string; weight: number; factorScore: number; contribution: number }[];
  missingFactors: string[];
}

export function marketExposureScore(exposures: ExposureInput[], factorScores: Record<string, number>): ExposureResult {
  const working: ExposureResult["working"] = [];
  const missingFactors: string[] = [];
  let wsum = 0;
  let acc = 0;
  for (const e of exposures) {
    if (e.weight <= 0) continue;
    const fs = factorScores[e.factor];
    if (fs === undefined) {
      missingFactors.push(e.factor);
      continue;
    }
    wsum += e.weight;
    acc += e.weight * fs;
    working.push({ factor: e.factor, weight: e.weight, factorScore: fs, contribution: e.weight * fs });
  }
  if (wsum === 0) return { score: 0, raw: null, working, missingFactors };
  const raw = acc / wsum;
  return { score: clampScore(roundHalfAway(raw)), raw, working, missingFactors };
}
