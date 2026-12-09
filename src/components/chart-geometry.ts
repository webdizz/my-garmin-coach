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
  /** False when there is no present value to put the end dot on. */
  hasEnd: boolean;
  bandY: { top: number; height: number } | null;
  gridY: number[];
}

/**
 * Map data to SVG coordinates for a line chart. `null` is a gap: the line breaks there and the
 * min/max come from the present values only. Empty and single-point series are handled.
 */
export function lineGeometry(data: readonly (number | null)[], opts: LineOpts = {}): LineGeometry {
  const present = data.filter((v): v is number => v !== null);
  const min = opts.min ?? (present.length ? Math.min(...present) : 0);
  const max = opts.max ?? (present.length ? Math.max(...present) : 1);
  const span = max - min || 1;
  const n = data.length;
  const x = (i: number) => (n <= 1 ? CHART_W / 2 : PAD + (i * (CHART_W - 2 * PAD)) / (n - 1));
  const y = (v: number) => CHART_H - PAD - ((v - min) / span) * (CHART_H - 2 * PAD);

  // Consecutive present values form one run; each run is drawn as its own segment.
  const runs: { i: number; v: number }[][] = [];
  let run: { i: number; v: number }[] = [];
  data.forEach((v, i) => {
    if (v === null) {
      if (run.length) runs.push(run);
      run = [];
    } else {
      run.push({ i, v });
    }
  });
  if (run.length) runs.push(run);

  const segment = (r: { i: number; v: number }[]) =>
    r.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');
  const path = runs.map(segment).join(' ');
  const area = runs
    .map((r) => {
      const first = r[0].i;
      const lastI = r[r.length - 1].i;
      return `${segment(r)} L${x(lastI).toFixed(1)} ${CHART_H} L${x(first).toFixed(1)} ${CHART_H}Z`;
    })
    .join(' ');

  const bandY = opts.band
    ? { top: y(opts.band[1]), height: y(opts.band[0]) - y(opts.band[1]) }
    : null;
  const gridY = [0, 1, 2, 3].map((k) => PAD + (k * (CHART_H - 2 * PAD)) / 3);

  // The end dot sits on the last present value; with no present values there is no dot.
  // Stryker disable next-line ArithmeticOperator: equivalent; x() ignores the index for 0 or 1 points
  const endIndex = runs.length ? runs[runs.length - 1][runs[runs.length - 1].length - 1].i : n - 1;
  const endValue = runs.length ? runs[runs.length - 1][runs[runs.length - 1].length - 1].v : null;

  return {
    path,
    area,
    endX: x(endIndex),
    endY: endValue === null ? CHART_H / 2 : y(endValue),
    hasEnd: endValue !== null,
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
