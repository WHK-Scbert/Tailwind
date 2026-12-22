import { PageHeader } from "@/components/PageHeader";
import { SettingsForm } from "@/components/SettingsForm";
import { FactorEditor } from "@/components/FactorEditor";
import { UsageMeter } from "@/components/UsageMeter";
import { usageSummary } from "@/lib/ai/budget";
import { aiConfigured } from "@/lib/ai/client";
import { JOBS } from "@/lib/ai/models";
import { dataSourceLabel } from "@/lib/data/composite";
import { allFactors } from "@/lib/queries";
import { getSettings } from "@/lib/settings";
import { getDbHandle } from "@/lib/db";
import { redirect } from "next/navigation";
import { isOwner } from "@/lib/auth/users";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  // Site settings and costs belong to the owner. Everyone else manages their account under Plans.
  if (!(await isOwner())) redirect("/plans");
  const [s, u, factorList, db] = await Promise.all([getSettings(), usageSummary(), allFactors(), getDbHandle()]);
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Configuration" title="Settings">
        Status, Claude spend, the factor list, score weights and the refresh schedule.
      </PageHeader>
      <section className="card p-5 text-sm" aria-labelledby="status-h">
        <h2 id="status-h" className="text-xs font-semibold uppercase tracking-widest text-fg2">
          Status
        </h2>
        <dl className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <dt className="text-xs text-fg3">Claude</dt>
            <dd className="mt-1">
              <span className="pill" style={{ "--tone": aiConfigured() ? "var(--pos-mid)" : "var(--warn)" } as React.CSSProperties}>
                <span aria-hidden className="live-dot" style={{ width: 5, height: 5 }} />
                {aiConfigured() ? "Configured" : "Not configured"}
              </span>
              {!aiConfigured() && <span className="mt-1.5 block text-xs text-fg2">Add ANTHROPIC_API_KEY to .env.local</span>}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-fg3">Market data</dt>
            <dd className="mt-1">{dataSourceLabel()}</dd>
          </div>
          <div>
            <dt className="text-xs text-fg3">Database</dt>
            <dd className="mt-1">
              {db.kind === "postgres" ? `Postgres at ${db.location}` : db.location === ":memory:" ? "In memory only" : "Local folder"}
              <span className="mt-1 block text-xs text-fg2">
                {db.kind === "postgres"
                  ? "Your portfolio, scores, analyses and team research are kept."
                  : db.location === ":memory:"
                    ? "Everything is lost when the server restarts. Set DATABASE_URL to a Neon connection string to keep it."
                    : db.location}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-fg3">Scheduler</dt>
            <dd className="mt-1">
              {process.env.ENABLE_SCHEDULER === "true" ? "Running inside the web server" : "Off in the web server"}
              {process.env.ENABLE_SCHEDULER !== "true" && <span className="mt-1 block text-xs text-fg2">Run npm run jobs, or set ENABLE_SCHEDULER=true</span>}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-fg3">Models</dt>
            <dd className="mt-1 space-y-0.5 text-xs">
              {Object.entries(JOBS).map(([k, v]) => (
                <span key={k} className="block">
                  <span className="text-fg2">{k.replace("_", " ")}</span> <span className="num">{v.model}</span>
                </span>
              ))}
            </dd>
          </div>
        </dl>
      </section>
      <section className="card p-5" aria-labelledby="usage-h">
        <h2 id="usage-h" className="text-xs font-semibold uppercase tracking-widest text-fg2">
          Claude usage
        </h2>
        <div className="mt-3 max-w-xl">
          <UsageMeter spent={u.monthToDateUsd} cap={u.capUsd} />
          <p className="mt-1 text-xs text-fg2">
            Sum of {u.rowCount} usage rows this month. Costs are estimates from token counts and the prices in lib/ai/models.ts.
          </p>
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="overflow-x-auto">
            <h3 className="text-sm font-semibold">By job, this month</h3>
            <table className="table mt-3">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Model</th>
                  <th>Runs</th>
                  <th>In / out / cached</th>
                  <th>Cost</th>
                </tr>
              </thead>
              <tbody>
                {u.byJob.map((r) => (
                  <tr key={r.job + r.model} className="num">
                    <td className="font-sans">{r.job}</td>
                    <td>{r.model}</td>
                    <td>{r.runs}</td>
                    <td>
                      {r.inputTokens.toLocaleString()} / {r.outputTokens.toLocaleString()} / {r.cacheReadTokens.toLocaleString()}
                    </td>
                    <td>${r.costUsd.toFixed(4)}</td>
                  </tr>
                ))}
                {!u.byJob.length && (
                  <tr>
                    <td colSpan={5} className="text-fg3">
                      No Claude calls yet this month.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="overflow-x-auto">
            <h3 className="text-sm font-semibold">By day, last 31 days</h3>
            <table className="table mt-3">
              <thead>
                <tr>
                  <th>Day (UTC)</th>
                  <th>In / out tokens</th>
                  <th>Cost</th>
                </tr>
              </thead>
              <tbody>
                {u.byDay.map((r) => (
                  <tr key={r.day} className="num">
                    <td>{r.day}</td>
                    <td>
                      {r.inputTokens.toLocaleString()} / {r.outputTokens.toLocaleString()}
                    </td>
                    <td>${r.costUsd.toFixed(4)}</td>
                  </tr>
                ))}
                {!u.byDay.length && (
                  <tr>
                    <td colSpan={3} className="text-fg3">
                      Nothing yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
      <FactorEditor initial={factorList} />
      <SettingsForm initial={s} />
    </div>
  );
}
