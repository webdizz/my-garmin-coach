import type { Db } from '@/db/client';
import { createTestDb } from '@/db/testing';
import { dailyMetricRepo } from '@/db/repos/daily-metrics';
import { loadRestingHrSeries } from '../load-resting-hr';
import { addDays } from '../window';

jest.mock('server-only', () => ({}));

const dbRef: { db?: Db } = {};
const failOpen = { on: false };
const calls: { from: string; to: string; grain: string }[] = [];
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
        restingHr: (from: string, to: string, grain: 'day' | 'week') => {
          calls.push({ from, to, grain });
          return repo.restingHr(from, to, grain);
        },
      };
    },
  };
});

beforeEach(async () => {
  dbRef.db = await createTestDb();
  failOpen.on = false;
  calls.length = 0;
});

describe('loadRestingHrSeries', () => {
  it('reads the daily series 7 days before the window start', async () => {
    const result = await loadRestingHrSeries(30, new Date(2026, 11, 30, 12));
    expect(result.status).toBe('ok');
    const daily = calls.find((c) => c.grain === 'day' && c.from === '2026-11-24');
    expect(daily).toBeDefined();
    expect(calls.find((c) => c.from === '2026-12-01')?.grain).toBe('day');
  });

  it('gives the first point a band from the lookback days', async () => {
    const repo = dailyMetricRepo(dbRef.db as Db);
    for (let i = 0; i < 5; i++) await repo.upsert(addDays('2026-11-24', i), { restingHr: 50 + i });
    await repo.upsert('2026-12-01', { restingHr: 55 });
    const result = await loadRestingHrSeries(30, new Date(2026, 11, 30, 12));
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.points[0]).toEqual({
      date: '2026-12-01',
      value: 55,
      band: { low: 50, high: 54, n: 5 },
    });
    expect(result.coverage).toEqual({ withReadings: 1, days: 30 });
  });

  it('keeps gaps as null and bands week points at the week end', async () => {
    const repo = dailyMetricRepo(dbRef.db as Db);
    for (let i = 0; i < 4; i++) await repo.upsert(addDays('2026-12-14', i), { restingHr: 60 + i });
    const result = await loadRestingHrSeries(90, new Date(2026, 11, 30, 12));
    if (result.status !== 'ok') throw new Error('expected ok');
    const week = result.points.find((p) => p.date === '2026-12-14');
    expect(week?.band).toEqual({ low: 60, high: 63, n: 4 });
    expect(result.points.every((p) => p.value === null || typeof p.value === 'number')).toBe(true);
  });

  it('returns the error name only when the read fails', async () => {
    failOpen.on = true;
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = await loadRestingHrSeries(30, new Date(2026, 11, 30, 12));
    expect(result).toEqual({ status: 'error', errorName: 'Error' });
    expect(JSON.stringify(spy.mock.calls)).not.toContain('open failed');
  });
});
