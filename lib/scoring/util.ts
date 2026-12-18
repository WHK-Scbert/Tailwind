export function clampScore(n: number): number {
  return Math.max(-5, Math.min(5, n));
}

/** Round half away from zero, so +2.5 -> +3 and -2.5 -> -3 (symmetric for headwinds and tailwinds). */
export function roundHalfAway(n: number): number {
  const r = Math.round(Math.abs(n));
  return r === 0 ? 0 : Math.sign(n) * r;
}

export function scoreLabel(score: number): string {
  if (score >= 4) return "strong tailwind";
  if (score >= 2) return "tailwind";
  if (score === 1) return "slight tailwind";
  if (score === 0) return "neutral or mixed";
  if (score === -1) return "slight headwind";
  if (score >= -3) return "headwind";
  return "strong headwind";
}

const WORDS = ["zero", "one", "two", "three", "four", "five"];

export function scoreAriaLabel(kind: string, score: number): string {
  const sign = score > 0 ? "plus " : score < 0 ? "minus " : "";
  return `${kind} score ${sign}${WORDS[Math.abs(score)] ?? Math.abs(score)}, ${scoreLabel(score)}`;
}

export function formatSigned(score: number): string {
  return score > 0 ? `+${score}` : `${score}`;
}
