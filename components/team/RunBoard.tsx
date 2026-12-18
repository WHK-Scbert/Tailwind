"use client";
// Live view of a team run: the lead agent's plan and reviews, each agent's work, the briefing.
import { Markdown } from "@/components/Markdown";
import type { AgentRound, RunPhase, RunState, TeamSpec } from "@/lib/team/types";

const PHASE_TEXT: Record<RunPhase, string> = {
  idle: "",
  planning: "Lead agent is handing out assignments",
  working: "Agents are working",
  reviewing: "Lead agent is checking the reports",
  writing: "Lead agent is writing the briefing",
  done: "Finished",
  stopped: "Stopped",
  error: "Stopped with an error",
};

function StatusPill({ status }: { status: AgentRound["status"] | "idle" }) {
  const map = {
    idle: { text: "Waiting", color: "var(--text-2)" },
    queued: { text: "Queued", color: "var(--text-2)" },
    running: { text: "Working", color: "var(--accent)" },
    done: { text: "Reported", color: "var(--pos-mid)" },
    error: { text: "Failed", color: "var(--neg-mid)" },
  } as const;
  const s = map[status];
  return (
    <span className="pill" style={{ "--tone": s.color } as React.CSSProperties}>
      <span className={`h-1.5 w-1.5 rounded-full ${status === "running" ? "animate-pulse" : ""}`} style={{ background: s.color }} aria-hidden />
      {s.text}
    </span>
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function RoundView({ r, open }: { r: AgentRound; open: boolean }) {
  return (
    <details className="border-t border-hair pt-2" open={open}>
      <summary className="cursor-pointer text-sm">
        <span className="text-fg2">{r.round === 1 ? "Assignment" : `Follow-up ${r.round - 1}`}:</span> {r.command}
      </summary>
      {r.activity.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-fg2">
          {r.activity.map((a, i) => (
            <li key={i} className="truncate">
              {a}
            </li>
          ))}
        </ul>
      )}
      {r.status === "error" && (
        <p role="alert" className="mt-2 text-sm" style={{ color: "var(--neg-pale)" }}>
          {r.error}
        </p>
      )}
      {r.output && (
        <div className="mt-2 max-h-80 overflow-y-auto text-sm">
          <Markdown>{r.output}</Markdown>
        </div>
      )}
      {r.sources.length > 0 && (
        <p className="mt-2 text-xs text-fg2">
          Sources:{" "}
          {r.sources.map((s, i) => (
            <span key={s.url}>
              {i > 0 && ", "}
              <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" title={s.title}>
                {hostOf(s.url)}
              </a>
            </span>
          ))}
        </p>
      )}
    </details>
  );
}

/** Claude cost of a run: cents, or tenths of a cent while it is still under ten cents. */
const money = (usd: number) => `$${usd.toFixed(usd > 0 && usd < 0.1 ? 3 : 2)}`;

export function RunBoard({ run, team }: { run: RunState; team: TeamSpec }) {
  const busy = ["planning", "working", "reviewing", "writing"].includes(run.phase);
  const lastReview = run.reviews[run.reviews.length - 1];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm" role="status" aria-live="polite">
        <span className="flex items-center gap-2">
          {busy && <span className="h-2 w-2 animate-pulse rounded-full" style={{ background: "var(--accent)" }} aria-hidden />}
          {PHASE_TEXT[run.phase]}
          {run.phase === "working" && run.round > 1 ? ` (follow-up ${run.round - 1})` : ""}
        </span>
        {busy ? (
          <span className="num text-xs text-fg2">Estimated cost so far {money(run.costUsd)}</span>
        ) : (
          <span className="pill num">Run cost {money(run.costUsd)}</span>
        )}
      </div>

      {run.error && (
        <div role="alert" className="rounded-xl border p-4 text-sm" style={{ borderColor: "color-mix(in srgb, var(--neg-mid) 45%, transparent)", background: "color-mix(in srgb, var(--neg-mid) 7%, transparent)" }}>
          {run.error}
        </div>
      )}

      <section className="card p-5" aria-label="Lead agent">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold">{team.ceoName}</h3>
          <span className="eyebrow" style={{ color: "var(--accent)" }}>Lead agent</span>
        </div>
        {run.approach ? <p className="mt-2 text-sm">{run.approach}</p> : <p className="mt-2 text-sm text-fg2">{run.phase === "planning" ? "Reading the goal…" : "No plan was made."}</p>}
        {run.reviews.map((rev) => (
          <div key={rev.round} className="mt-3 border-t border-hair pt-3 text-sm">
            <p className="eyebrow">Review after {rev.round === 1 ? "first pass" : `follow-up ${rev.round - 1}`}</p>
            <p className="mt-1">{rev.summary}</p>
            <ul className="mt-2 space-y-1">
              {rev.items.map((it) => {
                const a = team.agents.find((x) => x.id === it.agentId);
                return (
                  <li key={it.agentId} className="flex gap-2">
                    <span style={{ color: it.followUp ? "var(--warn)" : "var(--pos-mid)" }} aria-hidden>
                      {it.followUp ? "↻" : "✓"}
                    </span>
                    <span>
                      <span className="font-medium">{a?.name ?? it.agentId}:</span>{" "}
                      {it.followUp ? <>sent back. {it.gaps}</> : <span className="text-fg2">{it.gaps || "enough for this goal."}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>

      <div className="grid gap-3 xl:grid-cols-2">
        {team.agents.map((a) => {
          const rounds = run.rounds[a.id] ?? [];
          const current = rounds[rounds.length - 1];
          const sentBack = lastReview?.items.find((it) => it.agentId === a.id)?.followUp;
          return (
            <section key={a.id} className="card p-5" aria-label={a.name}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">{a.name}</h3>
                <StatusPill status={current?.status ?? "idle"} />
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-fg2">{a.description}</p>
              <div className="mt-3 space-y-2">
                {rounds.map((r, i) => (
                  <RoundView key={r.round} r={r} open={i === rounds.length - 1} />
                ))}
                {rounds.length === 0 && <p className="text-sm text-fg2">{sentBack ? "Waiting for the follow-up." : "Waiting for an assignment."}</p>}
              </div>
            </section>
          );
        })}
      </div>

      {(run.report || run.phase === "writing") && (
        <section className="card p-5" aria-label="Briefing">
          <h3 className="eyebrow">Briefing from {team.ceoName}</h3>
          <div className="mt-3">{run.report ? <Markdown>{run.report}</Markdown> : <p className="text-sm text-fg2">Writing…</p>}</div>
        </section>
      )}
    </div>
  );
}
