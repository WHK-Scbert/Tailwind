// "Ask Claude" chat for one stock. Free-form conversation, so it does not go through
// runStructured: the reply is streamed as Markdown text. It is grounded in a snapshot of
// what the app already holds for the stock (the database) plus fundamentals, placed in the
// system prompt behind a cache breakpoint so follow-up questions reuse it.
import Anthropic from "@anthropic-ai/sdk";
import type { ChatMessage } from "../chatInput";
import { dataMode } from "../data/composite";
import { loadFundamentals } from "../data/fundamentals";
import type { Fundamentals } from "../types";
import { analysisView, earningsView, newsView, stockView, technicalsView } from "../views";
import type { Locale } from "../i18n/config";
import { replyLanguageInstruction } from "../i18n/ai";
import { getClient, logUsage, usageFromResponse } from "./client";
import { MODELS } from "./models";

export const CHAT_MODEL = MODELS.opus;
const CHAT_MAX_TOKENS = 16_000;

const INSTRUCTIONS = `You are the analyst inside Tailwind, a personal stock dashboard. The user is looking at one stock, and the app has gathered the data in <market_data> below: the latest quote, the app's own outlook scores (integers from -5 to +5) with the reason it stored, factor exposures, technical indicators computed from daily candles, earnings history, recent headlines, and company fundamentals with analyst consensus when available.

Ground everything in that data. It is the only current information you have, so when you cite a number, take it from there, and when something the user asks about is missing (a field is null, or the topic is not covered), say so plainly instead of filling the gap from memory. Your training knowledge about a company can be out of date; use it for background only and flag it as background. Headlines come with at most a short summary, so do not describe article contents you have not seen.

The reader is an individual investor who wants a clear, honest read, not a sales pitch and not a wall of hedging. Take a position where the data supports one, explain the reasoning, and be specific about what would change your mind. Give both the bull and the bear side real weight. This is analysis and education, not personalized financial advice: you do not know the user's finances, horizon or risk tolerance, so leave the decision to them. Do not repeat that caveat in every reply.

Write in GitHub-flavored Markdown and keep answers short unless asked for depth. In the fundamentals, fields named *Margin, *Growth, *Yield, returnOn* and heldBy* are fractions (0.25 means 25%), so present them as percentages; debtToEquity is already a percentage. If dataSource says the data is sample data, say so when you use it.`;

/** Everything the app holds for one stock, as stable JSON. Returns null if the ticker is not in the portfolio. */
export async function buildChatSnapshot(ticker: string): Promise<string | null> {
  const v = await stockView(ticker);
  if (!v) return null;
  const { stock, quote, score, exposures } = v;
  const tech = await technicalsView(stock.id);
  const earn = await earningsView(stock.id);
  const news = (await newsView(stock.id)).slice(0, 20);
  const analysis = await analysisView(stock.id);
  let fundamentals: Fundamentals | null = null;
  let fundamentalsNote: string | undefined;
  try {
    fundamentals = await loadFundamentals(stock.ticker);
  } catch (e) {
    fundamentalsNote = `Fundamentals could not be loaded (${(e as Error).message.slice(0, 120)}).`;
  }
  const mode = dataMode();
  const data = {
    dataSource:
      mode === "fixture"
        ? "SAMPLE DATA: synthetic prices, news, earnings and fundamentals, not real market data. Say so in your answer."
        : mode === "yahoo"
          ? "Yahoo Finance"
          : "Finnhub and Twelve Data (fundamentals from Yahoo Finance)",
    stock: { ticker: stock.ticker, name: stock.name, exchange: stock.exchange, sector: stock.sector, industry: stock.industry },
    quote: quote ? { price: quote.price, changePct: quote.changePct, fetchedAt: quote.fetchedAt } : null,
    outlookScore: score
      ? {
          outlook: score.outlook,
          subScores: { marketExposure: score.marketExposure, news: score.news, technical: score.technical, earnings: score.earnings },
          confidence: score.confidence,
          reason: score.oneLineReason,
          scoredAt: score.runAt,
          stale: v.isStale,
        }
      : null,
    factorExposures: exposures.map((e) => ({ factor: e.factor, weight: e.weight, reason: e.reason })),
    technicals:
      tech.snapshot.historyDays === 0
        ? null
        : {
            trend: tech.score.trend,
            technicalScore: tech.score.score,
            indicators: tech.reads,
            support: tech.snapshot.support,
            resistance: tech.snapshot.resistance,
            rulesApplied: tech.score.rules.filter((r) => r.applied).map((r) => ({ rule: r.rule, points: r.points })),
          },
    earnings: {
      nextReportDate: earn.nextReportDate,
      summary: earn.summary,
      quarters: earn.history.map((q) => ({
        period: q.period,
        epsActual: q.epsActual,
        epsEstimate: q.epsEstimate,
        revenueActual: q.revenueActual,
        revenueEstimate: q.revenueEstimate,
        reportDate: q.reportDate,
      })),
    },
    recentHeadlines: news.map((n) => ({ headline: n.headline, summary: n.summary || undefined, source: n.source, publishedAt: n.publishedAt })),
    latestStoredAnalysis: analysis ? { writtenAt: analysis.runAt, content: analysis.content } : null,
    fundamentals,
    fundamentalsNote,
  };
  return JSON.stringify(data, null, 1);
}

