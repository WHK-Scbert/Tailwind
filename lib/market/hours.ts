// US market-hours helpers (America/New_York). Holidays are not modelled in v1.
export const MARKET_TZ = "America/New_York";

export function nyParts(d = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: MARKET_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  });
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    hour: Number(p.hour) % 24,
    minute: Number(p.minute),
    weekday: p.weekday as string,
  };
}

export function isWeekday(d = new Date()) {
  const w = nyParts(d).weekday;
  return w !== "Sat" && w !== "Sun";
}

export function isMarketOpen(d = new Date()) {
  if (!isWeekday(d)) return false;
  const { hour, minute } = nyParts(d);
  const mins = hour * 60 + minute;
  return mins >= 9 * 60 + 30 && mins < 16 * 60;
}

/** Today's date in New York, YYYY-MM-DD. */
export function nyToday(d = new Date()) {
  return nyParts(d).date;
}

export function formatNyTime(iso: string | Date) {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-US", { timeZone: MARKET_TZ, hour: "numeric", minute: "2-digit" }).format(d) + " ET";
}

export function formatNyDate(iso: string | Date) {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-US", { timeZone: MARKET_TZ, weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(d);
}

export function formatNyDateTime(iso: string | Date) {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-US", { timeZone: MARKET_TZ, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(d) + " ET";
}
