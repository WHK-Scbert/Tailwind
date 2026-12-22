"use client";
// Chart tab of the stock page: the full chart workspace (spec 3.2, extended with drawing tools,
// configurable indicators, market structure, volume profile and AI analysis).
import { ChartWorkspace, type ChartAccess } from "./chart/ChartWorkspace";

export function PriceChart({ ticker, access }: { ticker: string; access: ChartAccess }) {
  return <ChartWorkspace ticker={ticker} access={access} />;
}
