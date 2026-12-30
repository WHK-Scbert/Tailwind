"use client";
// Economic calendar: scheduled US releases, Fed meetings, market holidays and earnings of stocks you follow.
import Link from "next/link";
import { useMemo, useState } from "react";
import { byDay, timeLabel, type EconEvent } from "@/lib/overview/calendar";

const KIND_LABEL: Record<EconEvent["kind"], string> = {
  fed: "Fed",
  jobs: "Jobs",
  inflation: "Inflation",
  growth: "Growth",
  consumer: "Consumer",
  housing: "Housing",
  business: "Business",
  holiday: "Market hours",
  earnings: "Earnings",
};

function dayLabel(date: string, today: string) {
  const diff = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400_000);
  const name = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" }).format(new Date(`${date}T00:00:00Z`));
  return { name, rel: diff === 0 ? "today" : diff === 1 ? "tomorrow" : null };
}

const RANGES = [
  { days: 7, label: "1 week" },
  { days: 14, label: "2 weeks" },
  { days: 31, label: "1 month" },
];

export function EconCalendar({ events, today, scheduleEnds }: { events: EconEvent[]; today: string; scheduleEnds: string }) {
  const [days, setDays] = useState(14);
  const [highOnly, setHighOnly] = useState(false);
  const end = useMemo(() => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days - 1);
    return d.toISOString().slice(0, 10);
  }, [today, days]);
  const shown = events.filter((e) => e.date <= end && (!highOnly || e.importance === "high" || e.kind === "earnings"));
  const groups = byDay(shown);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <div role="group" aria-label="How far ahead" className="flex gap-1">
          {RANGES.map((r) => (
            <button key={r.days} type="button" onClick={() => setDays(r.days)} aria-pressed={days === r.days} className={`rounded-full px-3 py-1 text-xs font-medium ${days === r.days ? "bg-fg/10 text-fg" : "text-fg2 hover:text-fg"}`}>
              {r.label}
            </button>
          ))}
        </div>
        <label className="ml-auto flex cursor-pointer items-center gap-2 text-xs text-fg2">
          <input type="checkbox" checked={highOnly} onChange={(e) => setHighOnly(e.target.checked)} />
          Market movers only
        </label>
      </div>
      {!groups.length ? (
        <p className="card p-6 text-sm text-fg2">Nothing scheduled in this window.</p>
      ) : (
        <div className="card divide-y divide-[var(--hairline)] p-0">
          {groups.map((g) => {
            const d = dayLabel(g.date, today);
            return (
              <section key={g.date} aria-label={d.name} className="grid gap-2 px-4 py-3 sm:grid-cols-[11rem_1fr] sm:gap-4">
                <h3 className="text-sm font-semibold">
                  {d.name}
                  {d.rel && (
                    <span className="pill ml-2" style={{ "--tone": "var(--accent)" } as React.CSSProperties}>
                      {d.rel}
                    </span>
                  )}
                </h3>
                <ul className="space-y-1.5">
                  {g.events.map((e, i) => (
                    <li key={`${e.name}-${e.ticker ?? ""}-${i}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm">
                      <span className="num w-24 shrink-0 text-xs text-fg3">{timeLabel(e.time)}</span>
                      <span className="min-w-0 flex-1">
                        {e.importance === "high" && e.kind !== "holiday" && (
                          <span className="mr-1.5 inline-block rounded px-1 text-[10px] font-semibold uppercase tracking-wide" style={{ background: "color-mix(in srgb, var(--warn) 18%, transparent)", color: "var(--warn)" }}>
                            High impact
                          </span>
                        )}
                        {e.kind === "earnings" && e.ticker ? (
                          <>
                            <Link href={`/stock/${encodeURIComponent(e.ticker)}`} className="num font-semibold hover:underline">
                              {e.ticker}
                            </Link>{" "}
                            {e.name}
                          </>
                        ) : e.source ? (
                          <a href={e.source} target="_blank" rel="noreferrer" className="hover:underline" style={e.kind === "holiday" ? { color: "var(--warn)" } : undefined}>
                            {e.name}
                          </a>
                        ) : (
                          e.name
                        )}
                        {e.period && <span className="text-fg3"> · {e.period}</span>}
                      </span>
                      <span className="text-[11px] text-fg3">{KIND_LABEL[e.kind]}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      <p className="mt-2 text-xs text-fg3">
        Dates and times (New York) from the official schedules of the Federal Reserve, BLS, BEA, Census Bureau and NYSE. Agencies can move a release; the linked page has the final word.
        Earnings dates are for stocks on your watchlist.{end > scheduleEnds && ` The built-in schedule runs to ${scheduleEnds}.`}
      </p>
    </div>
  );
}
