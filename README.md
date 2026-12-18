# Tailwind

An all-in-one stock analysis dashboard with analysis from Claude.

Search any ticker and get, on one page:

- **Quote and price chart** — candlesticks with SMA 20/50 and volume, from 1 day to max history
- **Key statistics and fundamentals** — valuation, growth, margins, balance sheet, returns
- **Technical indicators** — trend, RSI, MACD, Bollinger Bands, ATR, volatility and period returns, computed from one year of daily closes
- **Analyst consensus, earnings history and news**
- **AI analysis** — Claude reads everything above and writes a report: verdict, valuation, growth, balance sheet, technicals, catalysts and risks
- **Ask Claude** — a chat panel for follow-up questions, grounded in the same data
- **Watchlist and saved reports** — kept in a Neon Postgres database when `DATABASE_URL` is set, otherwise the watchlist lives in your browser

## Getting started

Requires Node.js 22 or later.

```bash
npm install
cp .env.example .env.local   # then add your ANTHROPIC_API_KEY
npm run dev
```

Open http://localhost:3000.

### Configuration

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Claude API key. Required for the AI analysis and chat; everything else works without it. |
| `CLAUDE_MODEL` | Optional. Claude model ID, default `claude-opus-5-5`. |
| `DATABASE_URL` | Optional. [Neon](https://neon.tech) Postgres connection string. Keeps the watchlist and every finished AI report; the stock page reopens the latest saved report. Tables (`watchlist`, `reports`) are created on first use. |
| `MARKET_DATA` | Optional. Set to `demo` to use synthetic offline data instead of Yahoo Finance. Useful for UI work without network access; the UI labels it clearly as not real. |

## How it works

- **Next.js (App Router) + TypeScript + Tailwind CSS.** Pages are thin client views over JSON route handlers in `src/app/api`.
- **Market data** comes from Yahoo Finance through [`yahoo-finance2`](https://github.com/gadicc/yahoo-finance2) (`src/lib/market/yahoo.ts`). It is an unofficial API: no key needed, but it can rate-limit or change. Responses are cached in memory for one to ten minutes.
- **Indicators** are computed locally in `src/lib/indicators.ts`.
- **Claude** is called from `src/lib/claude.ts` with the official `@anthropic-ai/sdk`. Each request sends the stock's data snapshot in the system prompt (prompt-cached, so chat follow-ups reuse it) and streams the reply to the browser. Requests opt in to server-side refusal fallbacks.
- **Storage** is optional and lives in `src/lib/db.ts`, using Neon's HTTP driver (`@neondatabase/serverless`). There are no accounts: one deployment has one shared watchlist.
- **Charts** use [`lightweight-charts`](https://github.com/tradingview/lightweight-charts).

```
src/
  app/
    page.tsx                     home: search, indices, watchlist
    stock/[symbol]/page.tsx      stock dashboard
    api/search                   symbol search
    api/market                   index overview, watchlist quotes
    api/stock/[symbol]           data snapshot (+ /chart for candles)
    api/analyze, api/chat        Claude endpoints (streamed NDJSON)
    api/watchlist, api/reports   database-backed watchlist and saved reports
  components/                    chart, report, chat, search, cards
  lib/                           market providers, indicators, Claude, formatting
```

## Disclaimer

For information and education only. Nothing here is financial advice. Market data may be delayed or wrong, and AI-generated analysis can contain errors.
