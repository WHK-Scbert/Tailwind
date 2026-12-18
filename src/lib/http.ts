import { SymbolNotFoundError } from "./market";

export function errorResponse(err: unknown): Response {
  if (err instanceof SymbolNotFoundError) {
    return Response.json({ error: err.message }, { status: 404 });
  }
  console.error(err);
  const detail = err instanceof Error ? err.message : String(err);
  return Response.json({ error: `Market data request failed: ${detail}` }, { status: 502 });
}
