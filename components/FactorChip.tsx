"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { BriefView, FactorScoreView } from "@/lib/queries";
import { formatSigned, scoreAriaLabel, scoreTone } from "@/lib/ui";
import { ConfidenceDot } from "./ConfidenceDot";
import { SourceLink } from "./DriverList";

/** Factor chip; click (or Enter) opens a popover with the rationale and its source items. */
export function FactorChip({ factor, brief }: { factor: FactorScoreView; brief: BriefView }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const t = scoreTone(factor.score);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const delta = factor.changeVsYesterday;
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`${factor.name}: ${scoreAriaLabel("factor", factor.score)}. Show rationale`}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-2 rounded-full border border-line bg-raised py-1 pl-3 pr-1 text-sm hover:border-accent"
      >
        {factor.name}
        <span className="num inline-flex h-6 min-w-7 items-center justify-center rounded-full px-1.5 text-xs" style={{ background: t.bg, color: t.fg }}>
          {formatSigned(factor.score)}
        </span>
      </button>
      {open && (
        <div id={id} role="dialog" aria-label={`${factor.name} rationale`} className="card absolute left-0 z-20 mt-2 w-80 p-3 text-sm shadow-xl">
          <div className="flex items-center justify-between">
            <span className="font-medium">{factor.name}</span>
            <ConfidenceDot level={factor.confidence} />
          </div>
          <p className="mt-2 text-fg2">{factor.rationale}</p>
          {delta !== null && (
            <p className="mt-2 text-xs text-fg2">
              Change vs previous brief: <span className="num">{delta === 0 ? "unchanged" : formatSigned(delta)}</span>
            </p>
          )}
          {factor.sourceIds.length > 0 ? (
            <div className="mt-2">
              <p className="text-xs uppercase tracking-wide text-fg2">Sources</p>
              <ul className="mt-1 space-y-1">
                {factor.sourceIds.map((sid) => (
                  <li key={sid}>
                    <SourceLink id={sid} brief={brief} />
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-2 text-xs text-fg2">No news moved this factor in the latest brief.</p>
          )}
        </div>
      )}
    </div>
  );
}
