import { lineGeometry, CHART_H, CHART_W } from '../chart-geometry';

// Synthetic values only.
describe('lineGeometry with null gaps', () => {
  it('breaks the path into one segment per run of present values', () => {
    const g = lineGeometry([1, 2, null, 3, 4]);
    expect(g.path.match(/M/g)).toHaveLength(2);
    expect(g.path.startsWith('M6.0 ')).toBe(true);
    expect(g.path).toContain(' M');
  });

  it('draws no segment across a gap, and the area closes each run', () => {
    const g = lineGeometry([1, null, 3]);
    expect(g.path.split(' ').filter((t) => t.startsWith('M'))).toHaveLength(2);
    expect(g.area.match(/Z/g)).toHaveLength(2);
  });

  it('takes min and max from present values only, so a null cannot produce NaN', () => {
    const g = lineGeometry([null, 10, null, 20]);
    expect(g.path).not.toContain('NaN');
    expect(g.endY).toBeCloseTo(6, 5);
  });

  it('puts the end dot on the last present value when the series ends in a gap', () => {
    const g = lineGeometry([10, 20, null]);
    expect(g.hasEnd).toBe(true);
    expect(g.endX).toBeCloseTo(CHART_W / 2, 5);
    expect(g.endY).toBeCloseTo(6, 5);
  });

  it('has no end dot when every value is missing', () => {
    const g = lineGeometry([null, null, null]);
    expect(g.path).toBe('');
    expect(g.area).toBe('');
    expect(g.hasEnd).toBe(false);
    expect(g.endY).toBe(CHART_H / 2);
  });
});
