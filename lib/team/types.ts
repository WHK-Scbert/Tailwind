// Agent teams: shared types, limits and the built-in team.
// This file is imported by client components, so it must not import server code.

export type ModelKey = "opus" | "sonnet" | "haiku";

export const MODEL_LABELS: Record<ModelKey, string> = {
  opus: "Claude Opus 5.5 (most capable)",
  sonnet: "Claude Sonnet 5.5 (faster)",
  haiku: "Claude Haiku 5.5 (cheapest)",
};

export interface AgentSpec {
  id: string;
  name: string;
  /** What this agent goes and gets, in the user's words. */
  description: string;
  model: ModelKey;
  /** Lets the agent search and read the web. */
  webSearch: boolean;
}

export interface TeamSpec {
  id: string;
  name: string;
  ceoName: string;
  /** Standing instructions for the lead agent. */
  ceoBrief: string;
  ceoModel: ModelKey;
  /** How many times the lead may send agents back for more (0 = no follow-ups). */
  maxFollowUps: number;
  agents: AgentSpec[];
  builtin?: boolean;
}

export const LIMITS = {
  maxAgents: 8,
  maxFollowUps: 3,
  nameChars: 60,
  descriptionChars: 1200,
  briefChars: 2000,
  goalChars: 2000,
  commandChars: 2000,
  /** Agent output passed back to the lead is cut to this many characters per round. */
  outputChars: 14000,
  searchesPerAgentRun: 5,
} as const;

export interface Source {
  url: string;
  title: string;
}

export interface AgentRound {
  round: number;
  command: string;
  output: string;
  sources: Source[];
  activity: string[];
  status: "queued" | "running" | "done" | "error";
  error?: string;
}

export interface ReviewItem {
  agentId: string;
  sufficient: boolean;
  gaps: string;
  followUp: string | null;
}

export interface Review {
  round: number;
  summary: string;
  items: ReviewItem[];
}

export type RunPhase = "idle" | "planning" | "working" | "reviewing" | "writing" | "done" | "stopped" | "error";

export interface RunState {
  id: string;
  teamId: string;
  teamName: string;
  /** The team as it was when the run started, so old runs still display after edits. */
  team: TeamSpec;
  goal: string;
  startedAt: string;
  phase: RunPhase;
  round: number;
  approach: string;
  rounds: Record<string, AgentRound[]>;
  reviews: Review[];
  report: string;
  costUsd: number;
  error?: string;
}

/** Events streamed by the agent and report endpoints, one JSON object per line. */
export type StreamEvent =
  | { type: "text"; delta: string }
  | { type: "activity"; label: string }
  | { type: "done"; text: string; sources: Source[]; costUsd: number }
  | { type: "error"; error: string; kind?: string; needsConfirmation?: boolean };

export function newId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function blankAgent(n: number): AgentSpec {
  return { id: newId("agent"), name: `Agent ${n}`, description: "", model: "opus", webSearch: true };
}

export const DEFAULT_TEAM: TeamSpec = {
  id: "builtin-research-desk",
  name: "Market research desk",
  builtin: true,
  ceoName: "Chief Investment Officer",
  ceoBrief:
    "You run a small research desk for one private investor. Turn the goal into clear assignments, check each report for missing data, stale numbers and unsupported claims, send an agent back when a gap matters to the goal, and write a balanced briefing that states what is known, what is uncertain and what would change the view.",
  ceoModel: "opus",
  maxFollowUps: 2,
  agents: [
    {
      id: "news",
      name: "News scout",
      description: "Go get the news: the most recent company, sector and market headlines that bear on the goal, with dates, sources and why each one matters.",
      model: "opus",
      webSearch: true,
    },
    {
      id: "jobs",
      name: "Jobs and macro analyst",
      description:
        "Go get job data and the macro picture: latest payrolls, unemployment, jobless claims, wages, inflation and central-bank rate expectations, with release dates and how they compare with forecasts.",
      model: "opus",
      webSearch: true,
    },
    {
      id: "fundamentals",
      name: "Fundamentals analyst",
      description:
        "Go get the numbers: latest earnings and guidance, revenue and margin trends, valuation against history and peers, balance-sheet strength and analyst estimates.",
      model: "opus",
      webSearch: true,
    },
    {
      id: "risk",
      name: "Risk and sentiment analyst",
      description:
        "Go get what could go wrong: regulation, litigation, competition, positioning and sentiment, insider and institutional activity, and the strongest opposing view.",
      model: "opus",
      webSearch: true,
    },
  ],
};

export const GOAL_EXAMPLES = [
  "What matters for US stocks this week, and what should I watch?",
  "Build the bull and bear case for NVDA over the next 6 months.",
  "How does the latest jobs report change the outlook for rate-sensitive stocks?",
];

function clip(s: unknown, max: number) {
  return typeof s === "string" ? s.trim().slice(0, max) : "";
}

function modelKey(v: unknown): ModelKey {
  return v === "sonnet" || v === "haiku" ? v : "opus";
}

/** Clean a team that came from the browser or from storage. Returns null if it is unusable. */
export function sanitizeTeam(raw: unknown): TeamSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Record<string, unknown>;
  if (!Array.isArray(t.agents)) return null;
  const seen = new Set<string>();
  const agents: AgentSpec[] = [];
  for (const a of t.agents.slice(0, LIMITS.maxAgents)) {
    if (!a || typeof a !== "object") continue;
    const r = a as Record<string, unknown>;
    let id = clip(r.id, 40).replace(/[^A-Za-z0-9_-]/g, "") || newId("agent");
    while (seen.has(id)) id = newId("agent");
    seen.add(id);
    agents.push({
      id,
      name: clip(r.name, LIMITS.nameChars) || `Agent ${agents.length + 1}`,
      description: clip(r.description, LIMITS.descriptionChars),
      model: modelKey(r.model),
      webSearch: r.webSearch !== false,
    });
  }
  if (agents.length === 0) return null;
  const follow = Number(t.maxFollowUps);
  return {
    id: clip(t.id, 60) || newId("team"),
    name: clip(t.name, LIMITS.nameChars) || "My team",
    ceoName: clip(t.ceoName, LIMITS.nameChars) || "Lead agent",
    ceoBrief: clip(t.ceoBrief, LIMITS.briefChars),
    ceoModel: modelKey(t.ceoModel),
    maxFollowUps: Number.isFinite(follow) ? Math.min(LIMITS.maxFollowUps, Math.max(0, Math.round(follow))) : 1,
    agents,
    builtin: t.builtin === true,
  };
}
