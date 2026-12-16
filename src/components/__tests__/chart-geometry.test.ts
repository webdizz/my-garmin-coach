import { barGeometry, CHART_H } from '../chart-geometry';

describe('barGeometry', () => {
  it('scales bar height to the max and keeps bars inside the chart', () => {
    const bars = barGeometry([100, 0, 50]);
    expect(bars[0]?.height).toBeCloseTo(108);
    expect(bars[1]?.height).toBe(0);
    for (const b of bars) {
      expect(b.y + b.height).toBeLessThanOrEqual(CHART_H - 6 + 0.001);
    }
  });

  it('clamps values above the max', () => {
    expect(barGeometry([250], 100)[0]?.height).toBeCloseTo(108);
  });

  it('keeps bars inside a custom box that leaves room for labels', () => {
    const box = { top: 6, bottom: 74 };
    const bars = barGeometry([100, 30, 0, 95], 100, box);
    for (const b of bars) {
      expect(b.y).toBeGreaterThanOrEqual(box.top - 0.001);
      expect(b.y + b.height).toBeLessThanOrEqual(box.bottom + 0.001);
    }
    expect(bars[2]?.height).toBe(0);
    expect(bars[0]?.height).toBeCloseTo(68);
  });
});
