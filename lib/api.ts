// Shared helpers for route handlers: consistent JSON errors the UI can act on.
import { NextResponse } from "next/server";
import { BudgetConfirmRequiredError } from "./ai/budget";
import { AiNotConfiguredError, AiOutputError } from "./ai/client";
import { ConfigError, ProviderError, RateLimitedError } from "./data/provider";
import { getStockByTicker } from "./data/cache";
import { BadRequestError } from "./errors";

export { BadRequestError };

export type ApiErrorKind = "budget" | "rate_limited" | "config" | "provider" | "ai_output" | "not_found" | "bad_request" | "server";

export function apiError(kind: ApiErrorKind, message: string, status: number, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: message, kind, ...extra }, { status });
}

export function handleError(e: unknown) {
  if (e instanceof BudgetConfirmRequiredError) {
    return apiError("budget", e.message, 402, { needsConfirmation: true, monthToDateUsd: e.monthToDateUsd, capUsd: e.capUsd });
  }
  if (e instanceof BadRequestError) return apiError("bad_request", e.message, 400);
  if (e instanceof RateLimitedError) return apiError("rate_limited", e.message, 429, { retryAt: e.retryAt.toISOString(), provider: e.provider });
  if (e instanceof ConfigError || e instanceof AiNotConfiguredError) return apiError("config", e.message, 503);
  if (e instanceof AiOutputError) return apiError("ai_output", e.message, 502, { details: e.details });
  if (e instanceof ProviderError) return apiError("provider", e.message, e.status === 404 ? 404 : 502);
  console.error(e);
  return apiError("server", (e as Error)?.message ?? "Unexpected error", 500);
}

export async function tickerParam(params: Promise<{ ticker: string }>) {
  const { ticker } = await params;
  const stock = getStockByTicker(decodeURIComponent(ticker));
  return { ticker: decodeURIComponent(ticker).toUpperCase(), stock };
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
