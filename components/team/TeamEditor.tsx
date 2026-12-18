"use client";
// Team builder: pick how many agents to deploy and describe what each one goes and gets.
import { LIMITS, MODEL_LABELS, blankAgent, type AgentSpec, type ModelKey, type TeamSpec } from "@/lib/team/types";

const MODEL_KEYS = Object.keys(MODEL_LABELS) as ModelKey[];

function ModelSelect({ id, value, onChange, disabled }: { id: string; value: ModelKey; onChange: (m: ModelKey) => void; disabled: boolean }) {
  return (
    <select id={id} className="input w-full text-sm" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as ModelKey)}>
      {MODEL_KEYS.map((k) => (
        <option key={k} value={k}>
          {MODEL_LABELS[k]}
        </option>
      ))}
    </select>
  );
}

export function TeamEditor({ team, onChange, disabled }: { team: TeamSpec; onChange: (t: TeamSpec) => void; disabled: boolean }) {
  const locked = disabled || team.builtin === true;
  const set = (patch: Partial<TeamSpec>) => onChange({ ...team, ...patch });
  const setAgent = (id: string, patch: Partial<AgentSpec>) => set({ agents: team.agents.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  const setCount = (n: number) => {
    const count = Math.min(LIMITS.maxAgents, Math.max(1, n));
    if (count === team.agents.length) return;
    if (count < team.agents.length) return set({ agents: team.agents.slice(0, count) });
    const extra = Array.from({ length: count - team.agents.length }, (_, i) => blankAgent(team.agents.length + i + 1));
    set({ agents: [...team.agents, ...extra] });
  };

  return (
    <div className="space-y-4">
      {team.builtin && <p className="text-sm text-fg2">This is the ready-made team. Run it as it is, or duplicate it to change the agents.</p>}

      <div>
        <label className="block text-sm text-fg2" htmlFor="team-name">
          Team name
        </label>
        <input id="team-name" className="input mt-1 w-full" value={team.name} maxLength={LIMITS.nameChars} disabled={locked} onChange={(e) => set({ name: e.target.value })} />
      </div>

      <fieldset className="card p-4" disabled={locked}>
        <legend className="eyebrow float-left mb-2 w-full" style={{ color: "var(--accent)" }}>Lead agent</legend>
        <p className="clear-both text-xs text-fg2">Hands out the work, reads every report, sends agents back when data is missing, then writes the briefing.</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-sm text-fg2" htmlFor="ceo-name">
              Title
            </label>
            <input id="ceo-name" className="input mt-1 w-full" value={team.ceoName} maxLength={LIMITS.nameChars} onChange={(e) => set({ ceoName: e.target.value })} />
          </div>
          <div>
            <label className="block text-sm text-fg2" htmlFor="ceo-model">
              Model
            </label>
            <div className="mt-1">
              <ModelSelect id="ceo-model" value={team.ceoModel} disabled={locked} onChange={(m) => set({ ceoModel: m })} />
            </div>
          </div>
        </div>
        <label className="mt-3 block text-sm text-fg2" htmlFor="ceo-brief">
          Standing instructions
        </label>
        <textarea
          id="ceo-brief"
          className="input mt-1 w-full text-sm"
          rows={3}
          value={team.ceoBrief}
          maxLength={LIMITS.briefChars}
          placeholder="What the lead should care about and how the final briefing should read."
          onChange={(e) => set({ ceoBrief: e.target.value })}
        />
        <label className="mt-3 block text-sm text-fg2" htmlFor="follow-ups">
          Follow-up rounds: how many times the lead may send agents back for more
        </label>
        <select id="follow-ups" className="input mt-1 text-sm" value={team.maxFollowUps} onChange={(e) => set({ maxFollowUps: Number(e.target.value) })}>
          {Array.from({ length: LIMITS.maxFollowUps + 1 }, (_, i) => (
            <option key={i} value={i}>
              {i === 0 ? "None (one pass)" : i}
            </option>
          ))}
        </select>
      </fieldset>

      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium" id="agent-count-label">
            Agents to deploy
          </p>
          <p className="text-xs text-fg2">1 to {LIMITS.maxAgents}. More agents means more Claude cost per run.</p>
        </div>
        <div className="flex items-center gap-2" role="group" aria-labelledby="agent-count-label">
          <button type="button" className="btn" disabled={locked || team.agents.length <= 1} onClick={() => setCount(team.agents.length - 1)} aria-label="Remove last agent">
            −
          </button>
          <span className="num w-6 text-center text-lg" aria-live="polite">
            {team.agents.length}
          </span>
          <button type="button" className="btn" disabled={locked || team.agents.length >= LIMITS.maxAgents} onClick={() => setCount(team.agents.length + 1)} aria-label="Add an agent">
            +
          </button>
        </div>
      </div>

      <ol className="space-y-3">
        {team.agents.map((a, i) => (
          <li key={a.id} className="card p-4">
            <div className="flex items-center gap-2">
              <span className="num inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.07] text-xs text-fg2">{i + 1}</span>
              <input
                className="input w-full"
                value={a.name}
                maxLength={LIMITS.nameChars}
                disabled={locked}
                aria-label={`Agent ${i + 1} name`}
                onChange={(e) => setAgent(a.id, { name: e.target.value })}
              />
              <button
                type="button"
                className="btn"
                disabled={locked || team.agents.length <= 1}
                onClick={() => set({ agents: team.agents.filter((x) => x.id !== a.id) })}
                aria-label={`Remove ${a.name}`}
              >
                Remove
              </button>
            </div>
            <label className="mt-2 block text-sm text-fg2" htmlFor={`desc-${a.id}`}>
              What this agent goes and gets
            </label>
            <textarea
              id={`desc-${a.id}`}
              className="input mt-1 w-full text-sm"
              rows={3}
              value={a.description}
              maxLength={LIMITS.descriptionChars}
              disabled={locked}
              placeholder="e.g. Go get the news on this company from the last 7 days."
              onChange={(e) => setAgent(a.id, { description: e.target.value })}
            />
            <div className="mt-2 grid items-center gap-3 sm:grid-cols-2">
              <ModelSelect id={`model-${a.id}`} value={a.model} disabled={locked} onChange={(m) => setAgent(a.id, { model: m })} />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={a.webSearch} disabled={locked} onChange={(e) => setAgent(a.id, { webSearch: e.target.checked })} />
                Can search the web
              </label>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
