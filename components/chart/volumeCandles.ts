// "Volume candles" chart type: ordinary candles whose body width follows the bar's volume,
// so heavy-volume days stand out. A Lightweight Charts custom series.
import type { CanvasRenderingTarget2D } from "fancy-canvas";
import { customSeriesDefaultOptions, type CustomData, type CustomSeriesOptions, type CustomSeriesWhitespaceData, type ICustomSeriesPaneRenderer, type ICustomSeriesPaneView, type PaneRendererCustomData, type PriceToCoordinateConverter, type Time } from "lightweight-charts";

export interface VolumeCandleData extends CustomData<Time> {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  /** Optional colour for this bar (CDC Action Zone colours the bars). Not "color": the library reserves that. */
  fill?: string;
}

export interface VolumeCandleOptions extends CustomSeriesOptions {
  upColor: string;
  downColor: string;
}

/** Thinnest candle as a share of the space per bar, for the lowest volume on screen. */
const MIN_SHARE = 0.18;
/** Widest candle, for the highest volume on screen. */
const MAX_SHARE = 0.92;

class Renderer implements ICustomSeriesPaneRenderer {
  data: PaneRendererCustomData<Time, VolumeCandleData> | null = null;
  options: VolumeCandleOptions | null = null;

  draw(target: CanvasRenderingTarget2D, toY: PriceToCoordinateConverter) {
    const data = this.data;
    const opt = this.options;
    if (!data || !opt || !data.visibleRange) return;
    const { from, to } = data.visibleRange;
    // Widths are relative to the volume of the bars on screen.
    let maxVol = 0;
    for (let i = from; i < to; i++) maxVol = Math.max(maxVol, data.bars[i]?.originalData.volume ?? 0);
    target.useBitmapCoordinateSpace(({ context: ctx, horizontalPixelRatio: hr, verticalPixelRatio: vr }) => {
      for (let i = from; i < to; i++) {
        const bar = data.bars[i];
        const d = bar?.originalData;
        if (!d || !Number.isFinite(d.open)) continue;
        const yo = toY(d.open);
        const yc = toY(d.close);
        const yh = toY(d.high);
        const yl = toY(d.low);
        if (yo === null || yc === null || yh === null || yl === null) continue;
        const up = d.close >= d.open;
        const color = d.fill ?? (up ? opt.upColor : opt.downColor);
        const share = maxVol > 0 ? MIN_SHARE + (MAX_SHARE - MIN_SHARE) * Math.sqrt(d.volume / maxVol) : 0.6;
        const w = Math.max(1, Math.round(data.barSpacing * share * hr));
        const x = Math.round(bar.x * hr);
        ctx.fillStyle = color;
        // Wick
        const wick = Math.max(1, Math.floor(hr));
        ctx.fillRect(x - Math.floor(wick / 2), Math.round(yh * vr), wick, Math.max(1, Math.round((yl - yh) * vr)));
        // Body
        const top = Math.round(Math.min(yo, yc) * vr);
        const h = Math.max(1, Math.round(Math.abs(yc - yo) * vr));
        ctx.fillRect(x - Math.floor(w / 2), top, w, h);
      }
    });
  }
}

export class VolumeCandleSeries implements ICustomSeriesPaneView<Time, VolumeCandleData, VolumeCandleOptions> {
  private readonly r = new Renderer();

  renderer() {
    return this.r;
  }
  update(data: PaneRendererCustomData<Time, VolumeCandleData>, options: VolumeCandleOptions) {
    this.r.data = data;
    this.r.options = options;
  }
  priceValueBuilder(row: VolumeCandleData) {
    return [row.high, row.low, row.close];
  }
  isWhitespace(row: VolumeCandleData | CustomSeriesWhitespaceData<Time>): row is CustomSeriesWhitespaceData<Time> {
    return (row as Partial<VolumeCandleData>).close === undefined;
  }
  defaultOptions(): VolumeCandleOptions {
    return { ...customSeriesDefaultOptions, upColor: "#34d399", downColor: "#fb7185" };
  }
}
