# Tailwind: notes for Claude Code

The design spec is the source of truth for behaviour. README.md lists where the code differs from it and why.

## Commands
- `npm run typecheck`, `npm test`, `npm run build`: run all three before calling a change done.
- `npm run dev:demo`: app on `data/demo.pglite` with sample data; needs no keys and makes no network calls.
- `npm run fetch:ticker -- AAPL`: quick live check of the data keys.

## Rules
- API keys come only from `.env.local` and are read only on the server. Never import `lib/ai/*`, `lib/data/*` or `lib/db/*` from a client component.
- The landing page must render from the database only. It must make no outbound calls to a data provider or to Claude.
- The public front page (`components/Landing.tsx`, data from `lib/landing.ts`) shows stored prices and headlines of the first stocks in the database to visitors who are not signed in. It must never show anything tied to an account.
- Light is the default theme. Dark applies only when the visitor chose it (`components/ThemeToggle.tsx`).
- Every scoring job goes through `runStructured` in `lib/ai/client.ts`, which handles usage logging, Zod validation, the semantic check and a single retry. If a job fails, the previous result stays on screen and gets a stale tag. Never show unvalidated output.
- Two features stream free text instead: the stock chat and agent teams (`lib/team/engine.ts`). Both must still check the budget (`assertBudget`), log usage (`logUsage`) and handle `stop_reason: "refusal"`. The lead agent's plan and review are structured and validated with Zod.
- The browser drives an agent team run, one request per step, so each fits Vercel's function time limit. Teams and finished runs are saved through `/api/team/store` (`lib/team/store.ts`, table `team_docs`), with a copy in localStorage. `lib/team/types.ts` is shared with client components, so it must not import server code.
- Claude Opus 5.5 rejects `thinking: {type: "disabled"}`, `budget_tokens`, `temperature` and a forced `tool_choice`. Leave `thinking` out and set `output_config.effort`.
- The database is Postgres (`lib/db/index.ts`): Neon through `pg` when `DATABASE_URL` is a `postgres://` URL, otherwise PGlite (a local folder, or memory in tests and on Vercel). Every database call is async: a missing `await` fails silently, for example a budget check that never runs or a response that serialises a Promise as `{}`.
- Postgres returns `count(*)` and integer sums as strings. Map every aggregate with `.mapWith(Number)`.
- Each query is a network round trip in production. Insert rows in batches and avoid a query per row.
- `proxy.ts` is the sign-in wall. Only `/`, `/login`, `/signup`, `/plans`, `/api/auth/*` and `/api/stripe/webhook` are public; a new public path must be added there on purpose. It checks the session cookie (`lib/auth/session.ts`) and passes the account id on in a request header that only it may set.
- Accounts are in `lib/auth/users.ts` (table `users`). Server code gets the account with `uid()` from `lib/auth/current.ts`. Outside a request (tests, scripts, scheduled jobs) `uid()` is 0, which means "everything": it sees every stock and owns rows stored before accounts existed.
- Market data (stocks, quotes, candles, news, scores, analyses) is shared by all accounts. Personal data is per account: the watchlist (`user_stocks`), `holdings`, `price_alerts`, `team_docs` (teams, runs, backtest strategies) and the portfolio review. Every query on personal data filters by `uid()`. Use `listStocks()` for the account's watchlist and `allStocks()` only in jobs that refresh market data.
- Plans and limits are in `lib/plans.ts` (shared with client components, so no server imports). `assertBudget` counts each on-demand Claude request against the account's daily allowance, and `addStock` enforces the watchlist size. Site settings, the factor list, costs and the accounts list are for the owner plan only (`requireOwner`). `APP_PASSWORD` is the owner code, entered on the Plans page. Payment is Stripe (`lib/billing/stripe.ts`), switched on by `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. Without them a paid plan is a request the owner approves.
- The AI cap (`assertBudget`, `chargeAiRequest`): the owner is never stopped and never asked to confirm. Every other account is stopped hard when its daily allowance is used up, or when the site is past the monthly budget, unless it has bought AI requests left (`users.ai_credits`). Plus and Pro buy a pack (`AI_PACK` in `lib/plans.ts`) through Stripe Checkout in payment mode (`startAiPack`). Only the webhook adds a pack (`grantAiPack`), once per Checkout Session (table `credit_purchases`).
- With Stripe on, only the webhook (`/api/stripe/webhook`, signature checked on the raw body) changes a paying account's plan, through `syncSubscription`, which reads the subscription from Stripe again each time. Never set a plan from the Checkout success page, never pass `payment_method_types`, and never put a Stripe key in code.
- Deep research (`lib/research/engine.ts`, Research tab) follows Claude's deep research skill: plan the angles, one web researcher per angle, one report writer. The browser drives it, one request per step. Only the plan step checks the plan and the budget; it issues a signed ticket (`signValue` in `lib/auth/session.ts`) that the later steps require. `lib/research/types.ts` is shared with client components.
- Claude Sonnet 5.5 rejects a forced `tool_choice`. Use `output_config.format` (structured outputs) instead. Do not prefill assistant turns.
- Models, per-job settings and prices are in `lib/ai/models.ts`. When you change a prompt, bump `PROMPT_VERSION` so cached results are recomputed.
- Scores are integers from −5 to +5. Round half away from zero (`lib/scoring/util.ts`).
- Schema changes go in `lib/db/schema.ts` and in the hand-written DDL in `lib/db/migrate.ts`. Keep the two in step.
- Financial history comes from SEC filings (`lib/financials/edgar.ts`) and is cached in `doc_cache` (`lib/data/docCache.ts`), which also stores the earnings call summary and portfolio review. Use `data.sec.gov` and `efts.sec.gov` only: `www.sec.gov` refuses a generic User-Agent. Never put a person's name or email in the User-Agent in code.
- The Radar page (`lib/radar.ts`) follows the landing page rule: database only, no provider or Claude calls.
- `lib/financials/types.ts`, `lib/insights/types.ts`, `lib/valuation/dcf.ts` and `lib/dips.ts` are shared with client components, so they must not import server code.
- Agent team runs need `TEAM_PASSWORD` (`lib/team/access.ts`), checked on the server in `readTeamBody` for every `/api/team` run route. On Vercel with the variable unset, runs are refused. Never put the password value in code: the repository is public.
- The Chart page opens any ticker, on or off the watchlist. Candles come from `/api/chart/candles` (`lib/chart/candles.ts`): the database for a followed stock, otherwise the data provider, kept in `doc_cache`. What a plan allows on the chart is `chartIndicators` and `chartTools` in `lib/plans.ts`. The Free plan gets the drawing tools and 2 indicators; AI analysis, Time Machine, backtests and custom indicators open the plans dialog (`components/chart/UpgradeDialog.tsx`) and are also refused on the server (`requireChartTools`). AI analysis and the Time Machine read stored data, so they still need the stock on the watchlist.
- Custom chart indicators (`lib/chart/customIndicator.ts`, shared with client components) are JavaScript written by Claude (`lib/chart/indicatorWriter.ts`, job `indicator`) or by the user. The server never runs that code: it only checks it as text. The browser runs it in a Web Worker (`components/chart/runIndicator.ts`). Indicators are kept in localStorage only, so one person's code never runs in another person's browser.
- Drawing tools are listed once, in `TOOL_GROUPS` in `lib/chart/types.ts`. A new tool needs an entry there and a painter in `components/chart/moreDrawings.ts`.

