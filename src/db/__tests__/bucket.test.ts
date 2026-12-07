import { bucketSeries } from '@/db/repos/bucket';

describe('bucketSeries', () => {
  it('sums known values and returns null for an all-null bucket, never 0', () => {
    const out = bucketSeries(
      '2030-03-04',
      '2030-03-10',
      'week',
      [
        { date: '2030-03-04', value: 10 },
        { date: '2030-03-05', value: null },
      ],
      'sum'
    );
    expect(out).toEqual([{ date: '2030-03-04', value: 10 }]);
  });

  it('drops rows with a null date', () => {
    const out = bucketSeries(
      '2030-03-04',
      '2030-03-10',
      'week',
      [
        { date: null, value: 100 },
        { date: '2030-03-04', value: 1 },
      ],
      'sum'
    );
    expect(out).toEqual([{ date: '2030-03-04', value: 1 }]);
  });

  it('ignores rows outside the from/to range', () => {
    const out = bucketSeries(
      '2030-03-04',
      '2030-03-10',
      'week',
      [
        { date: '2030-02-28', value: 50 },
        { date: '2030-03-11', value: 60 },
      ],
      'sum'
    );
    expect(out).toEqual([{ date: '2030-03-04', value: null }]);
  });

  it('keys a mid-week first bucket to mondayOf(from) and counts only in-range rows', () => {
    const out = bucketSeries(
      '2030-03-06',
      '2030-03-12',
      'week',
      [
        { date: '2030-03-04', value: 99 },
        { date: '2030-03-06', value: 7 },
        { date: '2030-03-10', value: 3 },
      ],
      'sum'
    );
    expect(out).toEqual([
      { date: '2030-03-04', value: 10 },
      { date: '2030-03-11', value: null },
    ]);
  });

  it('emits a null for an empty week between two filled weeks', () => {
    const out = bucketSeries(
      '2030-03-04',
      '2030-03-25',
      'week',
      [
        { date: '2030-03-04', value: 1 },
        { date: '2030-03-25', value: 2 },
      ],
      'sum'
    );
    expect(out).toEqual([
      { date: '2030-03-04', value: 1 },
      { date: '2030-03-11', value: null },
      { date: '2030-03-18', value: null },
      { date: '2030-03-25', value: 2 },
    ]);
  });

  it('mean averages only non-null values', () => {
    const out = bucketSeries(
      '2030-03-04',
      '2030-03-10',
      'week',
      [
        { date: '2030-03-04', value: 2 },
        { date: '2030-03-05', value: null },
        { date: '2030-03-06', value: 4 },
      ],
      'mean'
    );
    expect(out).toEqual([{ date: '2030-03-04', value: 3 }]);
  });

  it('last returns the non-null value with the latest date', () => {
    const out = bucketSeries(
      '2030-03-04',
      '2030-03-10',
      'week',
      [
        { date: '2030-03-06', value: 5 },
        { date: '2030-03-04', value: 9 },
        { date: '2030-03-05', value: null },
      ],
      'last'
    );
    expect(out).toEqual([{ date: '2030-03-04', value: 5 }]);
  });

  it('day grain emits one point per calendar day with null gaps', () => {
    const out = bucketSeries(
      '2030-03-01',
      '2030-03-03',
      'day',
      [{ date: '2030-03-02', value: 4 }],
      'last'
    );
    expect(out).toEqual([
      { date: '2030-03-01', value: null },
      { date: '2030-03-02', value: 4 },
      { date: '2030-03-03', value: null },
    ]);
  });
});
