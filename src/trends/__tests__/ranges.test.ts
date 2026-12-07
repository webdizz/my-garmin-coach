import { TRENDS_RANGES, grainFor, pickRange } from '../ranges';

describe('trend ranges grain', () => {
  it('maps 7 and 30 days to day grain and 90 and 180 days to week grain', () => {
    expect([7, 30, 90, 180].map(grainFor)).toEqual(['day', 'day', 'week', 'week']);
    expect(TRENDS_RANGES.map((r) => [r.days, r.grain])).toEqual([
      [7, 'day'],
      [30, 'day'],
      [90, 'week'],
      [180, 'week'],
    ]);
  });
});

describe('trend ranges contract', () => {
  it('offers 7D, 30D, 90D and 180D (labelled 6M) in order', () => {
    expect(TRENDS_RANGES.map((r) => [r.key, r.label, r.days, r.grain])).toEqual([
      ['7D', '7D', 7, 'day'],
      ['30D', '30D', 30, 'day'],
      ['90D', '90D', 90, 'week'],
      ['180D', '6M', 180, 'week'],
    ]);
  });

  it('picks the entry for a key case-insensitively', () => {
    expect(pickRange('180d').key).toBe('180D');
    expect(pickRange('7D').key).toBe('7D');
  });

  it('falls back to the 30D entry for 1Y, unknown or missing values', () => {
    expect(pickRange('1Y').key).toBe('30D');
    expect(pickRange('bogus').key).toBe('30D');
    expect(pickRange(undefined).key).toBe('30D');
  });
});
