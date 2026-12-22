// The public front page, shown to visitors who are not signed in. Static: no database, provider or Claude calls.
// The product picture is a drawing with invented numbers, and says so.
import Link from "next/link";
import { PlanCards } from "./PlanCards";

const FEATURES: { title: string; body: string; icon: React.ReactNode }[] = [
  {
    title: "A score for every stock",
    body: "Each stock gets an outlook from −5 (strong headwind) to +5 (strong tailwind), built from the forces that move it: rates, demand, margins, regulation and more.",
    icon: <path d="M4 16a8 8 0 1 1 16 0M12 16l4-5" />,
  },
  {
    title: "A brief before the bell",
    body: "One paragraph on what changed in the market and what it means for the names you follow, with the reasoning shown.",
    icon: <path d="M5 5h14v14H5zM8.5 9.5h7M8.5 13h7M8.5 16.5h4" />,
  },
  {
    title: "Charts that keep up with you",
    body: "70 drawing tools and 30 indicators. Describe an indicator in plain words, Python or R and it is written for you.",
    icon: <path d="M4 18 9.5 11l4 3.5L20 6M15.5 6H20v4.5" />,
  },
  {
    title: "Backtests in plain words",
    body: "Write a rule the way you would say it. Tailwind asks about the cases you missed, turns it into a formula you can edit, and runs it on history.",
    icon: <path d="M4 12a8 8 0 1 0 2.5-5.8M4 4.5v4h4M12 8v4.5l3 2" />,
  },
  {
    title: "Fundamentals without the spreadsheet",
    body: "Ten years of financials from company filings, a valuation model you can adjust, earnings call summaries and a dip finder.",
    icon: <path d="M5 19V10M10 19V5M15 19v-6M20 19V8" />,
  },
  {
    title: "A research team on call",
    body: "Give a goal to a team of AI agents. A lead agent assigns the work, checks each report and sends back what is thin.",
    icon: <path d="M12 5.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM5.5 13a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM18.5 13a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM12 10.5V14M12 14l-4.7 1.2M12 14l4.7 1.2" />,
  },
];

const STEPS = [
  { n: "1", title: "Add your stocks", body: "Type a ticker. Prices, history, news and filings load in the background." },
  { n: "2", title: "Read the outlook", body: "See what is pushing each stock up or down, and how sure the reading is." },
  { n: "3", title: "Test before you act", body: "Chart it, backtest your rule, and ask follow-up questions until it holds up." },
];

