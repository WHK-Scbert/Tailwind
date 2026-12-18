// Score marks shared by the landing page and the stock page: badge, diverging bar and dial.
// Every mark shows the signed number as text, never colour alone (spec 4.1, 10).
import { formatSigned, scoreAriaLabel, scoreHue, scoreLabel } from "@/lib/ui";

/** Horizontal bar that grows left (headwind) or right (tailwind) from a centre line. Decorative: pair it with the number. */
export function ScoreBar({ score, className = "" }: { score: number; className?: string }) {
  const w = (Math.min(5, Math.abs(score)) / 5) * 50;
  return (
    <span aria-hidden className={`relative block h-1.5 overflow-hidden rounded-full bg-white/[0.07] ${className}`}>
      <span className="absolute inset-y-0 left-1/2 w-px bg-white/25" />
      {score !== 0 && (
        <span
          className="absolute inset-y-0 rounded-full"
          style={{ width: `${w}%`, background: scoreHue(score), ...(score > 0 ? { left: "50%" } : { right: "50%" }) }}
        />
      )}
    </span>
  );
}

/** Label, diverging bar and signed number on one line. */
export function ScoreRow({ label, score, kind }: { label: string; score: number; kind?: string }) {
  return (
    <div className="flex items-center gap-3 text-xs" role="img" aria-label={scoreAriaLabel(kind ?? label, score)} title={scoreAriaLabel(kind ?? label, score)}>
      <span className="w-[4.5rem] shrink-0 truncate text-fg2">{label}</span>
      <ScoreBar score={score} className="min-w-0 flex-1" />
      <span className="num w-6 shrink-0 text-right font-semibold" style={{ color: scoreHue(score) }}>
        {formatSigned(score)}
      </span>
    </div>
  );
}

const polar = (cx: number, cy: number, r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy - r * Math.sin(a)] as const;
};
/** Arc on the upper half circle. Angles in degrees, 180 = far left, 0 = far right. */
function arc(cx: number, cy: number, r: number, from: number, to: number) {
  const [x0, y0] = polar(cx, cy, r, from);
  const [x1, y1] = polar(cx, cy, r, to);
  return `M${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 0 ${from > to ? 1 : 0} ${x1.toFixed(2)},${y1.toFixed(2)}`;
}

/**
 * Half-circle dial from −5 (left) to +5 (right). The coloured arc runs from the neutral point at the top
 * to the score. `value` may be fractional (an average); the number shown is `display` or the rounded value.
 */
export function ScoreDial({ value, kind, display, caption, size = 180 }: { value: number; kind: string; display?: string; caption?: string; size?: number }) {
  const v = Math.max(-5, Math.min(5, value));
  const rounded = Math.round(Math.abs(v)) * Math.sign(v) || 0;
  const hue = scoreHue(rounded);
  const W = 232;
  const cx = 116;
  const cy = 102;
  const r = 84;
  const angle = 90 - (v / 5) * 90;
  const [nx, ny] = polar(cx, cy, r, angle);
  const text = display ?? formatSigned(rounded);
  const label = caption ?? scoreLabel(rounded);
  return (
    <div className="shrink-0 text-center" style={{ width: size }} role="img" aria-label={`${kind} ${text}, ${label}`} title={`${kind} ${text}, ${label}`}>
      <div className="relative">
        <svg viewBox={`0 0 ${W} 108`} width="100%" aria-hidden className="block">
          <path d={arc(cx, cy, r, 180, 0)} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={10} strokeLinecap="round" />
          {[-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map((t) => {
            const a = 90 - (t / 5) * 90;
            const [x0, y0] = polar(cx, cy, r + 9, a);
            const [x1, y1] = polar(cx, cy, r + (t === 0 ? 15 : 12), a);
            return <line key={t} x1={x0} y1={y0} x2={x1} y2={y1} stroke="rgba(255,255,255,0.25)" strokeWidth={t === 0 ? 1.5 : 1} />;
          })}
          {Math.abs(v) > 0.02 && <path d={arc(cx, cy, r, 90, angle)} fill="none" stroke={hue} strokeWidth={10} strokeLinecap="round" style={{ filter: `drop-shadow(0 0 6px ${hue})` }} />}
          <circle cx={nx} cy={ny} r={7} fill="var(--bg)" stroke={hue} strokeWidth={3} />
        </svg>
        <div className="num absolute inset-x-0 bottom-0 font-semibold leading-none" style={{ color: hue, fontSize: size * 0.2 }}>
          {text}
        </div>
      </div>
      <div className="mt-2.5 text-[11px] font-medium uppercase tracking-[0.12em] text-fg2">{label}</div>
    </div>
  );
}
