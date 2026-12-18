"use client";
import { useState } from "react";

const TABS = ["Analysis", "Chart", "Technicals", "Fundamentals", "Earnings", "News", "Ask Claude"] as const;
export type TabName = (typeof TABS)[number];

/** Tabs whose panel stays mounted once opened, so its state (the chat so far) survives switching tabs. */
const KEEP_MOUNTED: readonly TabName[] = ["Ask Claude"];

const slug = (t: TabName) => t.toLowerCase().replace(/\s+/g, "-");

/** Accessible tabs (arrow keys move between tabs). Panels are rendered by the server and passed in. */
export function StockTabs({ panels }: { panels: Record<TabName, React.ReactNode> }) {
  const [tab, setTabState] = useState<TabName>("Analysis");
  const [opened, setOpened] = useState<ReadonlySet<TabName>>(new Set<TabName>(["Analysis"]));
  const setTab = (t: TabName) => {
    setTabState(t);
    setOpened((prev) => (prev.has(t) ? prev : new Set(prev).add(t)));
  };
  const onKey = (e: React.KeyboardEvent) => {
    const i = TABS.indexOf(tab);
    let next: TabName | null = null;
    if (e.key === "ArrowRight") next = TABS[(i + 1) % TABS.length];
    if (e.key === "ArrowLeft") next = TABS[(i + TABS.length - 1) % TABS.length];
    if (!next) return;
    setTab(next);
    document.getElementById(`tab-${slug(next)}`)?.focus();
  };
  return (
    <div>
      <div role="tablist" aria-label="Stock detail" className="flex gap-1 overflow-x-auto border-b border-line" onKeyDown={onKey}>
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            id={`tab-${slug(t)}`}
            aria-selected={tab === t}
            aria-controls={`panel-${slug(t)}`}
            tabIndex={tab === t ? 0 : -1}
            onClick={() => setTab(t)}
            className="whitespace-nowrap border-b-2 px-4 py-2 text-sm"
            style={{ borderColor: tab === t ? "var(--accent)" : "transparent", color: tab === t ? "var(--text)" : "var(--text-2)" }}
          >
            {t}
          </button>
        ))}
      </div>
      {TABS.map((t) => (
        <div key={t} role="tabpanel" id={`panel-${slug(t)}`} aria-labelledby={`tab-${slug(t)}`} hidden={tab !== t} className="pt-4">
          {(tab === t || (KEEP_MOUNTED.includes(t) && opened.has(t))) && panels[t]}
        </div>
      ))}
    </div>
  );
}
