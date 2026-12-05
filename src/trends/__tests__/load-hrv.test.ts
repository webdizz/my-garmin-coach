import type { Db } from '@/db/client';
import { createTestDb } from '@/db/testing';
import { dailyMetricRepo } from '@/db/repos/daily-metrics';
import { loadHrvSeries } from '../load-hrv';

jest.mock('server-only', () => ({}));

const dbRef: { db?: Db } = {};
const failRange = { on: false };
jest.mock('@/db', () => ({ getDb: () => Promise.resolve(dbRef.db) }));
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
