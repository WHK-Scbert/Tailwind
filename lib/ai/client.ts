// Anthropic client wrapper (spec 5 and 6.2): structured output, Zod validation,
// one retry with the validation error appended, usage logging and input hashing.
//
// Structured output note: the spec suggests a single tool with tool_choice forcing it.
// Claude Sonnet 5.5 rejects a forced tool_choice ("any"/"tool") with a 400, so this
// wrapper uses the API's structured outputs (output_config.format with a JSON Schema
// generated from the Zod schema) instead. The result is the same: one JSON object that
// matches the schema, which is then validated with Zod before anything is stored.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { createHash } from "node:crypto";
import type { z } from "zod";
import { getDb } from "../db";
import { aiUsage } from "../db/schema";
import { estimateCostUsd, JOBS, PROMPT_VERSION, type JobName, type UsageNumbers } from "./models";

export class AiNotConfiguredError extends Error {
  constructor() {
    super("ANTHROPIC_API_KEY is not set in .env.local, so Claude jobs cannot run.");
    this.name = "AiNotConfiguredError";
  }
}

export class AiOutputError extends Error {
  constructor(
    message: string,
    public details: string[] = [],
  ) {
    super(message);
    this.name = "AiOutputError";
  }
}

export function aiConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_USE_PROFILE === "1");
}

let client: Anthropic | null = null;
export function getClient(): Anthropic {
  if (!aiConfigured()) throw new AiNotConfiguredError();
  // Zero-argument constructor: reads ANTHROPIC_API_KEY (or an `ant auth login` profile).
  if (!client) client = new Anthropic({ maxRetries: 3, timeout: 120_000 });
  return client;
}

/** Stable JSON (sorted keys) so the same input always hashes the same. */
export function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

export function hashInput(job: JobName, input: unknown): string {
  return createHash("sha256").update(`${job}|${JOBS[job].model}|${PROMPT_VERSION}|${stableStringify(input)}`).digest("hex").slice(0, 32);
}

export function usageFromResponse(u: Anthropic.Usage): UsageNumbers {
  return {
    inputTokens: u.input_tokens ?? 0,
    outputTokens: u.output_tokens ?? 0,
    cacheReadTokens: u.cache_read_input_tokens ?? 0,
    cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
    webSearches: u.server_tool_use?.web_search_requests ?? 0,
  };
}

export async function logUsage(job: JobName | string, model: string, u: UsageNumbers, batch = false): Promise<number> {
  const cost = estimateCostUsd(model, u, batch);
  await (await getDb())
    .insert(aiUsage)
    .values({
      job,
      model,
      inputTokens: u.inputTokens,
      outputTokens: u.outputTokens,
      cacheReadTokens: u.cacheReadTokens,
      cacheWriteTokens: u.cacheWriteTokens,
      estCostUsd: cost,
      runAt: new Date().toISOString(),
      batch,
    });
  return cost;
}

export interface StructuredRequest<T> {
  job: JobName;
  schema: z.ZodType<T>;
  /** Stable system text (role, rules, score definitions, factor list). Cached. */
  system: string;
  /** The per-request input. */
  user: string;
  /** Extra checks beyond the schema (ids exist, names match). Return error strings. */
  check?: (data: T, ctx: CheckContext) => string[];
  tools?: Anthropic.ToolUnion[];
  /** If set, the request streams and this is called with the accumulated JSON text. */
  onText?: (snapshot: string) => void;
}

export interface CheckContext {
  /** Pages returned by Claude's web search tool during this request, if it was enabled. */
  webSources: { url: string; title: string }[];
}

export interface StructuredResult<T> {
  data: T;
  model: string;
  attempts: number;
  costUsd: number;
  webSources: { url: string; title: string }[];
}

/**
 * The JSON schema for structured output, without the SDK's own parser. With the parser the SDK
 * throws on the first validation problem, which skips the retry in runStructured.
 */
function jsonFormat(schema: z.ZodType): Anthropic.JSONOutputFormat {
  const { type, schema: json } = zodOutputFormat(schema as never);
  return { type, schema: json };
}

