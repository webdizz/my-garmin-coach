import { trendsSeries } from '../screens';
import { TRENDS_RANGES } from '@/trends/ranges';
import { series } from '../series';

describe('mock series', () => {
  it('is deterministic for the same seed', () => {
    expect(series(10, 50, 10, 0, 3)).toEqual(series(10, 50, 10, 0, 3));
  });

  it('returns the requested length', () => {
    expect(series(30, 0, 1, 0, 1)).toHaveLength(30);
  });
});

describe('trends mock', () => {
  it('offers the four ranges in order', () => {
    expect(TRENDS_RANGES.map((r) => r.label)).toEqual(['7D', '30D', '90D', '6M']);
  });

  it('builds one point per day in the range', () => {
    const s = trendsSeries(7);
    expect(s.vo2).toHaveLength(7);
    expect(s.acute).toHaveLength(7);
    expect(s.chronic).toHaveLength(7);
  });
});
