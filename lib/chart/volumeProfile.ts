// Volume profile: how much volume traded at each price, over a set of bars.
// Daily bars carry no intrabar detail, so each bar's volume is spread evenly across its high-low range.
import type { Candle } from "./types";

export interface ProfileBin {
  from: number;
  to: number;
  volume: number;
  /** Volume from bars that closed at or above their open. */
  upVolume: number;
}

export interface VolumeProfile {
  bins: ProfileBin[];
  total: number;
  maxVolume: number;
  /** Point of control: the middle of the price bin with the most volume. */
  poc: number;
  /** Value area: the band around the POC holding `valueAreaPct` of the volume. */
  valueAreaHigh: number;
  valueAreaLow: number;
}

export function volumeProfile(candles: Candle[], binCount = 24, valueAreaPct = 0.7): VolumeProfile | null {
  if (candles.length === 0) return null;
  let lo = Infinity;
  let hi = -Infinity;
  for (const c of candles) {
    if (c.low < lo) lo = c.low;
    if (c.high > hi) hi = c.high;
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
  if (hi <= lo) hi = lo + Math.max(Math.abs(lo) * 1e-6, 1e-6);
  const count = Math.max(1, Math.min(200, Math.floor(binCount)));
  const step = (hi - lo) / count;
  const bins: ProfileBin[] = Array.from({ length: count }, (_, i) => ({ from: lo + i * step, to: lo + (i + 1) * step, volume: 0, upVolume: 0 }));
  for (const c of candles) {
    if (!(c.volume > 0)) continue;
    const up = c.close >= c.open;
    const range = c.high - c.low;
    const first = Math.min(count - 1, Math.max(0, Math.floor((c.low - lo) / step)));
    const last = Math.min(count - 1, Math.max(0, Math.floor((c.high - lo) / step)));
    for (let b = first; b <= last; b++) {
      const share = range <= 0 ? (b === first ? 1 : 0) : Math.max(0, Math.min(c.high, bins[b].to) - Math.max(c.low, bins[b].from)) / range;
      bins[b].volume += c.volume * share;
      if (up) bins[b].upVolume += c.volume * share;
    }
  }
  let total = 0;
  let pocIdx = 0;
  bins.forEach((b, i) => {
    total += b.volume;
    if (b.volume > bins[pocIdx].volume) pocIdx = i;
  });
  // Grow the value area from the POC, always taking the larger neighbouring bin.
  let a = pocIdx;
  let z = pocIdx;
  let acc = bins[pocIdx].volume;
  while (acc < total * valueAreaPct && (a > 0 || z < count - 1)) {
    const below = a > 0 ? bins[a - 1].volume : -1;
    const above = z < count - 1 ? bins[z + 1].volume : -1;
    if (above >= below) acc += bins[++z].volume;
    else acc += bins[--a].volume;
  }
  return { bins, total, maxVolume: bins[pocIdx].volume, poc: (bins[pocIdx].from + bins[pocIdx].to) / 2, valueAreaHigh: bins[z].to, valueAreaLow: bins[a].from };
}
