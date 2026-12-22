// Signed session cookie. The cookie holds the account id and an expiry time, signed with
// HMAC-SHA256, so the proxy can check it without a database call.
// Used by proxy.ts and by the sign-in routes. Server only.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "tw_session";
/** The proxy passes the checked account id to the app in this request header. */
export const USER_HEADER = "x-tw-user";
export const SESSION_DAYS = 30;

/**
 * The signing key. SESSION_SECRET if it is set. Otherwise it is derived from the database
 * connection string, which is already a secret only the server holds, so a deployment needs
 * no extra setup. Without either (local work) the key is fixed: such a session protects nothing
 * outside this machine.
 */
function key(): Buffer {
  const explicit = process.env.SESSION_SECRET;
  const base = explicit || [process.env.DATABASE_URL, process.env.POSTGRES_URL].find((u) => /^postgres(ql)?:\/\//i.test(u ?? "")) || "tailwind-local-only";
  return createHash("sha256").update(`tailwind-session|${base}`).digest();
}

const sign = (body: string) => createHmac("sha256", key()).update(body).digest("base64url");

export function makeSession(userId: number, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ u: userId, e: now + SESSION_DAYS * 86400_000 })).toString("base64url");
  return `${body}.${sign(body)}`;
}

/** The account id in a session cookie, or null when the cookie is missing, altered or expired. */
export function readSession(value: string | undefined | null, now = Date.now()): number | null {
  if (!value) return null;
  const dot = value.indexOf(".");
  if (dot <= 0) return null;
  const body = value.slice(0, dot);
  const given = Buffer.from(value.slice(dot + 1));
  const expected = Buffer.from(sign(body));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { u?: unknown; e?: unknown };
    if (typeof p.u !== "number" || !Number.isInteger(p.u) || p.u <= 0) return null;
    if (typeof p.e !== "number" || p.e < now) return null;
    return p.u;
  } catch {
    return null;
  }
}

/** Sign a small JSON value (a run ticket, for example) so the server can trust it when it comes back. */
export function signValue(value: object): string {
  const body = Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${body}.${sign(`v|${body}`)}`;
}

/** The value inside a signed ticket, or null if it was altered. Expiry is the caller's to check. */
export function readValue<T>(ticket: unknown): T | null {
  if (typeof ticket !== "string") return null;
  const dot = ticket.indexOf(".");
  if (dot <= 0) return null;
  const body = ticket.slice(0, dot);
  const given = Buffer.from(ticket.slice(dot + 1));
  const expected = Buffer.from(sign(`v|${body}`));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function sessionCookieOptions() {
  return { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_DAYS * 86400 };
}
