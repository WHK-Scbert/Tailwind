// The words of an alert message, the same in an email and a push notification. Pure, so it is tested directly.
import type { FiredAlert } from "./types";

const money = (n: number) => (n >= 1 ? n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : n.toPrecision(4));

export function alertLine(a: FiredAlert): string {
  const verb = a.direction === "above" ? "rose to" : "fell to";
  return `${a.ticker} ${verb} ${money(a.price)}, ${a.direction === "above" ? "at or above" : "at or below"} your level of ${money(a.level)}.`;
}

export function alertSubject(list: FiredAlert[]): string {
  if (list.length === 1) {
    const a = list[0];
    return `${a.ticker} is ${a.direction === "above" ? "above" : "below"} ${money(a.level)}`;
  }
  const tickers = [...new Set(list.map((a) => a.ticker))];
  return `${list.length} price alerts fired: ${tickers.slice(0, 4).join(", ")}${tickers.length > 4 ? "…" : ""}`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function alertEmail(list: FiredAlert[], radarUrl: string | null): { subject: string; text: string; html: string } {
  const lines = list.map((a) => alertLine(a) + (a.note ? ` Your note: ${a.note}` : ""));
  const footer = "Each alert fires once. Set a new level on the Radar page to be told again. Turn these emails off under Notifications on the Radar page.";
  const text = [...lines, "", radarUrl ? `Open Radar: ${radarUrl}` : "", "", footer].filter((l, i, all) => l || all[i - 1]).join("\n");
  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.5;color:#111">
<ul style="padding-left:18px">${list
    .map((a) => `<li style="margin-bottom:8px"><strong>${esc(alertLine(a))}</strong>${a.note ? `<br><span style="color:#555">${esc(a.note)}</span>` : ""}</li>`)
    .join("")}</ul>
${radarUrl ? `<p><a href="${esc(radarUrl)}">Open Radar</a></p>` : ""}
<p style="color:#777;font-size:12px">${esc(footer)}</p></div>`;
  return { subject: alertSubject(list), text, html };
}

/** Push payload read by public/sw.js. */
export function alertPush(list: FiredAlert[]): { title: string; body: string; url: string; tag: string } {
  return {
    title: alertSubject(list),
    body: list.length === 1 ? alertLine(list[0]) + (list[0].note ? ` ${list[0].note}` : "") : list.map(alertLine).join("\n"),
    url: "/radar",
    tag: list.length === 1 ? `alert-${list[0].id}` : `alerts-${list[0].id}`,
  };
}
