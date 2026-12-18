import Anthropic from "@anthropic-ai/sdk";
import type { StockSnapshot } from "./types";

export const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";

let client: Anthropic | undefined;
/** Resolves credentials from the environment (ANTHROPIC_API_KEY, or an `ant auth login` profile). */
export const anthropic = () => (client ??= new Anthropic());

const INSTRUCTIONS = `You are the analyst inside Tailwind, a stock analysis dashboard. The user is looking at one security, and the app has fetched the market data shown in <market_data> below: quote, fundamentals, analyst consensus, technical indicators computed from one year of daily closes, earnings history and recent headlines.

Ground everything in that data. It is the only live information you have, so when you cite a number, take it from there, and when something the user asks about is missing (a field is null, or the topic isn't covered), say so plainly rather than filling the gap from memory — your training knowledge about a company can be out of date, and it is fine to use it for background as long as you flag it as background. Headlines are titles only; don't describe article contents you haven't seen.

The reader is an individual investor who wants a clear, honest read, not a sales pitch and not a wall of hedging. Take a position where the data supports one, explain the reasoning behind it, and be specific about what would change your mind. Give both the bull and the bear side real weight. You are providing analysis and education, not personalized financial advice: you don't know the user's finances, horizon or risk tolerance, so frame conclusions as analysis and leave the decision to them. One short note to that effect at the end of a full report is enough; don't repeat it in every chat reply.

Write in GitHub-flavored Markdown. Ratios in the data are fractions unless labelled otherwise (0.25 means 25%); present them as percentages.`;

export const REPORT_REQUEST = `Write a full analysis report for this security.

Open with a one-line verdict in bold — Bullish, Neutral or Bearish, with your conviction (low / medium / high) — followed by a two or three sentence thesis. Then cover, each under its own heading: valuation, growth and profitability, balance sheet and cash flow, the technical picture, analyst sentiment, recent news and upcoming catalysts, and the key risks. Close with a short "What to watch" list of the specific numbers or events that would confirm or break the thesis.

Skip any section the data can't support (an index has no balance sheet) instead of padding it. Use a small table where it genuinely helps comparison. Aim for a report someone can read in about three minutes.`;

/** Stable serialisation: the same snapshot always yields the same bytes, so the prompt prefix stays cacheable. */
function marketData(s: StockSnapshot): string {
  const { news, profile, ...rest } = s;
  const data = {
    asOf: s.fetchedAt,
    dataSource: s.source === "demo" ? "SYNTHETIC DEMO DATA — not real market data; say so in your answer" : "Yahoo Finance",
    ...rest,
    profile: { ...profile, summary: profile.summary?.slice(0, 1500) ?? null },
    headlines: news.map((n) => ({ title: n.title, publisher: n.publisher, publishedAt: n.publishedAt })),
  };
  return JSON.stringify(data, null, 1);
}

interface StreamOptions {
  snapshot: StockSnapshot;
  messages: Anthropic.Beta.BetaMessageParam[];
  effort: "low" | "medium" | "high";
  signal?: AbortSignal;
  /** Called with the full text once a reply finishes cleanly, before the stream ends. */
  onComplete?: (text: string) => Promise<void>;
}

/**
 * Stream a Claude reply as newline-delimited JSON events:
 *   {"t":"text","v":"…"}  {"t":"error","v":"…"}  {"t":"done"}
 */
export function streamReply({ snapshot, messages, effort, signal, onComplete }: StreamOptions): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: object) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      try {
        const stream = anthropic().beta.messages.stream(
          {
            model: MODEL,
            max_tokens: 64000,
            thinking: { type: "adaptive" },
            output_config: { effort },
            // If a safety classifier declines the request, let the API re-run it on a fallback model.
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
            system: [
              { type: "text", text: INSTRUCTIONS },
              {
                type: "text",
                text: `<market_data>\n${marketData(snapshot)}\n</market_data>`,
                cache_control: { type: "ephemeral" },
              },
            ],
            messages,
          },
          { signal },
        );
        stream.on("text", (delta) => send({ t: "text", v: delta }));
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") {
          send({ t: "error", v: "Claude declined to answer this request." });
        } else if (final.stop_reason === "max_tokens") {
          send({ t: "error", v: "The response was cut off because it hit the length limit." });
        } else if (onComplete) {
          const text = final.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
          // Saving is best-effort: the reader already has the reply, so a failure here must not turn it into an error.
          if (text) await onComplete(text).catch((err) => console.error("onComplete failed:", err));
        }
        send({ t: "done" });
      } catch (err) {
        if (!signal?.aborted) send({ t: "error", v: describeError(err) });
      } finally {
        try {
          controller.close();
        } catch {
          // Client went away.
        }
      }
    },
  });
  return new Response(body, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function describeError(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) {
    return "Claude rejected the credentials. Check ANTHROPIC_API_KEY in .env.local.";
  }
  if (err instanceof Anthropic.PermissionDeniedError) {
    return "This API key isn't allowed to use the configured Claude model.";
  }
  if (err instanceof Anthropic.NotFoundError) {
    return `Claude model "${MODEL}" was not found. Check CLAUDE_MODEL.`;
  }
  if (err instanceof Anthropic.RateLimitError) {
    return "Claude is rate limiting requests right now. Try again in a moment.";
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return "Couldn't reach the Claude API. Check your network connection.";
  }
  if (err instanceof Anthropic.APIError) {
    return `Claude API error${err.status ? ` (${err.status})` : ""}: ${err.message}`;
  }
  if (err instanceof Error && /api[_ ]?key|auth/i.test(err.message)) {
    return "No Claude credentials found. Set ANTHROPIC_API_KEY in .env.local and restart the server.";
  }
  return err instanceof Error ? err.message : "Unexpected error while calling Claude.";
}
