import { TRENDS_RANGES, grainFor } from '../ranges';

describe('trend ranges grain', () => {
  it('maps 7 and 30 days to day grain and 90 and 365 to week grain', () => {
    expect([7, 30, 90, 365].map(grainFor)).toEqual(['day', 'day', 'week', 'week']);
    expect(TRENDS_RANGES.map((r) => [r.days, r.grain])).toEqual([
      [7, 'day'],
      [30, 'day'],
      [90, 'week'],
      [365, 'week'],
    ]);
  });
});
