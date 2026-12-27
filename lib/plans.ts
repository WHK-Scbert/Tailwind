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
  /** Most indicators on a chart at once. The volume bars do not count. */
  chartIndicators: number;
  /** Paid chart tools: AI analysis, Time Machine, backtests and custom indicators. */
  chartTools: boolean;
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
    chartIndicators: 2,
    chartTools: false,
    agentTeam: false,
    deepResearch: false,
    features: ["3 stocks on your watchlist", "5 AI requests a day", "Charts for any stock, with 70 drawing tools and 2 indicators at a time", "Holdings, price alerts and dip finder"],
  },
  plus: {
    id: "plus",
    name: "Plus",
    priceUsd: 12,
    blurb: "For an active watchlist.",
    stocks: 15,
    aiPerDay: 50,
    chartIndicators: 100,
    chartTools: true,
    agentTeam: false,
    deepResearch: true,
    features: ["15 stocks on your watchlist", "50 AI requests a day", "Deep research reports with sources, on any stock you follow", "All chart indicators, AI chart analysis and Time Machine", "Backtests written in plain words", "Custom indicators from plain words, Python or R", "Extra AI requests to buy when the day's allowance runs out", "Everything in Free"],
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceUsd: 29,
    blurb: "Deep research, every day.",
    stocks: 50,
    aiPerDay: 200,
    chartIndicators: 100,
    chartTools: true,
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
    chartIndicators: 100,
    chartTools: true,
    agentTeam: true,
    deepResearch: true,
    features: ["No limits", "Site settings, costs and accounts"],
  },
};

/** Extra AI requests a Plus or Pro account can buy once. They are used after the day's allowance and never expire. */
export const AI_PACK = { requests: 100, priceUsd: 10 } as const;

/** Plans that may buy extra AI requests. */
export function canBuyAiPack(plan: PlanId): boolean {
  return plan === "plus" || plan === "pro";
}

/** The plans a visitor can choose from, cheapest first. */
export const PUBLIC_PLANS: Plan[] = [PLANS.free, PLANS.plus, PLANS.pro];

export function isPlanId(v: unknown): v is PlanId {
  return typeof v === "string" && (PLAN_IDS as readonly string[]).includes(v);
}

export function planOf(id: string | null | undefined): Plan {
  return isPlanId(id) ? PLANS[id] : PLANS.free;
}
