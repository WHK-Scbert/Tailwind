import { formatSigned, scoreAriaLabel, scoreTone } from "@/lib/ui";

const SIZES = {
  sm: "min-w-7 h-6 px-1.5 text-xs",
  md: "min-w-9 h-8 px-2 text-sm",
  lg: "min-w-14 h-12 px-3 text-2xl font-semibold",
};

/** Signed number + colour, never colour alone (spec 4.1, 10). */
export function ScoreBadge({ score, kind = "Outlook", size = "md" }: { score: number; kind?: string; size?: keyof typeof SIZES }) {
  const t = scoreTone(score);
  return (
    <span
      role="img"
      aria-label={scoreAriaLabel(kind, score)}
      title={scoreAriaLabel(kind, score)}
      className={`num inline-flex items-center justify-center rounded-full ${SIZES[size]}`}
      style={{ background: t.bg, color: t.fg }}
    >
      {formatSigned(score)}
    </span>
  );
}

export function SubScoreChip({ label, score }: { label: string; score: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-fg2">
      {label}
      <ScoreBadge score={score} kind={label} size="sm" />
    </span>
  );
}
