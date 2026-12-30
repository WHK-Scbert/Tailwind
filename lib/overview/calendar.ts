// US economic calendar: the scheduled releases that move markets, from the agencies' own published
// schedules. Pure data and date maths, shared with client components; no network.
//
// Sources (checked 30 December 2026):
// - FOMC meetings: federalreserve.gov/monetarypolicy/fomccalendars.htm (2027 schedule revised 12 Nov 2026)
// - BLS (jobs, CPI, PPI, JOLTS): bls.gov/schedule/2027
// - BEA (GDP, personal income and outlays, now released together): bea.gov/news/schedule
// - Census (retail sales, durable goods, housing starts, new home sales, trade) and Fed (industrial production):
//   the FY2027 Principal Federal Economic Indicators calendar
// - NYSE holidays: NYSE Group announcement of 22 December 2026
// The schedule runs to the end of 2027. Extend SCHEDULE when the agencies publish 2028.

export type Importance = "high" | "medium";

export interface EconEvent {
  /** New York date, YYYY-MM-DD. */
  date: string;
  /** New York time, HH:MM (24h). Empty for all-day items such as holidays. */
  time: string;
  name: string;
  /** What period the release covers, e.g. "December 2026" or "Q4 2026, advance estimate". */
  period?: string;
  importance: Importance;
  kind: "fed" | "jobs" | "inflation" | "growth" | "consumer" | "housing" | "business" | "holiday" | "earnings";
  /** Where the release is published. */
  source?: string;
  /** For earnings rows: the ticker. */
  ticker?: string;
}

