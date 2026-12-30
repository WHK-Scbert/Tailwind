# Tailwind

A personal stock research dashboard. It keeps a portfolio of tickers, pulls prices, news and earnings into a Postgres database (Neon when deployed, a local folder on your computer), and asks Claude to turn the day's news into factor scores, card scores and an on-demand deep analysis.

For personal research only. Scores are AI-generated readings of public data and may be wrong. Not financial advice.

Built from `stock-analysis-site-design.md` (the "spec"). Section numbers below refer to it.

## What you need

- Node.js 20 or newer (tested on Node 22) and npm.
- One key: a **Claude API key** (console.anthropic.com, API keys). Claude is the only paid service the app uses.
- Market data comes from Yahoo Finance with no key. Finnhub and Twelve Data are optional.

## Setup

```bash
npm install
cp .env.example .env.local      # then paste your Claude key after ANTHROPIC_API_KEY=
npm run db:migrate              # creates the tables and seeds the factor list
npm run dev                     # http://localhost:3000
```

### Where the Claude API key goes

- **On your computer:** in the file `.env.local` in this folder, on the line `ANTHROPIC_API_KEY=`. Restart `npm run dev` afterwards.
- **On Vercel:** Project, Settings, Environment Variables. Add `ANTHROPIC_API_KEY`, `APP_PASSWORD` and `DATABASE_URL` (see "Database" below), then redeploy. Or from this folder: `vercel env add ANTHROPIC_API_KEY production`.

The key is read only on the server and never sent to the browser.

### `.env.local`

