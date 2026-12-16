/** Pure geometry for the mockup's SVG bar charts. No DOM, so it is unit-testable. */

export const CHART_W = 360;
export const CHART_H = 120;
const PAD = 6;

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
