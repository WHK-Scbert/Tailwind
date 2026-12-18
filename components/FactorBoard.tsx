"use client";
import { useState } from "react";
import type { BriefView } from "@/lib/queries";
import { formatSigned, scoreAriaLabel, scoreHue, scoreLabel } from "@/lib/ui";
import { ConfidenceDot } from "./ConfidenceDot";
import { SourceLink } from "./DriverList";
import { ScoreBar } from "./Score";

/** Every factor as a tile with its score. Selecting a tile shows the rationale and its sources underneath. */
export function FactorBoard({ brief }: { brief: BriefView }) {
  const [openId, setOpenId] = useState<number | null>(null);
  const open = brief.factors.find((f) => f.factorId === openId) ?? null;
  return (
    <div>
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {brief.factors.map((f, i) => {
          const hue = scoreHue(f.score);
          const on = f.factorId === openId;
          const delta = f.changeVsYesterday;
          return (
            <li key={f.factorId} className="rise" style={{ "--i": i } as React.CSSProperties}>
              <button
                type="button"
                aria-expanded={on}
                aria-controls="factor-detail"
                aria-label={`${f.name}: ${scoreAriaLabel("factor", f.score)}. Show rationale`}
                onClick={() => setOpenId(on ? null : f.factorId)}
                className="card card-hover block w-full cursor-pointer p-3.5 text-left"
                style={on ? { borderColor: `color-mix(in srgb, ${hue} 70%, transparent)` } : undefined}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="truncate text-[13px] text-fg2">{f.name}</span>
                  {delta !== null && delta !== 0 && (
                    <span className="num shrink-0 text-[11px]" style={{ color: scoreHue(delta) }} title="Change vs previous brief">
                      {delta > 0 ? "▲" : "▼"} {Math.abs(delta)}
                    </span>
                  )}
                </span>
                <span className="num mt-1.5 block text-2xl font-semibold leading-none" style={{ color: hue }}>
                  {formatSigned(f.score)}
                </span>
                <ScoreBar score={f.score} className="mt-3" />
              </button>
            </li>
          );
        })}
      </ul>
      <div id="factor-detail" aria-live="polite">
        {open ? (
          <div className="card rise mt-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-medium">
                {open.name}{" "}
                <span className="num" style={{ color: scoreHue(open.score) }}>
                  {formatSigned(open.score)}
                </span>{" "}
                <span className="text-sm font-normal text-fg2">· {scoreLabel(open.score)}</span>
              </p>
              <div className="flex items-center gap-4">
                <ConfidenceDot level={open.confidence} />
                <button type="button" className="btn btn-ghost px-2 py-1 text-xs" onClick={() => setOpenId(null)}>
                  Close
                </button>
              </div>
            </div>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-fg2">{open.rationale}</p>
            {open.changeVsYesterday !== null && (
              <p className="mt-2 text-xs text-fg3">
                Change vs previous brief: <span className="num">{open.changeVsYesterday === 0 ? "unchanged" : formatSigned(open.changeVsYesterday)}</span>
              </p>
            )}
            {open.sourceIds.length > 0 ? (
              <div className="mt-3">
                <p className="eyebrow">Sources</p>
                <ul className="mt-1.5 space-y-1">
                  {open.sourceIds.map((sid) => (
                    <li key={sid}>
                      <SourceLink id={sid} brief={brief} />
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="mt-2 text-xs text-fg3">No news moved this factor in the latest brief.</p>
            )}
          </div>
        ) : (
          <p className="mt-2 text-xs text-fg3">Select a factor to see why it scored that way and which headlines moved it.</p>
        )}
      </div>
    </div>
  );
}
