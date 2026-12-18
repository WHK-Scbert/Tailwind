// Password for running agent teams (TEAM_PASSWORD). The site password (APP_PASSWORD, proxy.ts)
// lets someone in; this second one decides who may spend Claude budget on team runs.
import { createHash, timingSafeEqual } from "node:crypto";

export const TEAM_PASSWORD_HEADER = "x-team-password";

/** Thrown when a team run is asked for without the right password; routes answer 401. */
export class TeamAccessError extends Error {}

/**
 * "open": no password asked (local use with TEAM_PASSWORD unset).
 * "password": TEAM_PASSWORD is set and must be typed before a run.
 * "unset": on Vercel with no TEAM_PASSWORD, so runs stay locked until one is set.
 */
export type TeamLock = "open" | "password" | "unset";

export function teamLock(env: Record<string, string | undefined> = process.env): TeamLock {
  if (env.TEAM_PASSWORD) return "password";
  return env.VERCEL ? "unset" : "open";
}

const digest = (s: string) => createHash("sha256").update(s).digest();

export function assertTeamAccess(req: Request, env: Record<string, string | undefined> = process.env) {
  const lock = teamLock(env);
  if (lock === "open") return;
  if (lock === "unset") throw new TeamAccessError("Agent team runs are locked: TEAM_PASSWORD is not set on this deployment.");
  const given = req.headers.get(TEAM_PASSWORD_HEADER) ?? "";
  // Compare digests so the check takes the same time whatever was typed.
  if (!given || !timingSafeEqual(digest(given), digest(env.TEAM_PASSWORD!))) throw new TeamAccessError("Wrong agent team password.");
}