## Cryptocurrencies

- A cryptocurrency is a ticker in the form `BTC-USD` (`isCrypto` in `lib/asset.ts`, pure, shared with client code). Check tickers with `validTicker`, not a local regex.
- `getProvider()` wraps every provider in `CryptoAwareProvider`: crypto quotes, candles, profile, news and search come from Yahoo Finance (the sample provider in demo mode), whatever serves stocks. A cryptocurrency has no earnings, fundamentals, financials, valuation or insiders: the stock page leaves those tabs out and the score shares the earnings weight among the other three (`weightsFor`).
- The app is analysis only. No trading, wallet or transfer features.

## Languages (English and Thai)

- The app speaks English and Thai (`lib/i18n/config.ts`). The language is the `tailwind-lang` cookie, set by `components/LanguageSwitcher.tsx` in the header; with no cookie the browser's Accept-Language decides, then English. It is not stored on the account.
- Strings live in `lib/i18n/dictionaries/` (`en.ts` is the source, `th.ts` must match it: the `Dictionary` type and `tests/i18n.test.ts` fail on a missing key or a lost `{placeholder}`). Fill placeholders with `fmt()`.
- Server components: `const { locale, d } = await getI18n()` from `lib/i18n/server.ts`. Client components: `const { d } = useI18n()` from `components/I18nProvider.tsx`. Never import `lib/i18n/server.ts` from a client component.
- New user-facing text goes in both dictionaries. Tickers, product names and abbreviations such as RSI and EPS stay in English in Thai text.
- Nav labels are looked up by path in `d.nav.links`, so a new nav link needs only an entry there (English label is the fallback).
- AI replies: pass `locale: await getLocale()` to `streamChatReply`; for other prompts append `replyLanguageInstruction(locale)` (`lib/i18n/ai.ts`) after the cache breakpoint. Read the locale before starting a stream. Shared AI output stored for every account (scores, stock cards, the market brief, deep research) stays in English.
- Thai glyphs come from Noto Sans Thai, which sits in every font stack in `app/globals.css`; `:lang(th)` rules there loosen line height and drop letter-spacing.
- To add a language (Chinese is planned), follow the steps at the top of `lib/i18n/config.ts`.
