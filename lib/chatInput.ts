// Limits and validation for the "Ask Claude" chat. Pure (no server imports), so the
// client panel and the route share the same numbers.
import { BadRequestError } from "./errors";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

/** Most turns accepted in one request. The panel sends only the most recent turns. */
export const CHAT_MAX_MESSAGES = 30;
/** Longest single user message, in characters. */
export const CHAT_MAX_USER_CHARS = 4_000;
/** Longest single assistant message echoed back as history, in characters. */
export const CHAT_MAX_ASSISTANT_CHARS = 40_000;

/** Validate a request body. Throws BadRequestError (HTTP 400) on anything unexpected. */
export function parseChatBody(body: unknown): { messages: ChatMessage[]; confirm: boolean } {
  const b = (body ?? {}) as { messages?: unknown; confirm?: unknown };
  if (!Array.isArray(b.messages) || b.messages.length === 0) throw new BadRequestError("Send { messages: [{ role, content }] } with at least one message.");
  if (b.messages.length > CHAT_MAX_MESSAGES) throw new BadRequestError(`Too many messages: at most ${CHAT_MAX_MESSAGES} per request.`);
  const messages: ChatMessage[] = [];
  for (const m of b.messages as { role?: unknown; content?: unknown }[]) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") {
      throw new BadRequestError('Each message needs role "user" or "assistant" and a text content.');
    }
    const content = m.content.trim();
    if (!content) throw new BadRequestError("Messages cannot be empty.");
    const limit = m.role === "user" ? CHAT_MAX_USER_CHARS : CHAT_MAX_ASSISTANT_CHARS;
    if (content.length > limit) throw new BadRequestError(`A message is too long (limit ${limit.toLocaleString("en-US")} characters).`);
    messages.push({ role: m.role, content });
  }
  if (messages[0].role !== "user" || messages[messages.length - 1].role !== "user") {
    throw new BadRequestError("The conversation must start and end with a user message.");
  }
  return { messages, confirm: b.confirm === true };
}

/** Keep the most recent turns that fit the limit, starting on a user message. */
export function trimChatHistory(messages: ChatMessage[], max = CHAT_MAX_MESSAGES): ChatMessage[] {
  let out = messages.slice(-max);
  while (out.length && out[0].role !== "user") out = out.slice(1);
  return out;
}
