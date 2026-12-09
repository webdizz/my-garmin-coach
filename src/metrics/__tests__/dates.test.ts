import { addDays, daysBetween, lastDays } from '../dates';

// Synthetic calendar days only.

describe('dates', () => {
  it('crosses month and year boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
  });

  it('is not shifted by DST changes (UTC arithmetic)', () => {
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29');
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2);
  });

  it('returns the window ending at the given day, oldest first', () => {
    expect(lastDays('2026-01-02', 3)).toEqual(['2025-12-31', '2026-01-01', '2026-01-02']);
  });

  it('rejects invalid calendar days', () => {
    expect(() => addDays('2026-02-30', 1)).toThrow(RangeError);
    expect(() => addDays('26-02-01', 1)).toThrow(RangeError);
  });

  it('rejects days with extra text around the YYYY-MM-DD shape', () => {
    expect(() => addDays('x2026-02-01', 1)).toThrow(/Invalid day: x2026-02-01/);
    expect(() => addDays('2026-02-01x', 1)).toThrow(/Invalid day: 2026-02-01x/);
  });

  it('rejects days that roll over a month or year boundary', () => {
    expect(() => addDays('2026-02-30', 1)).toThrow(/Invalid day: 2026-02-30/);
    expect(() => addDays('2026-04-31', 1)).toThrow(RangeError);
    expect(() => addDays('2025-02-29', 1)).toThrow(RangeError);
  });

  it('rejects a year that Date.UTC would move (years 0-99 map to 1900+)', () => {
    expect(() => addDays('0050-01-01', 1)).toThrow(/Invalid day: 0050-01-01/);
    expect(() => daysBetween('0050-01-01', '2026-01-01')).toThrow(RangeError);
  });

  it('rejects an invalid day on either side of daysBetween and as the end of lastDays', () => {
    expect(() => daysBetween('2026-02-30', '2026-03-01')).toThrow(/Invalid day: 2026-02-30/);
    expect(() => daysBetween('2026-03-01', '2026-02-30')).toThrow(/Invalid day: 2026-02-30/);
    expect(() => lastDays('2026-02-30', 2)).toThrow(/Invalid day: 2026-02-30/);
  });

  it('a window of zero days is empty', () => {
    expect(lastDays('2026-01-02', 0)).toEqual([]);
  });
});
