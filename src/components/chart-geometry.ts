/** Pure geometry for the mockup's SVG line and bar charts. No DOM, so it is unit-testable. */

export const CHART_W = 360;
export const CHART_H = 120;
const PAD = 6;

export interface LineOpts {
  min?: number;
  max?: number;
  /** Shaded horizontal band [low, high] in data units, e.g. a normal range. */
  band?: [number, number];
}

export interface LineGeometry {
  path: string;
  area: string;
  endX: number;
  endY: number;
  bandY: { top: number; height: number } | null;
  gridY: number[];
}

/** Map data to SVG coordinates for a line chart. Empty and single-point series are handled. */
export function lineGeometry(data: readonly number[], opts: LineOpts = {}): LineGeometry {
  const min = opts.min ?? Math.min(...data);
  const max = opts.max ?? Math.max(...data);
  const span = max - min || 1;
  const n = data.length;
  const x = (i: number) => (n <= 1 ? CHART_W / 2 : PAD + (i * (CHART_W - 2 * PAD)) / (n - 1));
  const y = (v: number) => CHART_H - PAD - ((v - min) / span) * (CHART_H - 2 * PAD);

  const pts = data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`);
  const path = pts.join(' ');
  const last = n - 1;
  const area = n ? `${path} L${x(last).toFixed(1)} ${CHART_H} L${x(0).toFixed(1)} ${CHART_H}Z` : '';

  const bandY = opts.band
    ? { top: y(opts.band[1]), height: y(opts.band[0]) - y(opts.band[1]) }
    : null;
  const gridY = [0, 1, 2, 3].map((k) => PAD + (k * (CHART_H - 2 * PAD)) / 3);

  return {
    path,
    area,
    endX: x(last),
    endY: n ? y(data[last]) : CHART_H / 2,
    bandY,
    gridY,
  };
}

export interface BarGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Vertical extent for bars: `top` is the tallest possible bar, `bottom` the baseline. */
export interface BarBox {
  top: number;
  bottom: number;
}

const DEFAULT_BAR_BOX: BarBox = { top: PAD, bottom: CHART_H - PAD };

/**
 * Bars for a 0–max series, drawn inside `box`. Zero values get zero height; the caller
 * decides how to mark them. Used by the Trends training-load and Plan week charts.
 */
export function barGeometry(
  values: readonly number[],
  max = 100,
  box: BarBox = DEFAULT_BAR_BOX
): BarGeometry[] {
  const n = values.length;
  const slot = (CHART_W - 2 * PAD) / n;
  const span = box.bottom - box.top;
  return values.map((v, i) => {
    const h = Math.max(0, Math.min(v, max) / max) * span;
    return {
      x: PAD + i * slot + slot * 0.15,
      y: box.bottom - h,
      width: slot * 0.7,
      height: h,
    };
  });
}