| Variable | Needed | What it does |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | Claude API key. |
| `ANTHROPIC_USE_PROFILE` | Optional | Set to `1` to use an `ant auth login` sign-in on your own computer instead of a key. |
| `DATABASE_URL` | On Vercel | A Neon connection string (`postgresql://...`) keeps the data in Neon. Anything else, or nothing, uses a local Postgres folder (default `data/market-pulse.pglite`). |
| `MONTHLY_AI_BUDGET_USD` | Optional | Monthly cap for estimated Claude cost (default 15). Can be changed in Settings. |
| `APP_PASSWORD` | On Vercel | The owner code. Sign up, open Plans, choose "I run this site" and enter it: your account becomes the owner (no limits, settings, costs, accounts). |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | For payments | Turns on Stripe Checkout for Plus and Pro, and for packs of extra AI requests (optional `STRIPE_PRICE_AI_PACK`). Use a restricted key. In Stripe, add a webhook endpoint at `/api/stripe/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed` and `charge.dispute.created`. Unset: paid plans are requests the owner approves. |
| `SESSION_SECRET` | Optional | Signs the sign-in cookie. Unset: derived from the database connection string. |
| `MARKET_DATA_PROVIDER` | Optional | Unset: Yahoo Finance. `finnhub`: Finnhub and Twelve Data (needs both keys below). `fixture`: offline sample data. |
| `FINNHUB_API_KEY`, `TWELVEDATA_API_KEY` | Optional | Only for `MARKET_DATA_PROVIDER=finnhub`. |
| `ENABLE_SCHEDULER` | Optional | `true` runs the cron jobs inside `npm run dev` / `npm start`. |
| `CRON_SECRET` | For alert messages | Any long random string. Guards `/api/cron/alerts`, which checks price alerts and sends their messages. Vercel Cron sends it by itself. See "Price alert messages" below. |
| `RESEND_API_KEY`, `ALERT_EMAIL_FROM` | For alert emails | A [Resend](https://resend.com) API key, and the sender, such as `Tailwind <alerts@yourdomain.com>` on a domain verified in Resend. Without a sender, Resend's test address is used, which only delivers to your own Resend account's email. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | For push messages | Keys for browser push. Make a pair with `npx web-push generate-vapid-keys`. `VAPID_SUBJECT` is a `mailto:` address or the site's URL (default: the site's URL on Vercel). |
| `APP_URL` | Optional | The site's address, for links in alert emails. On Vercel the production address is used when unset. |

## Database

Everything the app stores is in Postgres: the portfolio and factor weights, prices, news and earnings, market briefs, scores, deep analyses, agent teams and their finished runs, settings and the Claude usage log.

- **On your computer** nothing needs setting up. The app runs Postgres inside its own process ([PGlite](https://pglite.dev)) and keeps the files in `data/market-pulse.pglite`.
- **To keep data on Vercel, or to share one set of data between your computer and Vercel,** use [Neon](https://neon.tech):
  1. Create a project at neon.tech (the free plan is enough).
  2. Press **Connect**, keep **Connection pooling** on, and copy the connection string. It starts with `postgresql://` and has `-pooler` in the host name.
  3. Set it as `DATABASE_URL`: in `.env.local` for your computer, and in Vercel under Project, Settings, Environment Variables. Redeploy.
     Or, on Vercel only: open the project's **Storage** tab, create a Neon database and connect it to the project. That sets `DATABASE_URL` for you (`POSTGRES_URL` is accepted too). Redeploy.
  4. Optional check from this folder: `npm run db:migrate` prints `Database ready: Postgres at ...` and the table list.

Tables are created on first use, so there is no migration step. Settings shows which database is in use, and the landing page warns when a Vercel deployment has no database: each server instance then has its own empty copy, so a stock you add may not show on the next page load.

Data from the earlier SQLite version (`data/market-pulse.db`) is not carried over. The file is left where it is.

## Agent team

Open **Agent team** in the header.

- A ready-made team, "Market research desk", can be run straight away: a news scout, a jobs and macro analyst, a fundamentals analyst and a risk analyst, led by a Chief Investment Officer.
- To build your own, press **New team** or **Duplicate**. Choose how many agents to deploy (1 to 8) and describe what each one goes and gets, for example "Go get the news" and "Go get job data". Each agent can have its own Claude model and can be allowed to search the web.
- Type a goal and press **Deploy**. The lead agent gives each agent an assignment, the agents work at the same time, and the lead reads every report. Where data is missing it sends that agent back with a new instruction, up to the number of follow-up rounds you set. Then it writes one briefing.
- Teams and finished runs are saved in the database, so they are there in any browser. A team you built in a browser before this change is uploaded the first time that browser opens the page.

How it is built: `lib/team/engine.ts` calls the Claude Messages API with Claude's own web search and web fetch tools. The browser drives the run one step at a time (`/api/team/plan`, `/agent`, `/review`, `/report`), so no request runs longer than one agent's turn. If Claude declines a request, the API's fallback model is tried automatically.

Cost: every agent turn and every lead step is a Claude call, by default on Claude Opus 5.5. A run of the ready-made team with follow-ups can cost a few dollars. The page shows an estimate as it goes, and the monthly budget in Settings applies.

Runs are protected by a second password, `TEAM_PASSWORD`. When it is set, the page asks for it before deploying agents and the server checks it on every step. On Vercel, runs are refused until it is set. Locally, leaving it unset asks nothing.

## Deploying to Vercel

```bash
vercel --prod
```

Then add `ANTHROPIC_API_KEY` and `APP_PASSWORD` as above and redeploy. Anyone can then create an account on the Free plan. Sign up yourself and enter `APP_PASSWORD` on the Plans page to become the owner.

Limits on Vercel:

- Without `DATABASE_URL` set to a Neon connection string, the database lives in memory. The portfolio, scores, settings and the usage log are then wiped whenever Vercel starts a fresh instance, the budget cap is not reliable, and agent teams and runs stay in the browser. Settings says which database is in use.
- The scheduler does not run. Use the refresh buttons. Price alerts are the exception: see below.
- A single agent turn must finish within 5 minutes.

### Scheduled jobs

Either set `ENABLE_SCHEDULER=true` and keep `npm run dev` (or `npm start`) running, or run them in a second terminal with `npm run jobs`. Don't do both, or jobs run twice. All times are New York time:

| Job | When (default) |
|---|---|
| Quotes | Every 15 minutes while the market is open |
| Company and market news | Every 2 hours while the market is open; re-scores a stock when new news arrives |
| Daily candles | 16:30 on weekdays |
| Earnings and weekly profile refresh | 07:00 daily |
| Market brief, then card scores | 09:00 and 12:30 on weekdays |
| Nightly card scores (Batch API, 50% off) | 22:00 Sunday to Thursday; results collected every 30 minutes |

Cron times can be changed in Settings.

### Price alert messages

When a price alert fires, Tailwind sends an email and/or a browser push message, as each person chooses under Notifications on the Radar page. Each alert fires once. Alerts are checked:

- by `GET /api/cron/alerts`, which fetches a fresh quote for every stock with a waiting alert (stocks while the US market is open, cryptocurrencies at any hour), then sends the messages. It needs `CRON_SECRET`;
- after the quotes job of the local scheduler, after "Refresh now", and when the Radar page loads.

On Vercel, something has to call `/api/cron/alerts`:

1. Set `CRON_SECRET`, `RESEND_API_KEY` (and `ALERT_EMAIL_FROM`), and the three `VAPID_*` variables in Vercel, then redeploy.
2. `vercel.json` already asks Vercel Cron to call it once a day, 10 minutes after the close (21:10 UTC, weekdays). That is all the Hobby plan allows.
3. For checks every 5 minutes, add two repository secrets on GitHub (Settings, Secrets and variables, Actions): `TAILWIND_URL` (the site address) and `CRON_SECRET` (the same value). The workflow `.github/workflows/price-alerts.yml` then calls the endpoint every 5 minutes while the market is open and every 30 minutes otherwise. GitHub can start a scheduled run a few minutes late. On Vercel Pro you can instead change the schedule in `vercel.json` to `*/5 * * * *`.

On iPhone and iPad, push messages only arrive when Tailwind was added to the Home Screen and opened from there.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server. |
| `npm run build` / `npm start` | Production build and server. |
| `npm test` | Unit tests: indicators, technical rule table, composite score, validators, cost estimate, rate limiter, and the database queries on an in-memory Postgres. |
| `npm run typecheck` | TypeScript check. |
| `npm run db:migrate` / `npm run db:seed` | Create tables / re-seed default factors and settings. |
| `npm run fetch:ticker -- MSFT` | Adds one ticker and fetches quote, candles, news and earnings, then prints counts. |
| `npm run jobs` | Runs the scheduler on its own. |
| `npm run db:demo` | Builds `data/demo.pglite` with sample data (no keys, no network). |
| `npm run dev:demo` | Starts the app on the sample database. |

### Try it without any keys

```bash
npm install
npm run dev:demo
```

This creates `data/demo.pglite` with six sample stocks (NVDA, JPM, XOM, AAPL, MSFT, UNH), made-up prices and headlines, a sample market brief and sample scores, all labelled "sample". Nothing is written by Claude, and the real database is not touched. Adding a ticker in demo mode works with made-up data; scoring falls back to code-only scores because Claude is not configured.

## Chart workspace

The **Chart** page (`/chart/[ticker]`, also in the top navigation) gives the chart the whole window, with a watchlist of your portfolio on the right and a symbol switcher: click the ticker or just start typing one, and Alt+↑ / Alt+↓ steps through the list. The same workspace also sits in the Chart tab of every stock, with a Full chart link. It is a full charting workspace (`components/chart/`), built on the open-source [Lightweight Charts](https://github.com/tradingview/lightweight-charts) library with Tailwind's own interface.

- **Timeframes and chart types:** daily, weekly and monthly bars (built from the stored daily candles); candles, hollow candles, bars, Heikin Ashi, line and area; linear, log and percent scales; range shortcuts; full screen; image download.
- **Indicators:** SMA, EMA, Bollinger Bands, Volume (with a moving average), RSI, MACD, Standard Deviation and ATR. Add as many as you like from the Indicators menu; hover a legend row to hide it, change its settings or remove it.
- **Market structure (BOS / CHoCH):** swing highs and lows are labelled HH, LH, HL and LL. A close beyond the last swing in the direction of the trend is a Break of Structure; a close beyond it against the trend is a Change of Character. Rules are in `lib/chart/structure.ts`.
- **Volume profile:** for the bars on screen (an indicator) or for a range you pick (a drawing tool), with the point of control and the 70% value area. Daily bars have no intrabar detail, so each bar's volume is spread evenly over its high-low range.
- **Drawing tools:** trend line, ray, extended line, horizontal line, horizontal ray, vertical line, rectangle, Fibonacci retracement, price range, fixed range volume profile and text. Click twice (or press, drag, release) to place; click a drawing to select it, then drag it or its handles, recolour it or press Delete. Magnet snaps to open, high, low or close. Undo with Ctrl+Z.
- **Analyze with AI:** the server rebuilds a technical snapshot from stored candles (recent bars, indicators, structure events, volume profile and your drawings), and Claude streams back a bias, key levels and a bullish and a bearish scenario. One click plots Claude's levels on the chart. It uses the same model, budget check and usage log as Ask Claude (`lib/ai/chartAnalysis.ts`, `POST /api/stocks/[ticker]/chart-analysis`).

- **Time Machine:** a second AI button. It draws a trade plan on the chart as three lines (entry, stop, target) you can drag or type, then replays the rest of the trading day 10,000 times from the stock's own 5-minute bars over the last 60 days, and runs the same plan on every real session in that window. You get the odds of target first, stop first or neither by your exit time, the price range at the exit, the average R, the history, a verdict that weighs the target's R against break-even, and a fan chart. Claude then explains the result (optional; without an API key you still get the numbers). The method follows the `trader-timemachine` skill from skills-hub.ai (day-trader-skill pack), re-implemented in TypeScript (`lib/chart/timemachine.ts`): the skill publishes no licence, so its script is not copied, and its random generator differs, so numbers will not match the Python tool exactly. The 5-minute bars are fetched from Yahoo when you press Run (`lib/data/intraday.ts`), since the app stores daily candles only.

Drawings (per ticker) and the layout are saved in the browser's localStorage, so they stay on the device you drew them on. Price history is daily, so there are no intraday timeframes.

## Research tools

Beyond the daily scores, each stock and the portfolio as a whole have tools for longer-term analysis.

| Where | What it shows | Data from |
| --- | --- | --- |
| Stock page, **Financials** tab | Up to 20 years of revenue, net income, EBITDA, free cash flow, EPS, margins, share count, cash and debt, dividends, stock-based pay and return on equity, yearly or quarterly, with 5 and 10 year growth rates | SEC filings (`data.sec.gov`, free, no key), stored for a day in `doc_cache` |
| Stock page, **Valuation** tab | Discounted cash flow calculator on free cash flow or earnings per share. Prefilled from the filings; every assumption is editable. Runs in the browser (`lib/valuation/dcf.ts`) | Financials above |
| Stock page, **Fundamentals** tab | Insider trades and six-month buy and sell totals | Yahoo Finance |
| Stock page, **Earnings** tab | Earnings call summary by Claude: themes, guidance changes, tone, company KPIs, sources. Runs only when you ask; stored in `doc_cache` | Claude with web search |
| **Radar** page | Dip Finder (fall from 52-week high, 200-day and 50-day averages, RSI), earnings calendar with beat and miss record, price alerts | Database only |
| **Holdings** page | Shares and cost per stock, value, gain, sector mix, estimated dividend income, and a portfolio review by Claude | Database, Yahoo dividend yields, Claude |
| Portfolio cards | Price above or below its 200-day average | Database only |

Notes:

- SEC data covers companies that file with the SEC in XBRL (US listings, roughly 2009 onwards). Others show "no financial history". Companies label items differently, so a single chart can be empty for one company.
- Per-share figures and share counts are adjusted for stock splits using Yahoo's split history.
- The SEC asks automated clients to identify themselves. The app sends a generic User-Agent; set `SEC_USER_AGENT` in `.env.local` to send your own (for example an app name and contact address) if requests are refused.
- Price alerts are sent by email (Resend) and browser push once they fire. See "Price alert messages".
- The portfolio review describes concentration and risks. It is told not to give buy or sell recommendations.

## How it maps to the spec

- **Pages (3):** landing page with market brief, factor chips and portfolio grid; stock detail page with Analysis, Chart, Technicals, Fundamentals, Earnings, News and Ask Claude tabs; add-stock modal with editable exposures; Settings with factors, weights, budget, schedules and the usage panel.
- **Scoring (4):** factor scores from the brief; exposures per stock; composite outlook with the spec's weights and rounding (half away from zero); confidence rules; technical score from the rule table in `lib/scoring/technical.ts`.
- **Market data (5):** `MarketDataProvider` with Yahoo Finance (default, no key) or Finnhub and Twelve Data behind a composite provider, a token bucket per provider, backoff on HTTP 429, and everything cached in the database. The landing page reads only from the database.
- **Claude (6):** four jobs in `lib/ai/jobs/`, prompts in `lib/ai/prompts/`, schemas in `lib/ai/schemas.ts`, models and prices in `lib/ai/models.ts`. Every call is logged to `ai_usage` with an estimated cost.
  - Inputs are hashed, so unchanged work is skipped.
  - The system prompt is cached.
  - The nightly pass uses the Batch API.
  - The budget guard asks for confirmation on demand and drops scheduled jobs to once a day when over the cap.
  - Web search for the brief is a Settings toggle, off by default, capped by `max_uses`.
- **Validation:** after Zod, every result goes through checks that tie scores to the input:
  - Each driver cites input news ids.
  - Each non-zero factor score links to a driver.
  - A non-zero news score needs a rated input headline.
  - Factor names must match.

  A failure is retried once with the errors listed. If it fails again, the previous result stays on screen with a stale tag.

### Where it differs from the spec

- **Structured output instead of a forced tool (6.2).** Claude Sonnet 5.5 rejects a forced `tool_choice`, so jobs use the API's structured outputs (`output_config.format`, built from the same Zod schemas) and still validate with Zod and the checks above.
- **Models.** The spec named "Sonnet" and "Haiku". The app uses `claude-sonnet-5-5` for the brief and deep analysis, and `claude-haiku-5-5` for card scores and exposures. Thinking is turned off for these short jobs. Change them in `lib/ai/models.ts`.
- **Additions:**
  - `POST /api/stocks/[ticker]/score` re-scores one stock.
  - `/api/factors` adds, renames and removes factors from Settings.
  - The card job also writes the short earnings summary shown on the Earnings tab.
  - A few extra columns: stale reasons, input hashes, evidence ids.
  - Yahoo Finance as the default data source, a Fundamentals tab, an Ask Claude chat tab and agent teams. The chat and agent teams use `claude-opus-5-5` and stream free text.

## What has and hasn't been tested

Tested on 18 Dec 2026:

- `npm run typecheck`, `npm test` and `npm run build` pass.
- Yahoo Finance, live, for AAPL: quote, 5 years of candles, profile, earnings, news, symbol search and fundamentals. Adding AAPL through the app filled every section.
- In a browser on the demo database: landing page, every stock tab, Settings, adding a ticker, and a full agent-team run on sample output (plan, four agents in parallel, one agent sent back, second review, briefing).
- Without a Claude key, every Claude feature shows a clear "not configured" message.

- The Postgres version (18 Dec 2026): the sample-data build, adding, scoring, reordering and removing a stock, every stock tab, Settings, and a sample agent-team run saved and reopened in a second browser. This ran through the `pg` driver over a real Postgres connection to a local PGlite server, and again on the local-folder and in-memory databases.

**Not tested:**

- A real Neon database. The driver and the SQL are the ones tested above, but TLS, Neon's connection pooler and waking a suspended database have not been exercised. `npm run db:migrate` with the Neon `DATABASE_URL` is the first check.
- The in-memory fallback on Vercel itself (it was only simulated locally).

- No call was made to Claude, because there was no key. That covers scoring jobs, the chat, and agent teams (streaming, web search, the lead agent's review, refusal fallback, cost figures). The first real run is the test.
- Yahoo Finance from Vercel's servers. Yahoo is unofficial and may rate-limit or block hosted traffic.
- Finnhub and Twelve Data (optional) were never called.

**Limits and prices to confirm:**

- Finnhub's free plan limits could not be confirmed (commonly reported as 60 calls a minute); the app stays under that at about 50 a minute. If an endpoint isn't on the free plan, that part fails on its own and the rest of the stock still loads (`npm run fetch:ticker` shows which part).
- Twelve Data's free plan is 8 credits a minute and 800 a day; the app uses about 7 a minute. Its pricing page did not say whether daily candles are included, and the app assumes they are.
- Claude prices in `lib/ai/models.ts` were checked on 18 Dec 2026, except the Haiku cache-read price ($0.01 per million, assumed at 10% of input) and web search ($0.01 per search). Re-check the Anthropic pricing page before relying on cost figures.
- Prompt caching only kicks in above a minimum prompt length. If `cache_read_input_tokens` stays at 0 in `ai_usage`, the system prompt is shorter than that minimum, and that costs nothing extra.

## Project layout

```
app/                pages and API routes (Next.js App Router)
components/         UI components
lib/db/             Drizzle schema, table creation, seed, Postgres client (Neon or PGlite)
lib/data/           market data providers, rate limiter, database cache
lib/scoring/        technical, exposure and composite scoring
lib/indicators.ts   SMA, EMA, RSI, MACD, Bollinger bands, support/resistance
lib/ai/             Claude client, prompts, schemas, jobs, budget
lib/team/           agent teams: shared types, engine, request helpers
proxy.ts            sign-in wall
lib/jobs/           scheduler
scripts/            CLI scripts (migrate, seed, fetch-ticker, jobs, demo)
tests/              unit tests
```
