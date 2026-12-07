import type { Db } from '@/db/client';
import type { Point } from '@/db/repos/bucket';
import { dailyMetricRepo } from '@/db/repos/daily-metrics';
import { addDays, mondayOf } from '@/db/repos/day';
import { createTestDb } from '@/db/testing';
import { bandAt } from '../hrv-band';
import { loadHrvSeries } from '../load-hrv';
import { windowFor } from '../window';

jest.mock('server-only', () => ({}));

const dbRef: { db?: Db } = {};
jest.mock('@/db', () => ({ getDb: () => Promise.resolve(dbRef.db) }));

// Synthetic fixture: every day 2030-01-01..2030-03-31 (90 days) alternates 40 (even day index)
// and 42 (odd day index). Two days have no reading: 2030-01-20 and 2030-03-27.
const START = '2030-01-01';
const DAYS = 90;
const GAPS = new Set(['2030-01-20', '2030-03-27']);
const NOW = new Date(2030, 2, 31, 12); // Sunday 2030-03-31, local noon

const fixture = new Map<string, number | null>();
for (let i = 0; i < DAYS; i++) {
  const day = addDays(START, i);
  fixture.set(day, GAPS.has(day) ? null : 40 + (i % 2) * 2);
}

// A 28-day window with 14 readings of 40 and 14 of 42: mean 41, sample sd sqrt(28/27).
const FULL = { low: 39.98164984556537, high: 42.01835015443463, n: 28 };
// The same window with the 2030-03-27 gap (an odd index, a 42): 14 x 40 and 13 x 42, n = 27.
const GAP = { low: 39.94461280852833, high: 41.98131311739759, n: 27 };

/** Local-midnight epoch seconds of a YYYY-MM-DD day. */
function epoch(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).getTime() / 1000;
}

function dailyPoints(from: string, to: string): Point[] {
  const out: Point[] = [];
  for (let d = from; d <= to; d = addDays(d, 1))
    out.push({ date: d, value: fixture.get(d) ?? null });
  return out;
}

async function load(days: number) {
  const result = await loadHrvSeries(days, NOW);
  if (result.status !== 'ok') throw new Error('expected ok');
  return result.series;
}

beforeEach(async () => {
  dbRef.db = await createTestDb();
  const repo = dailyMetricRepo(dbRef.db);
  for (const [day, value] of fixture) {
    if (value !== null) await repo.upsert(day, { hrvLastNight: value });
  }
});

describe('HRV panel parity (daily ranges)', () => {
  it('7D: x, y and band equal the literal fixture values', async () => {
    const series = await load(7);
    expect(series.days.map((p) => epoch(p.date))).toEqual(
      [
        '2030-03-25',
        '2030-03-26',
        '2030-03-27',
        '2030-03-28',
        '2030-03-29',
        '2030-03-30',
        '2030-03-31',
      ].map(epoch)
    );
    expect(series.days.map((p) => p.value)).toEqual([42, 40, null, 40, 42, 40, 42]);
    const bands = series.days.map((p) => p.band);
    const expected = [FULL, FULL, GAP, GAP, GAP, GAP, GAP];
    expect(bands).toHaveLength(7);
    bands.forEach((b, i) => {
      expect(b?.n).toBe(expected[i].n);
      expect(b?.low).toBeCloseTo(expected[i].low, 9);
      expect(b?.high).toBeCloseTo(expected[i].high, 9);
    });
    expect(series.band?.n).toBe(27);
  });

  it('30D: x, y and band equal the literal fixture values', async () => {
    const series = await load(30);
    const dates = Array.from({ length: 30 }, (_, i) => addDays('2030-03-02', i));
    expect(series.days.map((p) => epoch(p.date))).toEqual(dates.map(epoch));
    // Mar 2 is day index 60 (even, 40); the pattern alternates 40/42 and skips Mar 27.
    const y = dates.map((_, i) => (i === 25 ? null : i % 2 === 0 ? 40 : 42));
    expect(series.days.map((p) => p.value)).toEqual(y);
    series.days.forEach((p, i) => {
      const expected = i < 25 ? FULL : GAP;
      expect(p.band?.n).toBe(expected.n);
      expect(p.band?.low).toBeCloseTo(expected.low, 9);
      expect(p.band?.high).toBeCloseTo(expected.high, 9);
    });
  });
});

describe('HRV panel parity (weekly ranges)', () => {
  it.each([90, 365])(
    '%i days: each point is its Monday-week mean with the band at its last in-range day',
    async (days) => {
      const series = await load(days);
      const { from, to } = windowFor(NOW, days);
      const daily = dailyPoints(addDays(from, -27), to);

      const weeks: string[] = [];
      for (let w = mondayOf(from); w <= to; w = addDays(w, 7)) weeks.push(w);
      expect(series.days.map((p) => p.date)).toEqual(weeks);

      series.days.forEach((p) => {
        const values = daily
          .filter(
            (d) => d.date >= from && d.date <= to && mondayOf(d.date) === p.date && d.value !== null
          )
          .map((d) => d.value as number);
        const mean = values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;
        if (mean === null) expect(p.value).toBeNull();
        else expect(p.value).toBeCloseTo(mean, 9);

        const sunday = addDays(p.date, 6);
        expect(p.band).toEqual(bandAt(daily, sunday < to ? sunday : to));
      });
    }
  );
});
