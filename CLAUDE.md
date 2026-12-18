# Market Pulse: notes for Claude Code

The design spec is the source of truth for behaviour. README.md lists where the code differs from it and why.

## Commands
- `npm run typecheck`, `npm test`, `npm run build`: run all three before calling a change done.
- `npm run dev:demo`: app on `data/demo.db` with sample data; needs no keys and makes no network calls.
- `npm run fetch:ticker -- AAPL`: quick live check of the data keys.

## Rules
- API keys come only from `.env.local` and are read only on the server. Never import `lib/ai/*`, `lib/data/*` or `lib/db/*` from a client component.
- The landing page must render from SQLite only. It must make no outbound calls.
- Every scoring job goes through `runStructured` in `lib/ai/client.ts`, which handles usage logging, Zod validation, the semantic check and a single retry. If a job fails, the previous result stays on screen and gets a stale tag. Never show unvalidated output.
- Two features stream free text instead: the stock chat and agent teams (`lib/team/engine.ts`). Both must still check the budget (`assertBudget`), log usage (`logUsage`) and handle `stop_reason: "refusal"`. The lead agent's plan and review are structured and validated with Zod.
- Agent teams keep no state on the server: the browser drives the run and stores teams and runs in localStorage. Each step is one request so it fits Vercel's function time limit. `lib/team/types.ts` is shared with client components, so it must not import server code.
- Claude Opus 5.5 rejects `thinking: {type: "disabled"}`, `budget_tokens`, `temperature` and a forced `tool_choice`. Leave `thinking` out and set `output_config.effort`.
- On Vercel the SQLite file lives in `/tmp` and is wiped on cold start (`lib/db/index.ts`). Do not rely on it for anything the user built by hand.
- `proxy.ts` is the password gate (`APP_PASSWORD`). Keep it in front of every route.
- Claude Sonnet 5.5 rejects a forced `tool_choice`. Use `output_config.format` (structured outputs) instead. Do not prefill assistant turns.
- Models, per-job settings and prices are in `lib/ai/models.ts`. When you change a prompt, bump `PROMPT_VERSION` so cached results are recomputed.
- Scores are integers from −5 to +5. Round half away from zero (`lib/scoring/util.ts`).
- Schema changes go in `lib/db/schema.ts` and in the hand-written DDL in `lib/db/migrate.ts`. Keep the two in step.
