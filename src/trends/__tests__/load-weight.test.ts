import type { Db } from '@/db/client';
import { createTestDb } from '@/db/testing';
import { dailyMetricRepo } from '@/db/repos/daily-metrics';
import { loadWeightSeries } from '../load-weight';

jest.mock('server-only', () => ({}));

const dbRef: { db?: Db } = {};
const failOpen = { on: false };
jest.mock('@/db', () => ({
  getDb: () => (failOpen.on ? Promise.reject(new Error('open failed')) : Promise.resolve(dbRef.db)),
}));

beforeEach(async () => {
  dbRef.db = await createTestDb();
  failOpen.on = false;
});

describe('loadWeightSeries', () => {
  it('converts stored grams to kg and counts days with a reading', async () => {
    await dailyMetricRepo(dbRef.db as Db).upsert('2026-12-20', { morningWeightG: 81200 });
    const result = await loadWeightSeries(30, new Date(2026, 11, 30, 12));
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.points).toHaveLength(30);
    expect(result.points.find((p) => p.date === '2026-12-20')?.value).toBeCloseTo(81.2);
    expect(result.coverage).toEqual({ withReadings: 1, days: 30 });
  });

  it('returns the error name only when the read fails', async () => {
    failOpen.on = true;
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = await loadWeightSeries(30, new Date(2026, 11, 30, 12));
    expect(result).toEqual({ status: 'error', errorName: 'Error' });
    expect(JSON.stringify(spy.mock.calls)).not.toContain('open failed');
  });
});
