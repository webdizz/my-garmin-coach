import { hardSharePercent, PLAN, TRENDS_RANGES, trendsSeries } from '../screens';
import { series } from '../series';

describe('mock series', () => {
  it('is deterministic for the same seed', () => {
    expect(series(10, 50, 10, 0, 3)).toEqual(series(10, 50, 10, 0, 3));
  });

  it('returns the requested length', () => {
    expect(series(30, 0, 1, 0, 1)).toHaveLength(30);
  });
});

describe('plan mock', () => {
  it('has seven days, Monday first', () => {
    expect(PLAN.week).toHaveLength(7);
    expect(PLAN.week[0]?.weekday).toBe('Mon');
    expect(PLAN.week[6]?.weekday).toBe('Sun');
  });

  it('computes the hard share from minutes', () => {
    // 55 hard of 270 planned minutes (45+55+45+30+95): 20%.
    expect(hardSharePercent(PLAN.week)).toBe(20);
  });

  it('returns 0 for a week with no planned minutes', () => {
    expect(hardSharePercent([])).toBe(0);
  });
});

describe('trends mock', () => {
  it('offers the four ranges in order', () => {
    expect(TRENDS_RANGES.map((r) => r.label)).toEqual(['7D', '30D', '90D', '1Y']);
  });

  it('builds one point per day in the range', () => {
    const s = trendsSeries(7);
    expect(s.hrv).toHaveLength(7);
    expect(s.acute).toHaveLength(7);
    expect(s.chronic).toHaveLength(7);
  });
});
