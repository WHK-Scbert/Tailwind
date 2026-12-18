# Qualtrim: feature analysis

Site: https://www.qualtrim.com/ (read 18 December 2026)

## How this was researched

Only the public pages could be read: the home page, the testimonials page and one third-party comparison article. The app itself sits behind a login and a paid plan, so nothing inside it was seen. Three demo videos on the home page (Introduction, Stock Insights, DCF Calculator) could not be watched.

Each feature below is marked:

- **Stated**: Qualtrim's own site says it.
- **Third party**: a competitor's comparison page says it (Stock Unlock, which is selling an alternative, so treat it as biased).
- **Members**: mentioned in member testimonials on Qualtrim's site.

Details of how a feature works inside the app (exact inputs, layouts, formulas) are not public and are not described here.

## What Qualtrim is

A stock research platform for long-term, fundamentals-focused retail investors. Its pitch is "investing made simple": enter a ticker and see the business's financial history in charts instead of reading statements. It was created by Joseph Carlson, an investing YouTuber (third party), and claims more than 10,000 investors (stated).

Design philosophy, as described by members and the comparison page: data and charts only, with no forums, comment sections or contributor articles. Members repeatedly praise speed, low noise and "only business essentials".

## Pricing

| Plan | Price | Notes |
|---|---|---|
| Monthly | $9.99/month | 7-day free trial |
| Annual | $99/year ($8.25/month) | Two months free |

Both plans include every feature. There is no free tier and no feature gating between plans. New features are added at no extra cost (stated).

## Features

### 1. Stock analysis page

- 15+ interactive charts per stock: Price, Revenue, EBITDA, Free Cash Flow, EPS and key financial ratios. (Stated)
- 30+ years of financial history. (Stated)
- AI-generated competitive advantages and investment risks for each company. (Stated)
- "AI-powered competitive analysis". (Stated)

Why it helps: a long history in one view shows whether growth, margins and cash flow are steady, cyclical or deteriorating. A single year's number cannot show that. The AI summary of advantages and risks gives a starting list of things to verify.

### 2. Custom KPI charts

- Company-specific KPIs charted by Qualtrim's own team. (Stated: "Custom KPI charts by our team")
- A member says KPI coverage spans "every company on major indexes". (Members)

These are operating metrics that are not in standard financial statements, such as subscribers, units sold or segment revenue. The exact KPIs per company are not listed publicly.

Why it helps: KPIs are often the real drivers of a business. Revenue is the result; subscriber count or same-store sales is the cause. Members name this as a favourite feature.

### 3. DCF calculator

- Built-in discounted cash flow calculator with configurable assumptions. (Stated)
- The user enters growth expectations and a desired rate of return; the tool gives a fair value price. (Stated)
- Members use it to "set entry prices". (Members)

Why it helps: it turns an opinion about growth into a price, and makes the assumptions explicit. The desired-return input frames the question as "what price gives me my target return?" instead of "what is it worth?".

### 4. Dip Finder

- "Spot buying opportunities". (Stated)
- Members call it useful for improving a portfolio. (Members)

How it ranks or detects dips is not public. Given the watchlist feature below, it likely relates to price against a moving average or recent highs, but that is a guess.

Why it helps: it turns a list of companies the investor already likes into a short list of ones currently trading lower.

### 5. Earnings calendar

- Upcoming earnings dates. (Stated)
- Beat/miss tracking. (Stated)
- Access to historical earnings data. (Third party)

Why it helps: shows when holdings report, and whether a company has a habit of beating or missing expectations.

### 6. Earnings call transcripts

- Searchable archive of transcripts back to 2005. (Stated)
- AI-generated summaries that pull out key themes, guidance changes and management commentary. (Stated)
- A member calls the transcript summary their favourite feature because it saves reading time. (Members)

Why it helps: guidance changes and management tone often move a stock more than the reported numbers. Summaries make it practical to follow many companies.

### 7. Portfolio tracking

