import { TRENDS_RANGES } from '@/trends/ranges';

describe('trends mock', () => {
  it('offers the four ranges in order', () => {
    expect(TRENDS_RANGES.map((r) => r.label)).toEqual(['7D', '30D', '90D', '6M']);
  });
});
