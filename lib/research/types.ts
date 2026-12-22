// Deep research on one stock. Shared with client components: no server imports here.

export interface ResearchTopic {
  id: string;
  /** Short name of the angle, for example "Competitive position". */
  title: string;
  /** What this researcher must establish. */
  objective: string;
  questions: string[];
  /** Kinds of source to prefer. */
  sources: string;
}

export interface ResearchSource {
  url: string;
  title: string;
}

export interface ResearchNote {
  topicId: string;
  title: string;
  text: string;
  sources: ResearchSource[];
}

export interface StoredResearch {
  ticker: string;
  report: string;
  topics: { title: string }[];
  sources: ResearchSource[];
  model: string;
  costUsd: number;
  runAt: string;
  /** True for the offline demo's placeholder text. */
  sample?: boolean;
}

export const RESEARCH_LIMITS = {
  minTopics: 3,
  maxTopics: 5,
  searchesPerTopic: 8,
  noteChars: 14_000,
  /** How long a run's ticket stays valid after the plan step. */
  ticketMinutes: 40,
} as const;
