// Factor exposure proposal (spec 4.3). Claude (Haiku) proposes weights when a stock is added.
// Without an API key, a simple sector-keyword heuristic proposes a starting point instead.
import { activeFactors } from "../../queries";
import { assertBudget } from "../budget";
import { aiConfigured, runStructured } from "../client";
import { exposuresSystem, exposuresUser } from "../prompts/exposures";
import { ExposureProposal } from "../schemas";

export interface ProposedExposure {
  factor: string;
  weight: number;
  reason: string;
}

export function checkExposures(d: ExposureProposal, names: string[]): string[] {
  const set = new Set(names);
  const errors: string[] = [];
  for (const e of d.exposures) if (!set.has(e.factor)) errors.push(`Unknown factor "${e.factor}". Use exact names from the factor list.`);
  if (!d.exposures.length) errors.push("Propose at least one exposure.");
  return errors;
}

const KEYWORDS: [RegExp, Record<string, number>][] = [
  [/semiconductor|chip/i, { Semiconductors: 1, AI: 0.8, Tech: 0.7, Geopolitics: 0.4 }],
  [/software|internet|technology|computer|media/i, { Tech: 0.9, AI: 0.6 }],
  [/bank|financ|insurance|capital markets|asset/i, { Financials: 1, "Rates & Fed": 0.7 }],
  [/oil|gas|energy|petroleum/i, { Energy: 1, Geopolitics: 0.5, Inflation: 0.4 }],
  [/pharma|biotech|health|medical|life sciences/i, { Healthcare: 1 }],
  [/retail|consumer|restaurant|apparel|beverage|food/i, { Consumer: 1, Inflation: 0.5 }],
  [/industrial|aerospace|machinery|transport|airline|logistics/i, { Industrials: 1 }],
];

export function heuristicExposures(p: { sector: string | null; industry: string | null }, names: string[]): ProposedExposure[] {
  const text = `${p.sector ?? ""} ${p.industry ?? ""}`;
  const out = new Map<string, number>([["General market", 0.5], ["Rates & Fed", 0.3]]);
  for (const [re, w] of KEYWORDS) if (re.test(text)) for (const [k, v] of Object.entries(w)) out.set(k, Math.max(out.get(k) ?? 0, v));
  const valid = new Set(names);
  return [...out.entries()]
    .filter(([k]) => valid.has(k))
    .map(([factor, weight]) => ({ factor, weight, reason: "Starting point from the company's sector (Claude not configured); edit as needed." }));
}

export async function proposeExposures(
  p: { ticker: string; name: string; exchange: string | null; sector: string | null; industry: string | null },
  opts: { confirm?: boolean } = {},
): Promise<{ exposures: ProposedExposure[]; source: "claude" | "heuristic" }> {
  const factors = await activeFactors();
  const names = factors.map((f) => f.name);
  if (!aiConfigured()) return { exposures: heuristicExposures(p, names), source: "heuristic" };
  await assertBudget(Boolean(opts.confirm));
  const res = await runStructured({
    job: "exposures",
    schema: ExposureProposal,
    system: exposuresSystem(factors),
    user: exposuresUser(p),
    check: (d) => checkExposures(d, names),
  });
  return { exposures: res.data.exposures.filter((e) => e.weight > 0), source: "claude" };
}
