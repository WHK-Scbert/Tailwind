"use client";
// Agent team workspace. Teams and past runs are kept in the database when the server has a
// lasting one (/api/team/store), so they follow you to any browser. This browser's
// localStorage holds a copy for a fast first paint, and is the only store otherwise.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_TEAM, GOAL_EXAMPLES, LIMITS, blankAgent, newId, sanitizeTeam, type RunState, type TeamSpec } from "@/lib/team/types";
import { RunBoard } from "./RunBoard";
import { TeamEditor } from "./TeamEditor";
import { lastTeamPassword, useTeamRun } from "./useTeamRun";

const TEAMS_KEY = "market-pulse.teams.v1";
const RUNS_KEY = "market-pulse.team-runs.v1";
const SELECTED_KEY = "market-pulse.team-selected.v1";
const SYNCED_KEY = "market-pulse.team-synced.v1";
const KEEP_RUNS = 8;
/** With the database behind it, the list can be longer than localStorage comfortably holds. */
const KEEP_RUNS_REMOTE = 30;
const STORE_URL = "/api/team/store";

const usableRun = (r: RunState) => Boolean(r && r.team && Array.isArray(r.team.agents));

async function putDoc(kind: "team" | "run", doc: TeamSpec | RunState) {
  const res = await fetch(STORE_URL, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, doc }) });
  if (!res.ok) throw new Error(`Saving the ${kind} failed (${res.status}).`);
}