export function describeChatError(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) return "Claude rejected the API key. Check ANTHROPIC_API_KEY in .env.local (or the hosting environment) and restart.";
  if (err instanceof Anthropic.PermissionDeniedError) return "This API key is not allowed to use the chat model.";
  if (err instanceof Anthropic.NotFoundError) return `Claude model "${CHAT_MODEL}" was not found for this API key.`;
  if (err instanceof Anthropic.RateLimitError) return "Claude is rate limiting requests right now. Try again in a moment.";
  if (err instanceof Anthropic.APIConnectionError) return "Could not reach the Claude API. Check the network connection.";
  if (err instanceof Anthropic.APIError) return `Claude API error${err.status ? ` (${err.status})` : ""}: ${err.message}`;
  return err instanceof Error ? err.message : "Unexpected error while calling Claude.";
}

/**
 * Stream a reply as newline-delimited JSON events:
 *   {"t":"text","v":"…"}  {"t":"error","v":"…"}  {"t":"done"}
 * Call getClient() and assertBudget() before this, so setup problems return a normal JSON error.
 */
export function streamChatReply(opts: {
  client: Anthropic;
  snapshot: string;
  messages: ChatMessage[];
  signal?: AbortSignal;
  /** System instructions; defaults to the stock chat's. The chart analysis passes its own. */
  instructions?: string;
  /** Name the usage is logged under. */
  job?: string;
  /** XML tag the snapshot is wrapped in; the instructions refer to it by this name. */
  dataTag?: string;
  /** Events sent before Claude's text, such as computed results the page shows while Claude writes. */
  prelude?: object[];
  /** The reader's language (getLocale() in lib/i18n/server.ts). Claude answers in it. */
  locale?: Locale;
}): Response {
  const { client, snapshot, messages, signal, instructions = INSTRUCTIONS, job = "chat", dataTag = "market_data", prelude = [], locale = "en" } = opts;
  const language = replyLanguageInstruction(locale);
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: object) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          // The reader went away.
        }
      };
      for (const event of prelude) send(event);
      try {
        const stream = client.messages.stream(
          {
            model: CHAT_MODEL,
            max_tokens: CHAT_MAX_TOKENS,
            thinking: { type: "adaptive" },
            output_config: { effort: "medium" },
            system: [
              { type: "text", text: instructions },
              // Cache breakpoint after the snapshot: instructions + data are reused by follow-up questions.
              { type: "text", text: `<${dataTag}>\n${snapshot}\n</${dataTag}>`, cache_control: { type: "ephemeral" } },
              // After the breakpoint, so every language shares the cached instructions and data.
              ...(language ? [{ type: "text" as const, text: language }] : []),
            ],
            messages,
          },
          { signal },
        );
        stream.on("text", (delta) => send({ t: "text", v: delta }));
        const msg = await stream.finalMessage();
        // Logged before "done" so the function is still running when the row is written.
        await logUsage(job, CHAT_MODEL, usageFromResponse(msg.usage)).catch((e) => console.warn("[chat] usage not logged:", (e as Error).message));
        if (msg.stop_reason === "refusal") {
          send({ t: "error", v: "Claude declined to answer this request. Try rephrasing the question." });
        } else if (msg.stop_reason === "max_tokens") {
          send({ t: "error", v: "The answer was cut off because it reached the length limit. Ask for the rest, or for a shorter answer." });
        }
        send({ t: "done" });
      } catch (err) {
        if (!signal?.aborted) send({ t: "error", v: describeChatError(err) });
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed by the client.
        }
      }
    },
  });
  return new Response(body, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
