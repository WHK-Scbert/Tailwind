// Presentation helpers shared by server and client components.
import { formatSigned, scoreAriaLabel, scoreLabel } from "./scoring/util";

export { formatSigned, scoreAriaLabel, scoreLabel };

/** Score colour (spec 4.1). Text colour chosen for at least 4.5:1 contrast on the fill. */
export function scoreTone(score: number): { bg: string; fg: string } {
  if (score >= 4) return { bg: "var(--pos-strong)", fg: "#000" };
  if (score >= 2) return { bg: "var(--pos-mid)", fg: "#000" };
  if (score === 1) return { bg: "var(--pos-pale)", fg: "#000" };
  if (score === 0) return { bg: "var(--neutral)", fg: "#fff" };
  if (score === -1) return { bg: "var(--neg-pale)", fg: "#000" };
  if (score >= -3) return { bg: "var(--neg-mid)", fg: "#000" };
  return { bg: "var(--neg-strong)", fg: "#fff" };
}

export function pctText(n: number | null | undefined, digits = 2) {
  if (n === null || n === undefined || Number.isNaN(n)) return "n/a";
  return `${n > 0 ? "+" : ""}${n.toFixed(digits)}%`;
}

export function changeColor(n: number | null | undefined) {
  if (!n) return "var(--text-2)";
  return n > 0 ? "var(--pos-mid)" : "var(--neg-mid)";
}

export function priceText(n: number | null | undefined) {
  if (n === null || n === undefined) return "n/a";
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function timeAgo(iso: string, now = Date.now()) {
  const m = Math.round((now - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function isSampleId(id: string) {
  return id.startsWith("fx-");
}

/** One colour per score, for tinted (not filled) score marks. Strength reads from the number itself. */
export function scoreHue(score: number): string {
  if (score >= 4) return "var(--pos-strong)";
  if (score >= 1) return "var(--pos-mid)";
  if (score === 0) return "var(--text-2)";
  if (score >= -3) return "var(--neg-mid)";
  return "var(--neg-mid)";
}
