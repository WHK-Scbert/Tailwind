import type { BriefView, PortfolioItem } from "@/lib/queries";
import { formatNyDate, formatNyDateTime, formatNyTime } from "@/lib/market/hours";
import { fmt } from "@/lib/i18n/config";
import { getI18n } from "@/lib/i18n/server";
import { formatSigned, scoreHue } from "@/lib/ui";
import { RefreshButton } from "./RefreshButton";
import { ScoreDial } from "./Score";
import { SampleTag, StaleTag } from "./StaleTag";

function Stat({ label, children, sub }: { label: string; children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="min-w-0 border-l border-t border-hair px-5 py-4 sm:px-8">
      <dt className="eyebrow">{label}</dt>
      <dd className="num mt-1.5 text-base font-semibold sm:text-xl">{children}</dd>
      {sub && <dd className="mt-0.5 truncate text-xs text-fg2">{sub}</dd>}
    </div>
  );
}

/** Top of the landing page: the brief in one paragraph, the market mood dial, and a strip of portfolio figures. */
export async function HomeHero({
  brief,
  items,
  updated,
  sample,
  claudeConfigured,
}: {
  brief: BriefView | null;
  items: PortfolioItem[];
  updated: string | null;
  sample: boolean;
  claudeConfigured: boolean;
}) {
  const { d } = await getI18n();
  const t = d.home;
  const ageH = brief ? (Date.now() - new Date(brief.runAt).getTime()) / 3600_000 : 0;
  const stale = brief ? brief.stale || ageH > 26 : false;
  const mood = brief && brief.factors.length ? brief.factors.reduce((s, f) => s + f.score, 0) / brief.factors.length : null;

  const scored = items.filter((i) => i.score);
  const avgOutlook = scored.length ? scored.reduce((s, i) => s + i.score!.outlook, 0) / scored.length : null;
  const quoted = items.filter((i) => i.quote);
  const up = quoted.filter((i) => i.quote!.changePct > 0).length;
  const down = quoted.filter((i) => i.quote!.changePct < 0).length;
  const byOutlook = [...scored].sort((a, b) => b.score!.outlook - a.score!.outlook);
  const best = byOutlook[0];
  const worst = byOutlook.length > 1 ? byOutlook[byOutlook.length - 1] : undefined;
  const signed1 = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}`;

  return (
    <section className="card rise relative overflow-hidden" aria-labelledby="brief-h">
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-32 h-80 w-80 rounded-full opacity-60 blur-3xl" style={{ background: "radial-gradient(closest-side, rgb(var(--glow) / 0.28), transparent)" }} />
      <div className="relative grid gap-8 p-6 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 id="brief-h" className="eyebrow">
              {t.todaysBrief}
            </h1>
            <span className="text-xs text-fg3">
              {formatNyDate(new Date())}
              {updated && <> · {fmt(t.pricesUpdated, { time: formatNyTime(updated) })}</>}
            </span>
            {sample && <SampleTag />}
            {!claudeConfigured && (
              <span className="pill" style={{ "--tone": "var(--warn)" } as React.CSSProperties}>
                {t.claudeNotConfigured}
              </span>
            )}
            {stale && <StaleTag reason={brief?.stale?.reason ?? t.briefOld} />}
          </div>
          {brief ? (
            <>
              <p className="serif mt-4 max-w-4xl text-[1.75rem] leading-[1.22] sm:text-[2.25rem]">{brief.summary}</p>
              <p className="mt-4 text-xs text-fg3">
                {fmt(t.written, { when: formatNyDateTime(brief.runAt) })} · {brief.model}
              </p>
            </>
          ) : (
            <>
              <p className="serif mt-4 max-w-3xl text-[1.75rem] leading-[1.22] sm:text-[2.25rem]">
                {t.noBriefA}
                <span className="text-fg2">{t.noBriefB}</span>
              </p>
              <p className="mt-4 max-w-2xl text-sm text-fg2">
                {claudeConfigured ? t.pressRefresh : t.addKey}
              </p>
            </>
          )}
          <div className="mt-6">
            <RefreshButton />
          </div>
        </div>
        {mood !== null && (
          <div className="flex flex-col items-center lg:px-4">
            <p className="eyebrow mb-2">{t.marketMood}</p>
            <ScoreDial value={mood} kind={t.marketMood} display={signed1(mood)} size={220} />
            <p className="mt-3 text-center text-xs text-fg3">{fmt(t.moodAverage, { n: brief!.factors.length })}</p>
          </div>
        )}
      </div>
      {items.length > 0 && (
        <div className="relative overflow-hidden border-t border-hair">
        <dl className="-ml-px -mt-px grid grid-cols-2 lg:grid-cols-4">
          <Stat label={t.tracking} sub={fmt(t.scored, { n: scored.length })}>
            {items.length} {items.length === 1 ? t.oneStock : t.manyStocks}
          </Stat>
          <Stat label={t.averageOutlook} sub={t.acrossScored}>
            {avgOutlook === null ? <span className="text-fg3">{d.common.notAvailable}</span> : <span style={{ color: scoreHue(Math.round(avgOutlook)) }}>{signed1(avgOutlook)}</span>}
          </Stat>
          <Stat label={t.today} sub={t.byLatestQuote}>
            <span style={{ color: "var(--pos-mid)" }}>{fmt(t.up, { n: up })}</span> <span className="text-fg3">·</span>{" "}
            <span style={{ color: "var(--neg-mid)" }}>{fmt(t.down, { n: down })}</span>
          </Stat>
          <Stat label={t.strongestWeakest} sub={best ? undefined : t.noScores}>
            {best ? (
              <>
                {best.stock.ticker} <span style={{ color: scoreHue(best.score!.outlook) }}>{formatSigned(best.score!.outlook)}</span>
                {worst && (
                  <>
                    {" "}
                    <span className="text-fg3">/</span> {worst.stock.ticker} <span style={{ color: scoreHue(worst.score!.outlook) }}>{formatSigned(worst.score!.outlook)}</span>
                  </>
                )}
              </>
            ) : (
              <span className="text-fg3">{d.common.notAvailable}</span>
            )}
          </Stat>
        </dl>
        </div>
      )}
    </section>
  );
}
