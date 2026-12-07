import type { Point } from '@/db/repos/bucket';
import { BAND_DAYS, BAND_MIN_READINGS, bandAt } from '../hrv-band';

function day(n: number): string {
  return `2030-01-${String(n).padStart(2, '0')}`;
}

function rep(value: number | null, n: number): Array<number | null> {
  return Array.from({ length: n }, () => value);
}

function series(values: Array<number | null>, startDay = 1): Point[] {
  return values.map((value, i) => ({ date: day(startDay + i), value }));
}

describe('bandAt', () => {
  it('exposes the window constants', () => {
    expect(BAND_DAYS).toBe(28);
    expect(BAND_MIN_READINGS).toBe(14);
  });

  it('returns the mean +/- sample sd band for 14 readings', () => {
    // 14 values: 40 x7 and 60 x7. mean = 50.
    // sum of squares = 14 * 100 = 1400; sample variance = 1400 / 13; sd = sqrt(107.6923) = 10.37749
    const values = [...rep(40, 7), ...rep(60, 7)];
    const band = bandAt(series(values), day(14));
    const sd = Math.sqrt(1400 / 13);
    expect(band).not.toBeNull();
    expect(band?.n).toBe(14);
    expect(band?.low).toBeCloseTo(50 - sd, 10);
    expect(band?.high).toBeCloseTo(50 + sd, 10);
  });

  it('returns null with 13 non-null readings', () => {
    const values = [...rep(50, 13), null];
    expect(bandAt(series(values), day(14))).toBeNull();
  });

  it('ignores values after endDay', () => {
    // 13 readings up to day 13, then a 14th on day 14 that lies after endDay=13.
    const values = [...rep(50, 14)];
    expect(bandAt(series(values), day(13))).toBeNull();
  });

  it('ignores values before the 28-day window', () => {
    // window ending 2030-02-01 starts 2030-01-05; 14 readings on Jan 1..14 -> only Jan 5..14 = 10 in window
    expect(bandAt(series(rep(50, 14)), '2030-02-01')).toBeNull();
  });
});
