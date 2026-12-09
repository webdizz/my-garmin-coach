import { assertMonday, assertNonNegative, DayInputError, parseDay } from '@/db/repos/day';
import { bucketSeries } from '@/db/repos/bucket';

// Synthetic data only. Dates are in 2030.

describe('parseDay messages and format', () => {
  it('names the default field in the format error', () => {
    expect(() => parseDay('03/04/2030')).toThrow(new DayInputError('date must be YYYY-MM-DD'));
  });

  it('names a caller-supplied field in the format error', () => {
    expect(() => parseDay('nope', 'from')).toThrow('from must be YYYY-MM-DD');
  });

  it('rejects junk before or after an otherwise valid day', () => {
    expect(() => parseDay('2030-03-04x')).toThrow('date must be YYYY-MM-DD');
    expect(() => parseDay('x2030-03-04')).toThrow('date must be YYYY-MM-DD');
    expect(() => parseDay(' 2030-03-04')).toThrow('date must be YYYY-MM-DD');
  });

  it('names the field when the day does not exist', () => {
    expect(() => parseDay('2030-02-30', 'to')).toThrow('to is not a real date');
  });

  it('returns a valid day unchanged', () => {
    expect(parseDay('2030-03-04')).toBe('2030-03-04');
  });
});

describe('assertMonday', () => {
  it('accepts a Monday and returns it', () => {
    expect(assertMonday('2030-03-04')).toBe('2030-03-04');
  });

  it('names the default field when the day is not a Monday', () => {
    expect(() => assertMonday('2030-03-05')).toThrow('weekStart must be a Monday');
  });

  it('names a caller-supplied field when the day is not a Monday', () => {
    expect(() => assertMonday('2030-03-05', 'anchor')).toThrow('anchor must be a Monday');
  });

  it('passes a format error through with the field name', () => {
    expect(() => assertMonday('bad', 'anchor')).toThrow('anchor must be YYYY-MM-DD');
  });
});

describe('assertNonNegative', () => {
  it('allows zero, null and undefined, but names a negative field', () => {
    expect(() => {
      assertNonNegative({ a: 0, b: null, c: undefined });
    }).not.toThrow();
    expect(() => {
      assertNonNegative({ steps: -1 });
    }).toThrow(new DayInputError('steps must be a non-negative number'));
  });

  it('rejects NaN and Infinity, not just negatives', () => {
    expect(() => {
      assertNonNegative({ hr: Number.NaN });
    }).toThrow('hr must be a non-negative number');
    expect(() => {
      assertNonNegative({ hr: Number.POSITIVE_INFINITY });
    }).toThrow('hr must be a non-negative number');
  });

  it('rejects a non-number value', () => {
    expect(() => {
      assertNonNegative({ hr: '60' });
    }).toThrow('hr must be a non-negative number');
  });
});

describe('bucketSeries edge rules', () => {
  it('names the from and to fields when the range is invalid', () => {
    expect(() => bucketSeries('bad', '2030-03-10', 'day', [], 'sum')).toThrow(
      'from must be YYYY-MM-DD'
    );
    expect(() => bucketSeries('2030-03-04', 'bad', 'day', [], 'sum')).toThrow(
      'to must be YYYY-MM-DD'
    );
  });

  it('drops rows dated after `to` even when they fall in the same Monday week', () => {
    const out = bucketSeries(
      '2030-03-04',
      '2030-03-06',
      'week',
      [
        { date: '2030-03-05', value: 2 },
        { date: '2030-03-07', value: 100 },
      ],
      'sum'
    );
    expect(out).toEqual([{ date: '2030-03-04', value: 2 }]);
  });

  it('last takes the latest date even when that row arrives last', () => {
    const out = bucketSeries(
      '2030-03-04',
      '2030-03-10',
      'week',
      [
        { date: '2030-03-04', value: 9 },
        { date: '2030-03-06', value: 5 },
      ],
      'last'
    );
    expect(out).toEqual([{ date: '2030-03-04', value: 5 }]);
  });

  it('on a tie for the latest date, keeps the first row seen', () => {
    const out = bucketSeries(
      '2030-03-04',
      '2030-03-04',
      'day',
      [
        { date: '2030-03-04', value: 1 },
        { date: '2030-03-04', value: 9 },
      ],
      'last'
    );
    expect(out).toEqual([{ date: '2030-03-04', value: 1 }]);
  });
});
