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

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const [s, u, factorList, db] = await Promise.all([getSettings(), usageSummary(), allFactors(), getDbHandle()]);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Settings</h1>
      <section className="card p-5 text-sm" aria-labelledby="status-h">
        <h2 id="status-h" className="text-xs font-semibold uppercase tracking-widest text-fg2">
          Status
        </h2>
        <ul className="mt-2 space-y-1">
          <li>Claude: {aiConfigured() ? "configured" : "not configured (add ANTHROPIC_API_KEY to .env.local)"}</li>
          <li>Market data: {dataSourceLabel()}</li>
          <li>
            Database:{" "}
            {db.kind === "postgres"
              ? `Postgres at ${db.location}. Your portfolio, scores, analyses and team research are kept.`
              : db.location === ":memory:"
                ? "in memory only. Everything is lost when the server restarts. Set DATABASE_URL to a Neon connection string to keep it."
                : `local folder ${db.location}`}
          </li>
          <li>Scheduler: {process.env.ENABLE_SCHEDULER === "true" ? "running inside the web server" : "off in the web server (run npm run jobs, or set ENABLE_SCHEDULER=true)"}</li>
          <li>
            Models: {Object.entries(JOBS).map(([k, v]) => `${k.replace("_", " ")} ${v.model}`).join(" · ")}
          </li>
        </ul>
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
            <table className="mt-2 w-full text-sm">
              <thead className="text-left text-xs text-fg2">
                <tr>
                  <th className="py-1 font-normal">Job</th>
                  <th className="py-1 font-normal">Model</th>
                  <th className="py-1 font-normal">Runs</th>
                  <th className="py-1 font-normal">In / out / cached</th>
                  <th className="py-1 font-normal">Cost</th>
                </tr>
              </thead>
              <tbody>
                {u.byJob.map((r) => (
                  <tr key={r.job + r.model} className="num border-t border-line">
                    <td className="py-1.5 pr-2 font-sans">{r.job}</td>
                    <td className="py-1.5 pr-2">{r.model}</td>
                    <td className="py-1.5 pr-2">{r.runs}</td>
                    <td className="py-1.5 pr-2">
                      {r.inputTokens.toLocaleString()} / {r.outputTokens.toLocaleString()} / {r.cacheReadTokens.toLocaleString()}
                    </td>
                    <td className="py-1.5">${r.costUsd.toFixed(4)}</td>
                  </tr>
                ))}
                {!u.byJob.length && (
                  <tr>
                    <td colSpan={5} className="py-2 text-fg2">
                      No Claude calls yet this month.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="overflow-x-auto">
            <h3 className="text-sm font-semibold">By day, last 31 days</h3>
            <table className="mt-2 w-full text-sm">
              <thead className="text-left text-xs text-fg2">
                <tr>
                  <th className="py-1 font-normal">Day (UTC)</th>
                  <th className="py-1 font-normal">In / out tokens</th>
                  <th className="py-1 font-normal">Cost</th>
                </tr>
              </thead>
              <tbody>
                {u.byDay.map((r) => (
                  <tr key={r.day} className="num border-t border-line">
                    <td className="py-1.5 pr-2">{r.day}</td>
                    <td className="py-1.5 pr-2">
                      {r.inputTokens.toLocaleString()} / {r.outputTokens.toLocaleString()}
                    </td>
                    <td className="py-1.5">${r.costUsd.toFixed(4)}</td>
                  </tr>
                ))}
                {!u.byDay.length && (
                  <tr>
                    <td colSpan={3} className="py-2 text-fg2">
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