- Unlimited portfolios. (Stated)
- Real-time performance metrics. (Stated)
- Dividend analysis, with income calendars. (Stated; calendars are third party)
- Sector breakdown. (Stated)
- AI-powered portfolio insights. (Stated)
- Multi-currency support. (Stated)

Holdings appear to be entered by hand. The comparison page contrasts Qualtrim with a rival that syncs with brokers, which suggests Qualtrim has no broker sync. This is not confirmed.

Why it helps: shows concentration by sector, expected dividend income and how the whole portfolio is doing, next to the research on each holding.

### 8. Watchlists and alerts

- Unlimited custom watchlists. (Stated)
- Price alerts. (Stated)
- Momentum tracking, with visual indicators of price against the 200-day moving average. (Stated)
- News feed built into the watchlist. (Stated)

Why it helps: one glance shows which watched stocks are above or below their long-term trend, and alerts remove the need to check prices.

### 9. Market data and news

- Live stock prices and after-hours data. (Stated)
- Market index tracking. (Stated)
- Insider trading data. (Stated)
- Real-time news. (Stated)

### 10. Community and content

- Members-only Discord community. (Stated)
- Exclusive episodes of the Joseph Carlson Show. (Stated)
- Priority customer support. (Stated)

## What members value most

Counted from 25 testimonials on the site. These are chosen by Qualtrim, so they show what satisfied users like, not a balanced view.

| Theme | Mentions |
|---|---|
| Simple, clean, fast interface; fundamentals at a glance | Most testimonials |
| Portfolio tracking | 6 |
| DCF calculator | 4 |
| KPI charts | 4 |
| Research time cut sharply (hours to minutes) | 3 |
| Regular new features at no extra cost | 3 |
| AI analysis | 2 |
| Dip Finder | 2 |
| Transcript summaries | 1 |

The strongest signal is not any single feature. It is that a ticker search gives a clear picture of business quality in minutes, with nothing distracting on the page.

## What Qualtrim does not appear to have

Based on public pages only; some of these may exist inside the app.

- A stock screener (not listed; the comparison page presents screening as a gap, though two members say they use Qualtrim to "screen" for ideas)
- Broker sync
- Technical analysis tools, drawing tools or indicators beyond the 200-day moving average
- Backtesting or strategy testing
- An AI chat about a stock
- Analyst estimates or price targets
- Composite stock scores
- Native mobile apps (a member mentions easy access "from different devices", so the web app is responsive)
- A free tier

## Ideas for Tailwind

Tailwind already has things Qualtrim lacks: a full chart workspace with indicators, Time Machine, backtesting from plain-language rules, stock chat, a daily market brief and agent teams. Qualtrim's strength is the opposite side: long-run fundamentals presented simply.

Features worth considering, in rough order of value to an investor:

1. **Fundamentals page per stock.** Long-history charts of revenue, EBITDA, free cash flow, EPS, margins, share count and debt. This is the core of Qualtrim and the biggest gap in Tailwind.
2. **DCF calculator.** Inputs: growth rate, years, terminal multiple or terminal growth, desired return. Output: fair value against current price. Claude could propose starting assumptions and explain them.
3. **Earnings calendar with beat/miss history** for portfolio stocks.
4. **Earnings call summaries** written by Claude: key themes, guidance changes, management tone. This fits Tailwind's Claude-only design well.
5. **Dip Finder** across the user's stocks: distance from the 52-week high and from the 200-day average, ranked.
6. **Price against 200-day average badge** on each stock card.
7. **Portfolio view**: position sizes, sector breakdown, dividend income, plus a Claude review of concentration and risk.
8. **Company KPIs.** Qualtrim's team builds these by hand. Claude could extract them from filings or earnings releases, but accuracy would need checking.
9. **Price alerts.**
10. **Insider trading data.**

Items 1, 3 and 10 need a fundamentals data source. Tailwind's current data comes through `yahoo-finance2`, which covers only a few years of statements, so 30 years of history would need another provider.

## Sources

- https://www.qualtrim.com/ (home page: features, pricing)
- https://www.qualtrim.com/testimonials (member testimonials)
- https://stockunlock.com/qualtrim-alternatives.html (competitor's comparison page; biased)