/** Build the request params. Exported so the nightly batch can reuse exactly the same shape. */
export function buildParams<T>(req: Pick<StructuredRequest<T>, "job" | "schema" | "system" | "tools">, messages: Anthropic.MessageParam[]) {
  const cfg = JOBS[req.job];
  const params: Anthropic.MessageCreateParamsNonStreaming = {
    model: cfg.model,
    max_tokens: cfg.maxTokens,
    // Prompt caching (spec 6.4): the system prompt, score definitions and factor list repeat on
    // every call. Note: prefixes shorter than the model's minimum cacheable length are not cached.
    system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
    messages,
    thinking: cfg.thinking,
    output_config: { effort: cfg.effort, format: jsonFormat(req.schema) },
  };
  if (req.tools?.length) params.tools = req.tools;
  return params;
}

/** Text of the final answer: text blocks after the last server-tool block. */
export function answerText(content: Anthropic.ContentBlock[]): string {
  let start = 0;
  content.forEach((b, i) => {
    if (b.type !== "text") start = i + 1;
  });
  return content
    .slice(start)
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
}

function webSourcesOf(content: Anthropic.ContentBlock[]) {
  const out: { url: string; title: string }[] = [];
  for (const b of content) {
    if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
      for (const r of b.content) if (r.type === "web_search_result") out.push({ url: r.url, title: r.title });
    }
  }
  return out;
}

/** Parse and validate a raw answer. Returns the data or a list of problems. */
export function validateAnswer<T>(
  text: string,
  schema: z.ZodType<T>,
  check?: (d: T, ctx: CheckContext) => string[],
  ctx: CheckContext = { webSources: [] },
): { ok: true; data: T } | { ok: false; errors: string[] } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: [`Output is not valid JSON: ${(e as Error).message}`] };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.slice(0, 12).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`) };
  }
  const extra = check?.(parsed.data, ctx) ?? [];
  if (extra.length) return { ok: false, errors: extra };
  return { ok: true, data: parsed.data };
}

/**
 * Run one job: call Claude, validate with Zod, and on failure retry once with the
 * validation errors appended. Throws AiOutputError if both attempts fail; the caller
 * then falls back to the previous stored result and marks it stale.
 */
export async function runStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
  const anthropic = getClient();
  const cfg = JOBS[req.job];
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: req.user }];
  let totalCost = 0;
  let lastErrors: string[] = [];
  const webSources: { url: string; title: string }[] = [];

  for (let attempt = 1; attempt <= 2; attempt++) {
    let msg: Anthropic.Message;
    const params = buildParams(req, messages);
    if (req.onText && attempt === 1) {
      const stream = anthropic.messages.stream(params);
      stream.on("text", (_d, snapshot) => req.onText!(snapshot));
      msg = await stream.finalMessage();
    } else {
      msg = await anthropic.messages.create(params);
      // Server tools (web search) can pause a long turn; resume it a few times.
      let guard = 0;
      while (msg.stop_reason === "pause_turn" && guard++ < 3) {
        totalCost += await logUsage(req.job, cfg.model, usageFromResponse(msg.usage));
        msg = await anthropic.messages.create({ ...params, messages: [...messages, { role: "assistant", content: msg.content }] });
      }
    }
    totalCost += await logUsage(req.job, cfg.model, usageFromResponse(msg.usage));
    webSources.push(...webSourcesOf(msg.content));

    if (msg.stop_reason === "refusal") {
      throw new AiOutputError(`Claude declined this request (${msg.stop_details?.category ?? "no category"}).`);
    }
    const text = answerText(msg.content);
    const v = msg.stop_reason === "max_tokens" ? { ok: false as const, errors: [`Output was cut off at max_tokens (${cfg.maxTokens}). Keep every field shorter.`] } : validateAnswer(text, req.schema, req.check, { webSources });
    if (v.ok) return { data: v.data, model: cfg.model, attempts: attempt, costUsd: totalCost, webSources };

    lastErrors = v.errors;
    console.warn(`[ai] ${req.job} attempt ${attempt} failed validation:`, v.errors.slice(0, 6).join(" | "));
    if (attempt === 1) {
      messages.push({ role: "assistant", content: text || "(no output)" });
      messages.push({
        role: "user",
        content: `Your previous output failed validation:\n- ${v.errors.join("\n- ")}\nReturn the full corrected JSON object only.`,
      });
    }
  }
  const first = lastErrors[0] ? ` (${lastErrors[0].slice(0, 200)})` : "";
  throw new AiOutputError(`Claude's output failed validation twice${first}`, lastErrors);
}
