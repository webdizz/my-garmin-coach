import { barGeometry, CHART_H, CHART_W, lineGeometry } from '../chart-geometry';

describe('lineGeometry', () => {
  it('maps the first and last points to the chart edges', () => {
    const g = lineGeometry([1, 2, 3]);
    expect(g.path.startsWith('M6.0 ')).toBe(true);
    expect(g.endX).toBe(CHART_W - 6);
  });

  it('places the highest value near the top of the chart', () => {
    const g = lineGeometry([0, 10], { min: 0, max: 10 });
    expect(g.endY).toBe(6);
  });

  it('draws a band only when one is given', () => {
    expect(lineGeometry([1, 2]).bandY).toBeNull();
    const band = lineGeometry([1, 2], { min: 0, max: 4, band: [1, 3] });
    expect(band.bandY).not.toBeNull();
    expect(band.bandY?.height).toBeGreaterThan(0);
  });

  it('handles a single point and a flat series without dividing by zero', () => {
    expect(lineGeometry([5]).endX).toBe(CHART_W / 2);
    const flat = lineGeometry([4, 4, 4]);
    expect(Number.isFinite(flat.endY)).toBe(true);
  });

  it('returns an empty path for empty data', () => {
    const g = lineGeometry([]);
    expect(g.path).toBe('');
    expect(g.area).toBe('');
    expect(g.endY).toBe(CHART_H / 2);
  });
});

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
