"use client";
// Drives one team run from the browser: the lead agent plans, agents work in parallel,
// the lead reviews and sends agents back for more, then writes the briefing.
// Each step is its own request, so no single request runs for long.
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { newId, type AgentRound, type Review, type RunState, type Source, type StreamEvent, type TeamSpec } from "@/lib/team/types";

interface ApiFailure {
  error: string;
  kind?: string;
  needsConfirmation?: boolean;
}

class RunError extends Error {
  constructor(
    message: string,
    public kind?: string,
  ) {
    super(message);
  }
}

class StoppedError extends Error {}

type Assignment = { agentId: string; command: string };

// The run lives outside React, in this module: it keeps going, and stays on screen,
// when the user opens another page of the app and comes back. A full reload still ends it.
const abortRef: { current: AbortController | null } = { current: null };
const confirmedRef = { current: false };
const passwordRef = { current: "" };
const latest: { current: RunState | null } = { current: null };
const finishedRef: { current: ((run: RunState) => void) | null } = { current: null };
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
const setRun = (r: RunState | null) => {
  latest.current = r;
  listeners.forEach((fn) => fn());
};

/** The password typed for the last run in this visit, so coming back to the page does not ask again. Memory only. */
export const lastTeamPassword = () => passwordRef.current;

export function useTeamRun(onFinished: (run: RunState) => void) {
  const run = useSyncExternalStore(subscribe, () => latest.current, () => null);
  // A run started before the page was left reports to whichever workspace is on screen when it ends.
  useEffect(() => {
    finishedRef.current = onFinished;
  }, [onFinished]);

  const update = useCallback((fn: (r: RunState) => RunState) => {
    // Applied to the ref straight away, not inside setRun: React runs a state updater later,
    // and the finished run is read from the ref to be saved as soon as the last update is made.
    if (!latest.current) return;
    latest.current = fn(latest.current);
    setRun(latest.current);
  }, []);

  /** POST with the budget confirmation step: past the monthly cap the server asks first. */
  const post = useCallback(async (url: string, body: Record<string, unknown>): Promise<Response> => {
    const signal = abortRef.current?.signal;
    const send = () =>
      fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...(passwordRef.current ? { "x-team-password": passwordRef.current } : {}) }, body: JSON.stringify({ ...body, confirm: confirmedRef.current }), signal });
    let res: Response;
    try {
      res = await send();
      if (res.status === 402 && !confirmedRef.current) {
        const j = (await res.json().catch(() => ({}))) as ApiFailure;
        if (!window.confirm(`${j.error ?? "This month's Claude budget is used up."}\n\nRun anyway?`)) throw new StoppedError();
        confirmedRef.current = true;
        res = await send();
      }
    } catch (e) {
      if (e instanceof StoppedError || signal?.aborted) throw new StoppedError();
      throw new RunError("Could not reach the server. Check your connection and run again.", "network");
    }
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as ApiFailure;
      throw new RunError(j.error ?? `Request failed (${res.status}).`, j.kind);
    }
    return res;
  }, []);

  const readStream = useCallback(async (res: Response, onEvent: (e: StreamEvent) => void) => {
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = "";
    let finished = false;
    const handle = (line: string) => {
      if (!line.trim()) return;
      const ev = JSON.parse(line) as StreamEvent;
      if (ev.type === "error") throw new RunError(ev.error, ev.kind);
      if (ev.type === "done") finished = true;
      onEvent(ev);
    };
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        lines.forEach(handle);
      }
      handle(buf);
    } catch (e) {
      if (abortRef.current?.signal.aborted) throw new StoppedError();
      if (e instanceof RunError) throw e;
      throw new RunError("The connection dropped before the agent finished.", "network");
    }
    if (!finished) throw new RunError("The server stopped before the agent finished. It may have hit the time limit; try a narrower assignment.", "timeout");
  }, []);

  const patchRound = useCallback(
    (agentId: string, round: number, fn: (r: AgentRound) => AgentRound) =>
      update((r) => ({ ...r, rounds: { ...r.rounds, [agentId]: (r.rounds[agentId] ?? []).map((x) => (x.round === round ? fn(x) : x)) } })),
    [update],
  );

  const runAgent = useCallback(
    async (team: TeamSpec, goal: string, a: Assignment, round: number) => {
      const previous = (latest.current?.rounds[a.agentId] ?? []).filter((r) => r.round < round && r.status === "done").map((r) => ({ command: r.command, output: r.output }));
      patchRound(a.agentId, round, (r) => ({ ...r, status: "running" }));
      try {
        const res = await post("/api/team/agent", { team, goal, agentId: a.agentId, command: a.command, previous });
        let cost = 0;
        await readStream(res, (ev) => {
          if (ev.type === "text") patchRound(a.agentId, round, (r) => ({ ...r, output: r.output + ev.delta }));
          else if (ev.type === "activity") patchRound(a.agentId, round, (r) => ({ ...r, activity: [...r.activity, ev.label].slice(-12) }));
          else if (ev.type === "done") {
            cost = ev.costUsd;
            const sources: Source[] = ev.sources;
            patchRound(a.agentId, round, (r) => ({ ...r, output: ev.text, sources, status: "done" }));
          }
        });
        update((r) => ({ ...r, costUsd: r.costUsd + cost }));
      } catch (e) {
        if (e instanceof StoppedError) throw e;
        patchRound(a.agentId, round, (r) => ({ ...r, status: "error", error: (e as Error).message }));
      }
    },
    [patchRound, post, readStream, update],
  );

  const start = useCallback(
    async (team: TeamSpec, goal: string, password = "") => {
      passwordRef.current = password;
      abortRef.current?.abort();
      abortRef.current = new AbortController();
      confirmedRef.current = false;
      const initial: RunState = {
        id: newId("run"),
        teamId: team.id,
        teamName: team.name,
        team,
        goal,
        startedAt: new Date().toISOString(),
        phase: "planning",
        round: 1,
        approach: "",
        rounds: {},
        reviews: [],
        report: "",
        costUsd: 0,
      };
      latest.current = initial;
      setRun(initial);

      const reportsBody = () =>
        Object.fromEntries(
          Object.entries(latest.current?.rounds ?? {}).map(([id, rounds]) => [
            id,
            rounds.filter((r) => r.status === "done" || r.status === "error").map((r) => ({ command: r.command, output: r.status === "error" ? (r.error ?? "failed") : r.output, failed: r.status === "error" })),
          ]),
        );

      try {
        const planRes = await post("/api/team/plan", { team, goal });
        const plan = (await planRes.json()) as { approach: string; assignments: Assignment[]; costUsd: number };
        update((r) => ({ ...r, approach: plan.approach, costUsd: r.costUsd + plan.costUsd }));

        let assignments = plan.assignments;
        for (let round = 1; ; round++) {
          update((r) => {
            const rounds = { ...r.rounds };
            for (const a of assignments) {
              rounds[a.agentId] = [...(rounds[a.agentId] ?? []), { round, command: a.command, output: "", sources: [], activity: [], status: "queued" }];
            }
            return { ...r, phase: "working", round, rounds };
          });
          await Promise.all(assignments.map((a) => runAgent(team, goal, a, round)));

          const all = Object.values(latest.current?.rounds ?? {}).flat();
          if (!all.some((r) => r.status === "done")) throw new RunError(all.find((r) => r.error)?.error ?? "Every agent failed.");
          if (round > team.maxFollowUps) break;

          update((r) => ({ ...r, phase: "reviewing" }));
          const revRes = await post("/api/team/review", { team, goal, round, reports: reportsBody() });
          const rev = (await revRes.json()) as { review: Review; costUsd: number };
          update((r) => ({ ...r, reviews: [...r.reviews, rev.review], costUsd: r.costUsd + rev.costUsd }));
          assignments = rev.review.items.filter((it) => it.followUp).map((it) => ({ agentId: it.agentId, command: it.followUp! }));
          if (assignments.length === 0) break;
        }

        update((r) => ({ ...r, phase: "writing" }));
        const repRes = await post("/api/team/report", { team, goal, reports: reportsBody() });
        let cost = 0;
        await readStream(repRes, (ev) => {
          if (ev.type === "text") update((r) => ({ ...r, report: r.report + ev.delta }));
          else if (ev.type === "done") {
            cost = ev.costUsd;
            update((r) => ({ ...r, report: ev.text }));
          }
        });
        update((r) => ({ ...r, phase: "done", costUsd: r.costUsd + cost }));
        if (latest.current) finishedRef.current?.(latest.current);
      } catch (e) {
        const stopped = e instanceof StoppedError;
        update((r) => ({
          ...r,
          phase: stopped ? "stopped" : "error",
          error: stopped ? undefined : (e as Error).message,
          rounds: Object.fromEntries(
            Object.entries(r.rounds).map(([id, rs]) => [id, rs.map((x) => (x.status === "running" || x.status === "queued" ? { ...x, status: "error" as const, error: "Stopped before it finished." } : x))]),
          ),
        }));
      }
    },
    [post, readStream, runAgent, update],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);
  const show = useCallback((r: RunState | null) => setRun(r), []);

  const busy = run ? ["planning", "working", "reviewing", "writing"].includes(run.phase) : false;
  return { run, busy, start, stop, show };
}
