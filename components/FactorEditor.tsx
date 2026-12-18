"use client";
import { useState } from "react";
import { api, ErrorState, type ApiErr } from "./States";

interface F {
  id: number;
  name: string;
  description: string | null;
  active: boolean;
}

export function FactorEditor({ initial }: { initial: F[] }) {
  const [list, setList] = useState(initial);
  const [name, setName] = useState("");
  const [err, setErr] = useState<ApiErr | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const post = async (body: object) => {
    setErr(null);
    const r = await api<{ factors: F[] }>("/api/factors", { method: "POST", body: JSON.stringify(body) });
    if (r.ok) setList(r.data.factors);
    else setErr(r.err);
    return r.ok;
  };
  return (
    <section className="card p-5" aria-labelledby="factors-edit-h">
      <h2 id="factors-edit-h" className="text-xs font-semibold uppercase tracking-widest text-fg2">
        Factor list
      </h2>
      <p className="mt-1 text-sm text-fg2">Changes apply from the next market brief. Removing a factor hides it and keeps its history.</p>
      {err && (
        <div className="mt-2">
          <ErrorState err={err} />
        </div>
      )}
      <ul className="mt-3 divide-y divide-[var(--border)]">
        {list.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2" style={{ opacity: f.active ? 1 : 0.55 }}>
            {editing === f.id ? (
              <form
                className="flex gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (await post({ action: "rename", id: f.id, name: draft })) setEditing(null);
                }}
              >
                <input className="input" value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={`New name for ${f.name}`} autoFocus />
                <button className="btn">Save</button>
                <button type="button" className="btn" onClick={() => setEditing(null)}>
                  Cancel
                </button>
              </form>
            ) : (
              <span>
                {f.name}
                {f.description && <span className="text-xs text-fg2"> · {f.description}</span>}
                {!f.active && <span className="text-xs text-fg2"> (removed)</span>}
              </span>
            )}
            {editing !== f.id && (
              <span className="flex gap-2">
                <button
                  className="btn"
                  onClick={() => {
                    setEditing(f.id);
                    setDraft(f.name);
                  }}
                >
                  Rename
                </button>
                <button className="btn" onClick={() => post({ action: f.active ? "remove" : "restore", id: f.id })}>
                  {f.active ? "Remove" : "Restore"}
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      <form
        className="mt-3 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (name.trim() && (await post({ action: "add", name: name.trim() }))) setName("");
        }}
      >
        <input className="input" placeholder="New factor name" value={name} onChange={(e) => setName(e.target.value)} aria-label="New factor name" />
        <button className="btn">Add factor</button>
      </form>
    </section>
  );
}
