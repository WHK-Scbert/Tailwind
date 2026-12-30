// Shapes the Compare API returns. Shared with client components, so no server imports.
import type { Fundamentals } from "../types";
import type { ClosePoint } from "./math";

export interface CompareEntry {
  ticker: string;
  name: string;
  closes: ClosePoint[];
  /** Null for a cryptocurrency, or when the source had no figures. */
  fundamentals: Fundamentals | null;
  /** Why this ticker could not be loaded; the others still are. */
  error?: string;
}
