import { baseline, deviation, median, restingHrBand, trend } from '../baselines';
import { series } from '../testing';

describe('baseline', () => {
  it('averages the 7 days before asOf, excluding asOf', () => {
    // 2026-05-14..2026-05-20 = 7 values, asOf 2026-05-21 holds a value that must be ignored
    const s = series('2026-05-14', [50, 52, 48, 51, 49, 50, 52, 999]);
    const b = baseline(s, '2026-05-21');
    expect(b).toEqual({ value: 50.285714285714285, n: 7, from: '2026-05-14', to: '2026-05-20' });
  });

  it('returns null below minSamples and keeps the cutoff exact', () => {
    const three = series('2026-05-14', [50, 50, 50, null, null, null, null]);
    expect(baseline(three, '2026-05-21')).toBeNull();
    const four = series('2026-05-14', [50, 50, 50, 50, null, null, null]);
    expect(baseline(four, '2026-05-21')?.n).toBe(4);
  });

  it('skips gaps and counts only real samples', () => {
    const s = series('2026-05-14', [40, null, 60, null, 50, null, 50]);
    const b = baseline(s, '2026-05-21');
    expect(b?.n).toBe(4);
    expect(b?.value).toBe(50);
  });

  it('crosses a year boundary', () => {
    const s = series('2025-12-28', [40, 40, 40, 40, 40, 40, 40]);
    expect(baseline(s, '2026-01-04')).toEqual({
      value: 40,
      n: 7,
      from: '2025-12-28',
      to: '2026-01-03',
    });
  });

  it('honours custom days and minSamples', () => {
    const s = series('2026-05-18', [10, 20, 30]);
    expect(baseline(s, '2026-05-21', { days: 3, minSamples: 3 })?.value).toBe(20);
  });
});

describe('median', () => {
  it('returns the middle value for an odd count', () => {
    expect(median([3, 1, 2])).toBe(2);
  });

  it('returns the mean of the two middle values for an even count', () => {
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });

  it('does not mutate its input', () => {
    const values = [3, 1, 2];
    median(values);
    expect(values).toEqual([3, 1, 2]);
  });
});

describe('baseline reducer', () => {
  const s = series('2026-05-14', [10, 20, 30, 100, null, null, null]);

  it('uses the mean by default', () => {
    expect(baseline(s, '2026-05-21')?.value).toBe(40);
  });

  it('uses the given reducer for value', () => {
    expect(baseline(s, '2026-05-21', { reducer: median })?.value).toBe(25);
  });
});

describe('deviation', () => {
  it('returns absolute and percent difference', () => {
    const d = deviation(48, 51);
    expect(d.absolute).toBe(-3);
    expect(d.percent).toBeCloseTo(-5.882, 3);
  });

  it('gives a null percent for a zero baseline', () => {
    expect(deviation(5, 0)).toEqual({ absolute: 5, percent: null });
  });
});

describe('trend', () => {
  it('reports an up slope and a flat threshold', () => {
    const s = series('2026-05-15', [50, 51, 52, 53, 54, 55, 56]);
    const t = trend(s, '2026-05-21', 7, 0.1);
    expect(t?.direction).toBe('up');
    expect(t?.slope).toBeCloseTo(1, 10);
    expect(t?.n).toBe(7);
  });

  it('is flat when the slope is under the threshold', () => {
    const s = series('2026-05-15', [50, 50.01, 50, 50.01, 50, 50.01, 50]);
    expect(trend(s, '2026-05-21', 7, 0.1)?.direction).toBe('flat');
  });

  it('is down for a falling series and null with under 3 samples', () => {
    expect(
      trend(series('2026-05-15', [9, 8, 7, 6, 5, 4, 3]), '2026-05-21', 7, 0.1)?.direction
    ).toBe('down');
    expect(
      trend(series('2026-05-15', [1, 2, null, null, null, null, null]), '2026-05-21', 7, 0.1)
    ).toBeNull();
  });
});

describe('restingHrBand', () => {
  it('returns null with 3 readings and the min-max with 4', () => {
    const three = series('2026-05-14', [50, 54, 52, null, null, null, null]);
    expect(restingHrBand(three, '2026-05-21')).toBeNull();
    const four = series('2026-05-14', [50, 54, 52, 58, null, null, null]);
    expect(restingHrBand(four, '2026-05-21')).toEqual({ low: 50, high: 58, n: 4 });
  });

  it('excludes asOf and days before the 7-day window', () => {
    const s = series('2026-05-13', [99, 50, 54, 52, 58, 51, 53, 55, 1]);
    expect(restingHrBand(s, '2026-05-21')).toEqual({ low: 50, high: 58, n: 7 });
  });

  it('uses its own window per date', () => {
    const s = series('2026-05-01', [60, 61, 62, 63, 64, 65, 66, 50, 51, 52, 53, 54, 55, 56]);
    expect(restingHrBand(s, '2026-05-08')).toEqual({ low: 60, high: 66, n: 7 });
    expect(restingHrBand(s, '2026-05-15')).toEqual({ low: 50, high: 56, n: 7 });
  });
});
