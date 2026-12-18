"use client";
// Agent team workspace. Teams and past runs are kept in this browser (localStorage),
// so they survive server restarts and redeploys.
import { useCallback, useEffect, useMemo, useState } from "react";
import { DEFAULT_TEAM, GOAL_EXAMPLES, LIMITS, blankAgent, newId, sanitizeTeam, type RunState, type TeamSpec } from "@/lib/team/types";
import { RunBoard } from "./RunBoard";
import { TeamEditor } from "./TeamEditor";
import { useTeamRun } from "./useTeamRun";

const TEAMS_KEY = "market-pulse.teams.v1";
const RUNS_KEY = "market-pulse.team-runs.v1";
const SELECTED_KEY = "market-pulse.team-selected.v1";
const KEEP_RUNS = 8;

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

export function Workspace({ claudeConfigured, initialGoal }: { claudeConfigured: boolean; initialGoal: string }) {
  const [custom, setCustom] = useState<TeamSpec[]>([]);
  const [selectedId, setSelectedId] = useState(DEFAULT_TEAM.id);
  const [history, setHistory] = useState<RunState[]>([]);
  const [goal, setGoal] = useState(initialGoal);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const teams = load<unknown[]>(TEAMS_KEY, [])
      .map(sanitizeTeam)
      .filter((t): t is TeamSpec => t !== null)
      .map((t) => ({ ...t, builtin: false }));
    const saved = load<string>(SELECTED_KEY, DEFAULT_TEAM.id);
    setCustom(teams);
    setHistory(load<RunState[]>(RUNS_KEY, []).filter((r) => r && r.team && Array.isArray(r.team.agents)));
    setSelectedId(teams.some((t) => t.id === saved) ? saved : DEFAULT_TEAM.id);
    setReady(true);
  }, []);

  const teams = useMemo(() => [DEFAULT_TEAM, ...custom], [custom]);
  const team = teams.find((t) => t.id === selectedId) ?? DEFAULT_TEAM;

  const persistTeams = (next: TeamSpec[]) => {
    setCustom(next);
    save(TEAMS_KEY, next);
  };
  const select = (id: string) => {
    setSelectedId(id);
    save(SELECTED_KEY, id);
  };

  const onFinished = useCallback((r: RunState) => {
    setHistory((prev) => {
      const next = [r, ...prev.filter((x) => x.id !== r.id)].slice(0, KEEP_RUNS);
      save(RUNS_KEY, next);
      return next;
    });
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
  const canRun = claudeConfigured && !busy && goal.trim().length > 0 && missing === 0;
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
        <p className="mt-3 text-xs text-fg2">Your teams and past runs are saved in this browser only.</p>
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
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {busy ? (
              <button type="button" className="btn" onClick={stop}>
                Stop
              </button>
            ) : (
              <button type="button" className="btn btn-primary" disabled={!canRun} onClick={() => start(team, goal.trim())}>
                Deploy {team.agents.length} agent{team.agents.length === 1 ? "" : "s"}
              </button>
            )}
            <span className="text-xs text-fg2">
              {!claudeConfigured
                ? "Add ANTHROPIC_API_KEY to run a team."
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
