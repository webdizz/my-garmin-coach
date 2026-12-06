import type { Db } from '@/db/client';
import { createTestDb } from '@/db/testing';
import { dailyMetricRepo } from '@/db/repos/daily-metrics';
import { loadHrvSeries } from '../load-hrv';

jest.mock('server-only', () => ({}));

const dbRef: { db?: Db } = {};
const failRange = { on: false };
const failOpen = { on: false };
jest.mock('@/db', () => ({
  getDb: () => (failOpen.on ? Promise.reject(new Error('open failed')) : Promise.resolve(dbRef.db)),
}));
jest.mock('@/db/repos/daily-metrics', () => {
  const actual = jest.requireActual<typeof import('@/db/repos/daily-metrics')>(
    '@/db/repos/daily-metrics'
  );
  return {
    ...actual,
    dailyMetricRepo: (db: Db) => {
      const repo = actual.dailyMetricRepo(db);
      return {
        ...repo,
        range: (from: string, to: string) =>
          failRange.on ? Promise.reject(new Error('row 2026-12-01 hrv 51')) : repo.range(from, to),
      };
    },
  };
});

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
});
