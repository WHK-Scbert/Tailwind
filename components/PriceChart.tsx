"use client";
// Chart tab of the stock page: the full chart workspace (spec 3.2, extended with drawing tools,
// configurable indicators, market structure, volume profile and AI analysis).
import { ChartWorkspace } from "./chart/ChartWorkspace";

export function PriceChart({ ticker }: { ticker: string }) {
  return <ChartWorkspace ticker={ticker} />;
}
