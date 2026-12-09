import { barGeometry, CHART_H, lineGeometry } from '../chart-geometry';

// Synthetic values only. Exact coordinates pin the arithmetic the charts are drawn from.
describe('chart geometry, exact coordinates', () => {
  it('takes the scale from the present values, not from the gaps, when the series ends in a value', () => {
    // Present values 10, 20, 15 scale 10..20; a null read as 0 would move the last point.
    const g = lineGeometry([10, 20, null, 15]);
    expect(g.endY).toBeCloseTo(60, 5);
  });

  it('joins the area of each run with a space, so the shapes stay separate', () => {
    const g = lineGeometry([1, null, 3]);
    expect(g.area).toMatch(/Z M/);
  });

  it('lays out bars in equal slots with 15% inset on each side and 70% width', () => {
    const bars = barGeometry([100, 50, 0, 200], 100, { top: 10, bottom: 110 });
    const slot = (360 - 12) / 4;
    const expectedX = [0, 1, 2, 3].map((i) => 6 + i * slot + slot * 0.15);
    bars.forEach((b, i) => {
      expect(b.x).toBeCloseTo(expectedX[i], 5);
      expect(b.width).toBeCloseTo(slot * 0.7, 5);
    });
  });

  it('scales each bar height to its value, clamped to the maximum, and stands it on the baseline', () => {
    const bars = barGeometry([100, 50, 0, 200], 100, { top: 10, bottom: 110 });
    expect(bars.map((b) => b.height)).toEqual([100, 50, 0, 100]);
    expect(bars.map((b) => b.y)).toEqual([10, 60, 110, 10]);
  });

  it('uses the default chart box when none is given', () => {
    const [bar] = barGeometry([100]);
    expect(bar.height).toBeCloseTo(CHART_H - 6 - 6, 5);
    expect(bar.y).toBeCloseTo(CHART_H - 6 - (CHART_H - 12), 5);
  });
});
