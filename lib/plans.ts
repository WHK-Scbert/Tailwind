// Plans and their limits. Pure: shared by the server, the landing page and client components.

export const PLAN_IDS = ["free", "plus", "pro", "owner"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export interface Plan {
  id: PlanId;
  name: string;
  /** Monthly price in US dollars. Null for a plan that is not sold. */
  priceUsd: number | null;
  blurb: string;
  /** Most stocks on the watchlist. */
  stocks: number;
  /** Most Claude requests in one day (New York time). */
  aiPerDay: number;
  /** Deep research: a multi-source, cited report on one stock. */
  deepResearch: boolean;
  /** Agent teams: several Claude agents researching together. */
  agentTeam: boolean;
  features: string[];
}

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    name: "Free",
    priceUsd: 0,
    blurb: "Try the whole workspace on a few stocks.",
    stocks: 3,
    aiPerDay: 5,
    agentTeam: false,
    deepResearch: false,
    features: ["3 stocks on your watchlist", "5 AI requests a day", "Charts with 70 drawing tools and 30 indicators", "Holdings, price alerts and dip finder"],
  },
  plus: {
    id: "plus",
    name: "Plus",
    priceUsd: 12,
    blurb: "For an active watchlist.",
    stocks: 15,
    aiPerDay: 50,
    agentTeam: false,
    deepResearch: true,
    features: ["15 stocks on your watchlist", "50 AI requests a day", "Deep research reports with sources, on any stock you follow", "Backtests written in plain words", "Custom indicators from plain words, Python or R", "Everything in Free"],
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceUsd: 29,
    blurb: "Deep research, every day.",
    stocks: 50,
    aiPerDay: 200,
    agentTeam: true,
    deepResearch: true,
    features: ["50 stocks on your watchlist", "200 AI requests a day", "Agent teams: several AI researchers on one question", "Earnings call summaries and portfolio reviews", "Everything in Plus"],
  },
  owner: {
    id: "owner",
    name: "Owner",
    priceUsd: null,
    blurb: "Runs this site.",
    stocks: 100000,
    aiPerDay: 100000,
    agentTeam: true,
    deepResearch: true,
    features: ["No limits", "Site settings, costs and accounts"],
  },
};

/** The plans a visitor can choose from, cheapest first. */
export const PUBLIC_PLANS: Plan[] = [PLANS.free, PLANS.plus, PLANS.pro];

export function isPlanId(v: unknown): v is PlanId {
  return typeof v === "string" && (PLAN_IDS as readonly string[]).includes(v);
}

export function planOf(id: string | null | undefined): Plan {
  return isPlanId(id) ? PLANS[id] : PLANS.free;
}
