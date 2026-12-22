// Shared helpers for route handlers: consistent JSON errors the UI can act on.
import { NextResponse } from "next/server";
import { BudgetConfirmRequiredError } from "./ai/budget";
import { AiNotConfiguredError, AiOutputError } from "./ai/client";
import { ConfigError, ProviderError, RateLimitedError } from "./data/provider";
import { getStockByTicker } from "./data/cache";
import { BadRequestError } from "./errors";
import { AuthRequiredError, ForbiddenError } from "./auth/current";
import { PlanLimitError } from "./auth/users";
import { watches } from "./queries";

export { BadRequestError };

export type ApiErrorKind = "auth" | "forbidden" | "plan" | "budget" | "rate_limited" | "config" | "provider" | "ai_output" | "not_found" | "bad_request" | "server";

export function apiError(kind: ApiErrorKind, message: string, status: number, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: message, kind, ...extra }, { status });
}

export function handleError(e: unknown) {
  if (e instanceof BudgetConfirmRequiredError) {
    return apiError("budget", e.message, 402, { needsConfirmation: true, monthToDateUsd: e.monthToDateUsd, capUsd: e.capUsd });
  }
  if (e instanceof AuthRequiredError) return apiError("auth", e.message, 401);
  if (e instanceof ForbiddenError) return apiError("forbidden", e.message, 403);
  if (e instanceof PlanLimitError) return apiError("plan", e.message, 403, { upgrade: "/plans" });
  if (e instanceof BadRequestError) return apiError("bad_request", e.message, 400);
  if (e instanceof RateLimitedError) return apiError("rate_limited", e.message, 429, { retryAt: e.retryAt.toISOString(), provider: e.provider });
  if (e instanceof ConfigError || e instanceof AiNotConfiguredError) return apiError("config", e.message, 503);
  if (e instanceof AiOutputError) return apiError("ai_output", e.message, 502, { details: e.details });
  if (e instanceof ProviderError) return apiError("provider", e.message, e.status === 404 ? 404 : 502);
  console.error(e);
  const message = (e as Error)?.message ?? "Unexpected error";
  // A failed query's message holds the SQL and its values. Keep that in the server log, not in the reply.
  if (message.startsWith("Failed query")) {
    console.error(e);
    return apiError("server", "The database did not answer. Try again in a moment.", 500);
  }
  return apiError("server", message, 500);
}

export async function tickerParam(params: Promise<{ ticker: string }>) {
  const { ticker } = await params;
  const found = await getStockByTicker(decodeURIComponent(ticker));
  // A stock another account added is not on this account's watchlist: treat it as absent.
  const stock = found && (await watches(found.id)) ? found : null;
  return { ticker: decodeURIComponent(ticker).toUpperCase(), stock };
}

/** Postgres error 23505: a UNIQUE constraint rejected the row. Drivers wrap it, so check the cause as well. */
export function isUniqueViolation(e: unknown): boolean {
  for (let err = e as { code?: string; cause?: unknown } | undefined, i = 0; err && i < 4; err = err.cause as typeof err, i++) {
    if (err.code === "23505") return true;
  }
  return false;
}

export function notFound(ticker: string) {
  return apiError("not_found", `${ticker} is not in the portfolio.`, 404);
}

export async function readJson<T>(req: Request): Promise<Partial<T>> {
  try {
    return (await req.json()) as Partial<T>;
  } catch {
    return {};
  }
}