interface Series {
  name: string;
  time: string;
  importance: Importance;
  kind: EconEvent["kind"];
  source: string;
  /** date -> period covered */
  dates: Record<string, string>;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Release dates in 2027 where each release covers the month before (day of month per month, Jan..Dec). */
function monthly(year: number, days: number[], lag = 1): Record<string, string> {
  const out: Record<string, string> = {};
  days.forEach((day, i) => {
    const ref = new Date(Date.UTC(year, i - lag, 1));
    out[`${year}-${String(i + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`] = `${MONTHS[ref.getUTCMonth()]} ${ref.getUTCFullYear()}`;
  });
  return out;
}

const BLS = "https://www.bls.gov/schedule/2027/";
const BEA = "https://www.bea.gov/news/schedule";
const CENSUS = "https://www.census.gov/economic-indicators/calendar-listview.html";
const FED = "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm";

const GDP_STAGE = ["advance", "second", "third"];
function gdp(): Record<string, string> {
  const days = [28, 25, 31, 29, 27, 25, 29, 25, 30, 28, 24, 22];
  const out: Record<string, string> = {};
  days.forEach((day, i) => {
    // January to March cover Q4 2026, April to June Q1 2027, and so on.
    const q = Math.floor(i / 3);
    const quarter = q === 0 ? "Q4 2026" : `Q${q} 2027`;
    out[`2027-${String(i + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`] = `${quarter}, ${GDP_STAGE[i % 3]} estimate`;
  });
  return out;
}

const JOLTS: Record<string, string> = {
  "2027-01-05": "November 2026",
  "2027-02-02": "December 2026",
  "2027-03-09": "January 2027",
  "2027-03-30": "February 2027",
  "2027-05-04": "March 2027",
  "2027-06-02": "April 2027",
  "2027-06-29": "May 2027",
  "2027-08-03": "June 2027",
  "2027-08-31": "July 2027",
  "2027-10-05": "August 2027",
  "2027-11-02": "September 2027",
  "2027-12-01": "October 2027",
};

const SCHEDULE: Series[] = [
  { name: "Jobs report (nonfarm payrolls, unemployment rate)", time: "08:30", importance: "high", kind: "jobs", source: BLS, dates: monthly(2027, [8, 5, 5, 2, 7, 4, 2, 6, 3, 8, 5, 3]) },
  { name: "Consumer price index (CPI)", time: "08:30", importance: "high", kind: "inflation", source: BLS, dates: monthly(2027, [13, 11, 10, 13, 12, 10, 14, 11, 14, 14, 10, 10]) },
  { name: "Producer price index (PPI)", time: "08:30", importance: "medium", kind: "inflation", source: BLS, dates: monthly(2027, [14, 12, 12, 14, 13, 11, 15, 10, 10, 15, 12, 15]) },
  { name: "Job openings (JOLTS)", time: "10:00", importance: "medium", kind: "jobs", source: BLS, dates: JOLTS },
  { name: "GDP", time: "08:30", importance: "high", kind: "growth", source: BEA, dates: gdp() },
  { name: "Personal income and spending (PCE inflation)", time: "08:30", importance: "high", kind: "inflation", source: BEA, dates: monthly(2027, [28, 25, 31, 29, 27, 25, 29, 25, 30, 28, 24, 22]) },
  { name: "Retail sales", time: "08:30", importance: "high", kind: "consumer", source: CENSUS, dates: monthly(2027, [15, 17, 16, 16, 14, 16, 16, 16, 16, 15, 16, 15]) },
  { name: "Durable goods orders", time: "08:30", importance: "medium", kind: "business", source: CENSUS, dates: monthly(2027, [27, 25, 25, 27, 27, 25, 28, 25, 27, 27, 24, 22]) },
  { name: "Housing starts and permits", time: "08:30", importance: "medium", kind: "housing", source: CENSUS, dates: monthly(2027, [20, 18, 17, 20, 18, 17, 20, 17, 21, 19, 17, 16]) },
  { name: "New home sales", time: "10:00", importance: "medium", kind: "housing", source: CENSUS, dates: monthly(2027, [27, 24, 23, 23, 25, 24, 26, 24, 24, 26, 24, 22]) },
  { name: "Industrial production", time: "09:15", importance: "medium", kind: "business", source: "https://www.federalreserve.gov/releases/g17/", dates: monthly(2027, [15, 17, 15, 15, 17, 16, 16, 17, 16, 18, 17, 16]) },
  { name: "Trade balance", time: "08:30", importance: "medium", kind: "business", source: CENSUS, dates: monthly(2027, [7, 4, 9, 6, 5, 9, 7, 5, 8, 6, 4, 7], 2) },
];

/** FOMC meetings: [first day, decision day, has economic projections]. The October 2027 meeting is a strategy review with no rate decision. */
const FOMC: [string, string, boolean, boolean][] = [
  ["2027-01-26", "2027-01-27", false, true],
  ["2027-03-16", "2027-03-17", true, true],
  ["2027-04-27", "2027-04-28", false, true],
  ["2027-06-08", "2027-06-09", true, true],
  ["2027-07-27", "2027-07-28", false, true],
  ["2027-09-14", "2027-09-15", true, true],
  ["2027-10-26", "2027-10-27", false, false],
  ["2027-11-16", "2027-11-17", true, true],
];

/** NYSE full-day closures and early closes. */
const HOLIDAYS: Record<string, string> = {
  "2027-01-01": "New Year's Day: US stock market closed",
  "2027-01-18": "Martin Luther King Jr. Day: US stock market closed",
  "2027-02-15": "Washington's Birthday: US stock market closed",
  "2027-03-26": "Good Friday: US stock market closed",
  "2027-05-31": "Memorial Day: US stock market closed",
  "2027-06-18": "Juneteenth (observed): US stock market closed",
  "2027-07-05": "Independence Day (observed): US stock market closed",
  "2027-09-06": "Labor Day: US stock market closed",
  "2027-11-25": "Thanksgiving: US stock market closed",
  "2027-11-26": "Day after Thanksgiving: US stock market closes early at 1:00 PM",
  "2027-12-24": "Christmas (observed): US stock market closed",
};

/** Federal holidays that move the Thursday jobless-claims release to Wednesday. */
const CLAIMS_MOVED = new Set(["2027-11-25"]);

/** Last date the built-in schedule covers. */
export const SCHEDULE_ENDS = "2027-12-31";

function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function fixedEvents(): EconEvent[] {
  const out: EconEvent[] = [];
  for (const s of SCHEDULE) {
    for (const [date, period] of Object.entries(s.dates)) out.push({ date, time: s.time, name: s.name, period, importance: s.importance, kind: s.kind, source: s.source });
  }
  // Minutes of the December 2026 meeting, three weeks after it.
  out.push({ date: "2026-12-30", time: "14:00", name: "Fed minutes (December meeting)", importance: "medium", kind: "fed", source: FED });
  for (const [start, decision, sep, policy] of FOMC) {
    out.push({ date: start, time: "", name: "Fed meeting begins", importance: "medium", kind: "fed", source: FED });
    if (policy) {
      out.push({ date: decision, time: "14:00", name: sep ? "Fed rate decision and projections" : "Fed rate decision", importance: "high", kind: "fed", source: FED });
      out.push({ date: decision, time: "14:30", name: "Fed chair press conference", importance: "high", kind: "fed", source: FED });
      out.push({ date: addDays(decision, 21), time: "14:00", name: "Fed minutes", period: `${MONTHS[Number(decision.slice(5, 7)) - 1]} meeting`, importance: "medium", kind: "fed", source: FED });
    } else {
      out.push({ date: decision, time: "", name: "Fed strategy meeting ends (no rate decision)", importance: "medium", kind: "fed", source: FED });
    }
  }
  for (const [date, name] of Object.entries(HOLIDAYS)) out.push({ date, time: "", name, importance: "high", kind: "holiday", source: "https://www.nyse.com/markets/hours-calendars" });
  return out;
}

/** Weekly jobless claims: every Thursday at 8:30, a day earlier when Thursday is a federal holiday. */
function claims(from: string, to: string): EconEvent[] {
  const out: EconEvent[] = [];
  let d = from;
  while (new Date(`${d}T00:00:00Z`).getUTCDay() !== 4) d = addDays(d, 1);
  for (; d <= to; d = addDays(d, 7)) {
    const date = CLAIMS_MOVED.has(d) ? addDays(d, -1) : d;
    out.push({ date, time: "08:30", name: "Weekly jobless claims", importance: "medium", kind: "jobs", source: "https://www.dol.gov/ui/data.pdf" });
  }
  return out;
}

const ORDER = (a: EconEvent, b: EconEvent) =>
  a.date.localeCompare(b.date) || (a.time || "00:00").localeCompare(b.time || "00:00") || (a.importance === b.importance ? 0 : a.importance === "high" ? -1 : 1) || a.name.localeCompare(b.name);

/** Events from `from` to `to` inclusive (New York dates), soonest first. */
export function eventsBetween(from: string, to: string, extra: EconEvent[] = []): EconEvent[] {
  return [...fixedEvents(), ...claims(from, to <= SCHEDULE_ENDS ? to : SCHEDULE_ENDS), ...extra].filter((e) => e.date >= from && e.date <= to).sort(ORDER);
}

/** Events in the `days` days starting on `today`. */
export function upcomingEvents(today: string, days: number, extra: EconEvent[] = []): EconEvent[] {
  return eventsBetween(today, addDays(today, days - 1), extra);
}

/** Group events by date, keeping order. */
export function byDay(events: EconEvent[]): { date: string; events: EconEvent[] }[] {
  const out: { date: string; events: EconEvent[] }[] = [];
  for (const e of events) {
    const last = out[out.length - 1];
    if (last && last.date === e.date) last.events.push(e);
    else out.push({ date: e.date, events: [e] });
  }
  return out;
}

/** "08:30" -> "8:30 AM ET". */
export function timeLabel(time: string): string {
  if (!time) return "All day";
  const [h, m] = time.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"} ET`;
}

/** One line per event, for Claude's market brief. */
export function calendarForPrompt(events: EconEvent[]): string {
  return events.map((e) => `${e.date} ${e.time ? timeLabel(e.time) : "all day"}: ${e.name}${e.period ? ` (${e.period})` : ""}${e.ticker ? ` [${e.ticker}]` : ""}`).join("\n");
}
