import { toUplotColumns } from '@/trends/uplot-series';

describe('toUplotColumns', () => {
  it('returns equal-length ascending x and null-preserving y', () => {
    const [x, y] = toUplotColumns([
      { date: '2030-03-10', value: 50 },
      { date: '2030-03-11', value: null },
      { date: '2030-03-12', value: 0 },
    ]);
    expect(x).toHaveLength(3);
    expect(y).toHaveLength(3);
    expect(y).toEqual([50, null, 0]);
    expect(x[0]).toBeLessThan(x[1]);
    expect(x[1]).toBeLessThan(x[2]);
  });

  it('uses local midnight epoch seconds for each date', () => {
    const [x] = toUplotColumns([{ date: '2030-03-10', value: 1 }]);
    expect(x[0]).toBe(new Date(2030, 2, 10).getTime() / 1000);
  });

  it('returns empty columns for no points', () => {
    expect(toUplotColumns([])).toEqual([[], []]);
  });
});