async function deleteDoc(kind: "team" | "run", id: string) {
  const res = await fetch(`${STORE_URL}?kind=${kind}&id=${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`Deleting the ${kind} failed (${res.status}).`);
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the workspace still works for this visit */
  }
}

export function Workspace({ claudeConfigured, initialGoal, lock = "open" }: { claudeConfigured: boolean; initialGoal: string; lock?: "open" | "password" | "unset" }) {
  const [password, setPassword] = useState(lastTeamPassword);
  const [custom, setCustom] = useState<TeamSpec[]>([]);
  const [selectedId, setSelectedId] = useState(DEFAULT_TEAM.id);
  const [history, setHistory] = useState<RunState[]>([]);
  const [goal, setGoal] = useState(initialGoal);
  const [ready, setReady] = useState(false);
  /** True once the server has said it keeps teams and runs. */
  const [remote, setRemote] = useState(false);
  const remoteRef = useRef(false);
  const [saveError, setSaveError] = useState("");
  /** Team edits waiting to be sent: typing in the editor saves once it pauses, not on every key. */
  const pending = useRef(new Map<string, { team: TeamSpec; timer: ReturnType<typeof setTimeout> }>());

  const sendTeam = useCallback((t: TeamSpec) => {
    putDoc("team", t).then(
      () => setSaveError(""),
      (e: Error) => setSaveError(e.message),
    );
  }, []);
  const queueTeam = useCallback(
    (t: TeamSpec) => {
      const waiting = pending.current.get(t.id);
      if (waiting) clearTimeout(waiting.timer);
      const timer = setTimeout(() => {
        pending.current.delete(t.id);
        sendTeam(t);
      }, 700);
      pending.current.set(t.id, { team: t, timer });
    },
    [sendTeam],
  );

  useEffect(() => {
    let cancelled = false;
    const clean = (list: unknown[]) =>
      list
        .map(sanitizeTeam)
        .filter((t): t is TeamSpec => t !== null)
        .map((t) => ({ ...t, builtin: false }));
    let teams = clean(load<unknown[]>(TEAMS_KEY, []));
    let runs = load<RunState[]>(RUNS_KEY, []).filter(usableRun);
    const saved = load<string>(SELECTED_KEY, DEFAULT_TEAM.id);
    const apply = () => {
      setCustom(teams);
      setHistory(runs);
      setSelectedId(teams.some((t) => t.id === saved) ? saved : DEFAULT_TEAM.id);
    };
    apply();

    (async () => {
      try {
        const res = await fetch(STORE_URL, { signal: AbortSignal.timeout(8000) });
        if (!res.ok) return;
        const store = (await res.json()) as { durable: boolean; teams: unknown[]; runs: RunState[] };
        if (!store.durable || cancelled) return;
        let serverTeams = clean(store.teams);
        let serverRuns = store.runs.filter(usableRun);
        // First contact from this browser: carry over what it already holds. After that the
        // database wins, so a team deleted elsewhere does not come back from here.
        if (!load<boolean>(SYNCED_KEY, false)) {
          const newTeams = teams.filter((t) => !serverTeams.some((s) => s.id === t.id));
          const newRuns = runs.filter((r) => !serverRuns.some((s) => s.id === r.id));
          await Promise.all([...newTeams.map((t) => putDoc("team", t)), ...newRuns.map((r) => putDoc("run", r))]);
          serverTeams = [...serverTeams, ...newTeams];
          serverRuns = [...serverRuns, ...newRuns].sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt))).slice(0, KEEP_RUNS_REMOTE);
          save(SYNCED_KEY, true);
        }
        if (cancelled) return;
        teams = serverTeams;
        runs = serverRuns;
        save(TEAMS_KEY, teams);
        save(RUNS_KEY, runs.slice(0, KEEP_RUNS));
        remoteRef.current = true;
        setRemote(true);
        apply();
      } catch {
        // Offline or the database is unreachable: carry on with this browser's copy.
      } finally {
        if (!cancelled) setReady(true);
      }
    })();

    const waiting = pending.current;
    const flush = () => {
      for (const { team: t, timer } of waiting.values()) {
        clearTimeout(timer);
        // keepalive lets the request finish while the page is closing.
        void fetch(STORE_URL, { method: "PUT", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "team", doc: t }) }).catch(() => {});
      }
      waiting.clear();
    };
    window.addEventListener("pagehide", flush);
    return () => {
      cancelled = true;
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  const teams = useMemo(() => [DEFAULT_TEAM, ...custom], [custom]);
  const team = teams.find((t) => t.id === selectedId) ?? DEFAULT_TEAM;

  const persistTeams = (next: TeamSpec[]) => {
    if (remoteRef.current) {
      for (const t of next) if (custom.find((c) => c.id === t.id) !== t) queueTeam(t);
      for (const c of custom) {
        if (next.some((t) => t.id === c.id)) continue;
        const waiting = pending.current.get(c.id);
        if (waiting) clearTimeout(waiting.timer);
        pending.current.delete(c.id);
        deleteDoc("team", c.id).then(
          () => setSaveError(""),
          (e: Error) => setSaveError(e.message),
        );
      }
    }
    setCustom(next);
    save(TEAMS_KEY, next);
  };
  const select = (id: string) => {
    setSelectedId(id);
    save(SELECTED_KEY, id);
  };

  const onFinished = useCallback((r: RunState) => {
    if (remoteRef.current) {
      putDoc("run", r).then(
        () => setSaveError(""),
        (e: Error) => setSaveError(e.message),
      );
    }
    // Saved here, not inside the state update: a run can finish while this page is not on screen.
    save(RUNS_KEY, [r, ...load<RunState[]>(RUNS_KEY, []).filter((x) => x.id !== r.id)].slice(0, KEEP_RUNS));
    setHistory((prev) => [r, ...prev.filter((x) => x.id !== r.id)].slice(0, remoteRef.current ? KEEP_RUNS_REMOTE : KEEP_RUNS));
  }, []);
  const { run, busy, start, stop, show } = useTeamRun(onFinished);

  const addTeam = (t: TeamSpec) => {
    persistTeams([...custom, t]);
    select(t.id);
  };
  const newTeam = () =>
    addTeam({
      id: newId("team"),
      name: "My team",
      ceoName: "Lead agent",
      ceoBrief: "",
      ceoModel: "opus",
      maxFollowUps: 1,
      agents: [
        { ...blankAgent(1), description: "Go get the news." },
        { ...blankAgent(2), description: "Go get job data." },
      ],
    });
  const duplicate = () =>
    addTeam({ ...team, id: newId("team"), name: `${team.name} (copy)`.slice(0, LIMITS.nameChars), builtin: false, agents: team.agents.map((a) => ({ ...a, id: newId("agent") })) });
  const remove = () => {
    if (team.builtin || !window.confirm(`Delete the team "${team.name}"? This cannot be undone.`)) return;
    persistTeams(custom.filter((t) => t.id !== team.id));
    select(DEFAULT_TEAM.id);
  };

  const missing = team.agents.filter((a) => !a.description.trim()).length;
  const canRun = claudeConfigured && !busy && goal.trim().length > 0 && missing === 0 && lock !== "unset" && (lock === "open" || password.length > 0);
  const boardTeam = run?.team ?? team;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <section aria-label="Team builder">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <label className="eyebrow block" htmlFor="team-select">
              Team
            </label>
            <select id="team-select" className="input mt-1 w-full" value={team.id} disabled={busy || !ready} onChange={(e) => select(e.target.value)}>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.builtin ? " (ready-made)" : ""}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="btn" onClick={newTeam} disabled={busy || !ready}>
            New team
          </button>
          <button type="button" className="btn" onClick={duplicate} disabled={busy || !ready}>
            Duplicate
          </button>
          {!team.builtin && (
            <button type="button" className="btn" onClick={remove} disabled={busy}>
              Delete
            </button>
          )}
        </div>
        <div className="mt-4">
          <TeamEditor team={team} disabled={busy} onChange={(t) => persistTeams(custom.map((x) => (x.id === t.id ? t : x)))} />
        </div>
        <p className="mt-3 text-xs text-fg2">
          {remote ? "Your teams and past runs are saved in the database, so they are here in any browser." : "Your teams and past runs are saved in this browser only."}
        </p>
        {saveError && (
          <p role="alert" className="mt-1 text-xs" style={{ color: "var(--warn)" }}>
            {saveError} This browser still has a copy.
          </p>
        )}
      </section>

      <section aria-label="Run" className="min-w-0">
        <div className="card relative overflow-hidden p-5 sm:p-6">
          <label className="eyebrow block" htmlFor="goal">
            Goal for {team.name}
          </label>
          <textarea
            id="goal"
            className="input mt-3 w-full text-[17px] leading-relaxed"
            rows={3}
            value={goal}
            maxLength={LIMITS.goalChars}
            disabled={busy}
            placeholder="What should the team find out?"
            onChange={(e) => setGoal(e.target.value)}
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {GOAL_EXAMPLES.map((g) => (
              <button key={g} type="button" className="pill cursor-pointer text-left hover:text-fg" style={{ whiteSpace: "normal", padding: "4px 12px" }} disabled={busy} onClick={() => setGoal(g)}>
                {g}
              </button>
            ))}
          </div>
          {lock === "password" && (
            <label className="mt-5 block max-w-xs">
              <span className="text-xs text-fg2">Agent team password</span>
              <input
                className="input mt-1 block w-full"
                type="password"
                autoComplete="off"
                value={password}
                disabled={busy}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && canRun && start(team, goal.trim(), password)}
              />
            </label>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {busy ? (
              <button type="button" className="btn" onClick={stop}>
                Stop
              </button>
            ) : (
              <button type="button" className="btn btn-primary" disabled={!canRun} onClick={() => start(team, goal.trim(), password)}>
                Deploy {team.agents.length} agent{team.agents.length === 1 ? "" : "s"}
              </button>
            )}
            <span className="text-xs text-fg2">
              {!claudeConfigured
                ? "Add ANTHROPIC_API_KEY to run a team."
                : lock === "unset"
                  ? "Runs are locked: set TEAM_PASSWORD in this deployment's environment variables, then redeploy."
                  : lock === "password" && !password
                    ? "Type the agent team password to deploy."
                    : missing > 0
                  ? `${missing} agent${missing === 1 ? " has" : "s have"} no description yet.`
                  : `Up to ${team.maxFollowUps} follow-up round${team.maxFollowUps === 1 ? "" : "s"}. A run usually takes a few minutes and uses your Claude budget.`}
            </span>
          </div>
        </div>

        <div className="mt-4">
          {run ? (
            <RunBoard run={run} team={boardTeam} />
          ) : (
            <div>
              <p className="eyebrow mb-3">How a run works</p>
              <ol className="grid gap-3 sm:grid-cols-2">
                {[
                  ["Assign", "The lead agent reads your goal and gives each agent an assignment."],
                  ["Research", "The agents work at the same time and report back."],
                  ["Review", "The lead checks each report. Where data is missing, it sends that agent back with a new instruction."],
                  ["Brief", "When the lead has enough, it writes one briefing."],
                ].map(([title, text], i) => (
                  <li key={title} className="card p-5">
                    <span aria-hidden className="num text-xs text-fg3">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <p className="serif mt-1 text-2xl">{title}</p>
                    <p className="mt-1.5 text-sm leading-relaxed text-fg2">{text}</p>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>

        {history.length > 0 && !busy && (
          <div className="mt-6">
            <h2 className="eyebrow">Past runs</h2>
            <ul className="card mt-3 divide-y divide-[var(--hairline)] px-5">
              {history.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <button type="button" className="min-w-0 truncate text-left hover:underline" onClick={() => show(h)}>
                    {h.goal}
                  </button>
                  <span className="shrink-0 text-xs text-fg2">
                    {h.teamName} · {new Date(h.startedAt).toLocaleDateString()}
                    {typeof h.costUsd === "number" && <span className="num"> · ${h.costUsd.toFixed(2)}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
