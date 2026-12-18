import { formatSigned, scoreAriaLabel, scoreHue } from "@/lib/ui";

const SIZES = {
  sm: "min-w-7 h-6 px-1.5 text-xs rounded-md",
  md: "min-w-9 h-8 px-2 text-sm rounded-lg",
  lg: "min-w-[3.25rem] h-12 px-3 text-2xl rounded-xl",
};

/** Signed number + colour, never colour alone (spec 4.1, 10). */
export function ScoreBadge({ score, kind = "Outlook", size = "md" }: { score: number; kind?: string; size?: keyof typeof SIZES }) {
  const hue = scoreHue(score);
  const strength = 10 + Math.min(5, Math.abs(score)) * 4;
  return (
    <span
      role="img"
      aria-label={scoreAriaLabel(kind, score)}
      title={scoreAriaLabel(kind, score)}
      className={`num inline-flex shrink-0 items-center justify-center font-semibold ${SIZES[size]}`}
      style={{
        color: hue,
        background: `color-mix(in srgb, ${hue} ${strength}%, transparent)`,
        boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${hue} ${strength + 18}%, transparent)`,
      }}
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