/** A drawn preview of the workspace. Numbers are invented. */
function Preview() {
  // A rising price path, as [x, y] points on a 520 x 200 plot.
  const pts = [
    [0, 150], [26, 142], [52, 148], [78, 130], [104, 136], [130, 118], [156, 124], [182, 104], [208, 112], [234, 96],
    [260, 102], [286, 84], [312, 92], [338, 70], [364, 78], [390, 58], [416, 66], [442, 44], [468, 50], [494, 30], [520, 24],
  ];
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");
  const rows = [
    { t: "ALFA", name: "Sample Semiconductor", score: 4, chg: "+2.4%" },
    { t: "BRVO", name: "Sample Cloud", score: 2, chg: "+0.8%" },
    { t: "CHRL", name: "Sample Retail", score: -3, chg: "−1.6%" },
  ];
  return (
    <div className="relative" aria-hidden>
      <div className="pointer-events-none absolute -inset-10 rounded-full blur-3xl" style={{ background: "radial-gradient(closest-side, rgb(var(--glow) / 0.3), transparent)" }} />
      <div className="card relative origin-left overflow-hidden p-4 sm:p-5 lg:[transform:perspective(1400px)_rotateY(-7deg)_rotateX(3deg)]">
        <div className="flex items-center justify-between">
          <div>
            <p className="eyebrow">ALFA · Sample Semiconductor</p>
            <p className="num mt-1 text-2xl font-semibold">
              184.20 <span className="text-sm font-medium" style={{ color: "var(--pos-mid)" }}>+2.4%</span>
            </p>
          </div>
          <div className="text-right">
            <p className="eyebrow">Outlook</p>
            <p className="num mt-1 text-2xl font-semibold" style={{ color: "var(--pos-mid)" }}>
              +4
            </p>
          </div>
        </div>
        <svg viewBox="0 0 520 200" className="mt-3 w-full">
          <defs>
            <linearGradient id="pv-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--accent)" stopOpacity="0.35" />
              <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="pv-line" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="var(--accent)" />
              <stop offset="1" stopColor="var(--accent-2)" />
            </linearGradient>
          </defs>
          {[40, 90, 140].map((y) => (
            <line key={y} x1="0" x2="520" y1={y} y2={y} stroke="rgb(var(--ink) / 0.07)" />
          ))}
          <path d={`${line} L520 200 L0 200 Z`} fill="url(#pv-fill)" />
          <path d={line} fill="none" stroke="url(#pv-line)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
          <circle cx="520" cy="24" r="4.5" fill="var(--accent-2)" />
          {pts.filter((_, i) => i % 2 === 0).map(([x], i) => (
            <rect key={x} x={x + 2} width="14" y={200 - 10 - ((i * 7) % 22)} height={10 + ((i * 7) % 22)} rx="2" fill="rgb(var(--ink) / 0.09)" />
          ))}
        </svg>
        <div className="mt-3 grid gap-2">
          {rows.map((r) => (
            <div key={r.t} className="flex items-center justify-between rounded-xl border border-hair px-3 py-2 text-sm">
              <span className="flex items-baseline gap-2">
                <span className="num font-semibold">{r.t}</span>
                <span className="hidden text-xs text-fg3 sm:inline">{r.name}</span>
              </span>
              <span className="flex items-center gap-3">
                <span className="num text-xs" style={{ color: r.score > 0 ? "var(--pos-mid)" : "var(--neg-mid)" }}>
                  {r.chg}
                </span>
                <span className="num w-9 rounded-md px-1.5 py-0.5 text-center text-xs font-semibold" style={{ background: `color-mix(in srgb, ${r.score > 0 ? "var(--pos-mid)" : "var(--neg-mid)"} 18%, transparent)`, color: r.score > 0 ? "var(--pos-mid)" : "var(--neg-mid)" }}>
                  {r.score > 0 ? "+" : "−"}
                  {Math.abs(r.score)}
                </span>
              </span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-fg3">Illustration with made-up companies and numbers.</p>
      </div>
    </div>
  );
}

export function Landing() {
  return (
    <div className="space-y-24 pb-10 sm:space-y-28">
      <section className="grid items-center gap-12 pt-6 sm:pt-12 lg:grid-cols-[1.05fr_1fr]">
        <div className="rise">
          <p className="pill" style={{ "--tone": "var(--accent-2)" } as React.CSSProperties}>
            <span aria-hidden className="live-dot on" />
            Stock research with an AI analyst built in
          </p>
          <h1 className="serif mt-6 text-5xl leading-[1.04] sm:text-6xl xl:text-7xl">
            Know which way <span className="brand-text italic" style={{ color: "transparent", backgroundClip: "text" }}>the wind</span> is blowing.
          </h1>
          <p className="mt-6 max-w-xl text-lg text-fg2">
            Tailwind reads the news, filings and price action behind every stock you follow, and tells you in plain words what is helping it and what is holding it back.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/signup" className="btn btn-primary !px-6 !py-3 !text-base">
              Start free
            </Link>
            <Link href="/login" className="btn !px-5 !py-3 !text-base" style={{ color: "var(--text)" }}>
              Sign in
            </Link>
          </div>
          <p className="mt-4 text-sm text-fg3">Free plan, no card needed. Research tool, not financial advice.</p>
        </div>
        <Preview />
      </section>

      <section aria-labelledby="features-h">
        <div className="mx-auto max-w-2xl text-center">
          <p className="eyebrow">What you get</p>
          <h2 id="features-h" className="serif mt-3 text-4xl sm:text-5xl">
            One workspace, from first look to tested idea
          </h2>
        </div>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="card card-hover p-6">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: "color-mix(in srgb, var(--accent) 16%, transparent)" }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  {f.icon}
                </svg>
              </span>
              <h3 className="mt-4 text-base font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-fg2">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="how-h" className="card relative overflow-hidden p-8 sm:p-12">
        <div aria-hidden className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full blur-3xl" style={{ background: "radial-gradient(closest-side, rgb(var(--glow) / 0.22), transparent)" }} />
        <div className="relative">
          <p className="eyebrow">How it works</p>
          <h2 id="how-h" className="serif mt-3 text-4xl">
            Three steps, a few minutes
          </h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-3">
            {STEPS.map((s) => (
              <li key={s.n}>
                <span className="num flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold" style={{ background: "linear-gradient(135deg, var(--accent), var(--accent-2))", color: "var(--on-accent)" }}>
                  {s.n}
                </span>
                <h3 className="mt-4 text-base font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-fg2">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="plans-h">
        <div className="mx-auto max-w-2xl text-center">
          <p className="eyebrow">Plans</p>
          <h2 id="plans-h" className="serif mt-3 text-4xl sm:text-5xl">
            Start free
          </h2>
          <p className="mt-3 text-fg2">Move up when you follow more stocks or want more AI research each day.</p>
        </div>
        <div className="mt-10">
          <PlanCards account={null} />
        </div>
      </section>

      <section className="text-center">
        <h2 className="serif text-4xl sm:text-5xl">See what is behind your stocks.</h2>
        <div className="mt-6">
          <Link href="/signup" className="btn btn-primary !px-7 !py-3 !text-base">
            Create free account
          </Link>
        </div>
      </section>
    </div>
  );
}
