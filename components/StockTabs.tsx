"use client";
import { useState } from "react";
import { useI18n } from "./I18nProvider";

const ALL_TABS = ["Analysis", "Chart", "Technicals", "Fundamentals", "Financials", "Valuation", "Earnings", "News", "Research", "Ask Claude"] as const;
export type TabName = (typeof ALL_TABS)[number];

/** Tabs whose panel stays mounted once opened, so its state (the chat so far) survives switching tabs. */
const KEEP_MOUNTED: readonly TabName[] = ["Ask Claude", "Research"];

const slug = (t: TabName) => t.toLowerCase().replace(/\s+/g, "-");

const ICONS: Record<TabName, React.ReactNode> = {
  Analysis: <path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z" />,
  Chart: <path d="M7 5v14M7 8h0M12 3v18M17 7v12M5 9h4v6H5zM10 6h4v9h-4zM15 10h4v5h-4z" />,
  Technicals: <path d="M3 17l5-6 4 3 4-7 5 5" />,
  Fundamentals: <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />,
  Financials: <path d="M4 20h16M6 20v-5M10 20v-9M14 20v-7M18 20V6" />,
  Valuation: <path d="M12 4v16M5 8h14M5 8l-2.5 6a3 3 0 0 0 5 0zM19 8l-2.5 6a3 3 0 0 0 5 0zM8 20h8" />,
  Earnings: <path d="M12 3v18M16.5 7.5c-.6-1.4-2.3-2-4.5-2-2.3 0-4 1.1-4 3 0 4.5 9 2 9 6.5 0 1.9-1.9 3-4.5 3-2.4 0-4.2-.8-4.8-2.5" />,
  News: <path d="M5 5h11v14H6a2 2 0 0 1-2-2V5zM16 9h3v8a2 2 0 0 1-2 2M8 9h5M8 13h5M8 16h3" />,
  Research: <path d="M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20M8 9h5M8 12h3" />,
  "Ask Claude": <path d="M5 5h14v10H10l-4 4v-4H5z" />,
};

/** Accessible tabs (arrow keys move between tabs). Panels are rendered by the server and passed in. */
export function StockTabs({ panels, counts }: { panels: Partial<Record<TabName, React.ReactNode>>; counts?: Partial<Record<TabName, number>> }) {
  // A tab with no panel is left out (a cryptocurrency has no financials or earnings).
  const TABS = ALL_TABS.filter((t) => panels[t] !== undefined);
  const [tab, setTabState] = useState<TabName>("Analysis");
  const { d } = useI18n();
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
      <div className="sticky top-[53px] z-30 -mx-4 overflow-x-auto bg-bg/80 px-4 py-2 backdrop-blur-xl sm:-mx-6 sm:px-6">
        <div role="tablist" aria-label={d.stock.tablistLabel} className="seg" onKeyDown={onKey}>
          {TABS.map((t) => (
            <button
              key={t}
              role="tab"
              id={`tab-${slug(t)}`}
              aria-selected={tab === t}
              aria-controls={`panel-${slug(t)}`}
              tabIndex={tab === t ? 0 : -1}
              onClick={() => setTab(t)}
              className="inline-flex items-center gap-2"
              style={{ padding: "8px 14px", fontSize: "0.875rem" }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ color: tab === t ? "var(--accent)" : undefined }}>
                {ICONS[t]}
              </svg>
              {d.stock.tabs[t] ?? t}
              {counts?.[t] !== undefined && <span className="num rounded-md bg-fg/10 px-1.5 text-[11px] text-fg2">{counts[t]}</span>}
            </button>
          ))}
        </div>
      </div>
      {TABS.map((t) => (
        <div key={t} role="tabpanel" id={`panel-${slug(t)}`} aria-labelledby={`tab-${slug(t)}`} hidden={tab !== t} className="pt-4">
          {(tab === t || (KEEP_MOUNTED.includes(t) && opened.has(t))) && <div className="rise">{panels[t]}</div>}
        </div>
      ))}
    </div>
  );
}
