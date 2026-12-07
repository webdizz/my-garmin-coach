import type { Db } from '@/db/client';
import { createTestDb } from '@/db/testing';
import { dailyMetricRepo } from '@/db/repos/daily-metrics';
import { seriesRepo } from '@/db/repos/series';
import { bandAt } from '../hrv-band';
import { loadHrvSeries } from '../load-hrv';
import { addDays } from '../window';

jest.mock('server-only', () => ({}));

const dbRef: { db?: Db } = {};
const failRange = { on: false };
const failOpen = { on: false };
jest.mock('@/db', () => ({
  getDb: () => (failOpen.on ? Promise.reject(new Error('open failed')) : Promise.resolve(dbRef.db)),
}));
jest.mock('@/db/repos/series', () => {
  const actual = jest.requireActual<typeof import('@/db/repos/series')>('@/db/repos/series');
  return {
    ...actual,
    seriesRepo: (db: Db) => {
      const repo = actual.seriesRepo(db);
      return {
        ...repo,
        hrv: (from: string, to: string, grain: 'day' | 'week') =>
          failRange.on
            ? Promise.reject(new Error('row 2026-12-01 hrv 51'))
            : repo.hrv(from, to, grain),
      };
    },
  };
});

/** Synthetic HRV: `count` days from 2030-01-01, value 40 + (i % 7), gap every 11th day. */
async function seed2030(count: number) {
  const repo = dailyMetricRepo(dbRef.db as Db);
  for (let i = 0; i < count; i++) {
    if (i % 11 === 10) continue;
    await repo.upsert(addDays('2030-01-01', i), { hrvLastNight: 40 + (i % 7) });
  }
}

beforeEach(async () => {
  dbRef.db = await createTestDb();
  failRange.on = false;
  failOpen.on = false;
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('loadHrvSeries', () => {
  it('returns status ok with the series when the read succeeds', async () => {
    await dailyMetricRepo(dbRef.db as Db).upsert('2026-12-05', { hrvLastNight: 52 });
    const result = await loadHrvSeries(30, new Date(2026, 11, 5, 12));
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.series.coverage).toEqual({ withReadings: 1, days: 30 });
  });

  it('returns status error when the database cannot open, so only the HRV card degrades', async () => {
    failOpen.on = true;
    const result = await loadHrvSeries(30, new Date(2026, 11, 5, 12));
    expect(result).toEqual({ status: 'error', errorName: 'Error' });
  });

  it('7D range: the band reads the 28-day lookback before the displayed window', async () => {
    const repo = dailyMetricRepo(dbRef.db as Db);
    for (let i = 0; i < 14; i++) {
      await repo.upsert(`2026-11-${String(8 + i).padStart(2, '0')}`, { hrvLastNight: 50 + i });
    }
    const result = await loadHrvSeries(7, new Date(2026, 11, 5, 12));
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.series.coverage.withReadings).toBe(0);
    expect(result.series.band?.n).toBe(14);
    expect(result.series.bandReadings).toBe(14);
  });

  it('returns status error with the error name when the read rejects', async () => {
    failRange.on = true;
    const result = await loadHrvSeries(30, new Date(2026, 11, 5, 12));
    expect(result).toEqual({ status: 'error', errorName: 'Error' });
  });

  it('logs the error name only, never the message or any row value', async () => {
    failRange.on = true;
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await loadHrvSeries(30, new Date(2026, 11, 5, 12));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]).toEqual(['HRV read failed:', 'Error']);
    expect(JSON.stringify(spy.mock.calls)).not.toMatch(/2026-12-01|hrv 51/);
  });

  it('7D and 30D: daily entries, each band equals bandAt on the daily read', async () => {
    await seed2030(120);
    const now = new Date(2030, 3, 20, 12); // 2030-04-20
    for (const days of [7, 30]) {
      const result = await loadHrvSeries(days, now);
      if (result.status !== 'ok') throw new Error('expected ok');
      const to = '2030-04-20';
      const from = addDays(to, -(days - 1));
      const daily = await seriesRepo(dbRef.db as Db).hrv(addDays(from, -27), to, 'day');
      expect(result.series.days).toHaveLength(days);
      expect(result.series.days[0].date).toBe(from);
      for (const d of result.series.days) {
        const expected = daily.find((p) => p.date === d.date);
        expect(d.value).toBe(expected?.value);
        expect(d.band).toEqual(bandAt(daily, d.date));
      }
      expect(result.series.days.some((d) => d.band !== null)).toBe(true);
    }
  });

  it('90D: Monday-keyed weekly means with a null week when it has no HRV', async () => {
    const repo = dailyMetricRepo(dbRef.db as Db);
    // Week of Mon 2030-04-01: 50 and 60. Week of 2030-04-08: nothing. Week of 2030-04-15: 70.
    await repo.upsert('2030-04-02', { hrvLastNight: 50 });
    await repo.upsert('2030-04-04', { hrvLastNight: 60 });
    await repo.upsert('2030-04-16', { hrvLastNight: 70 });
    const result = await loadHrvSeries(90, new Date(2030, 3, 20, 12));
    if (result.status !== 'ok') throw new Error('expected ok');
    const byDate = new Map(result.series.days.map((d) => [d.date, d.value]));
    expect(byDate.get('2030-04-01')).toBe(55);
    expect(byDate.get('2030-04-08')).toBeNull();
    expect(byDate.get('2030-04-15')).toBe(70);
    expect(result.series.days.every((d) => new Date(`${d.date}T00:00:00Z`).getUTCDay() === 1)).toBe(
      true
    );
  });

  it('90D: a week point band ends on its Sunday, the last one on today', async () => {
    await seed2030(120);
    const result = await loadHrvSeries(90, new Date(2030, 3, 20, 12)); // Saturday 2030-04-20
    if (result.status !== 'ok') throw new Error('expected ok');
    const daily = await seriesRepo(dbRef.db as Db).hrv('2029-12-01', '2030-04-20', 'day');
    const byDate = new Map(result.series.days.map((d) => [d.date, d]));
    expect(byDate.get('2030-04-08')?.band).toEqual(bandAt(daily, '2030-04-14'));
    expect(byDate.get('2030-04-15')?.band).toEqual(bandAt(daily, '2030-04-20'));
  });

  it('1Y: weekly buckets are null after the data tail', async () => {
    await seed2030(330);
    const result = await loadHrvSeries(365, new Date(2030, 11, 31, 12));
    if (result.status !== 'ok') throw new Error('expected ok');
    const byDate = new Map(result.series.days.map((d) => [d.date, d.value]));
    expect(byDate.get('2030-11-25')).not.toBeNull();
    expect(byDate.get('2030-12-02')).toBeNull();
    expect(result.series.latest?.date).toBe('2030-11-25');
    expect(result.series.coverage.days).toBe(365);
  });
});
