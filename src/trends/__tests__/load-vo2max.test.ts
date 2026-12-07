import type { Db } from '@/db/client';
import { createTestDb } from '@/db/testing';
import { vo2maxRepo } from '@/db/repos/daily-metrics';
import { loadVo2maxSeries } from '../load-vo2max';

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

describe('loadVo2maxSeries', () => {
  it('returns one series per sport', async () => {
    const repo = vo2maxRepo(dbRef.db as Db);
    await repo.upsert('2026-12-20', { vo2Max: 50, sport: 'running' });
    await repo.upsert('2026-12-21', { vo2Max: 40, sport: 'cycling' });
    const result = await loadVo2maxSeries(30, new Date(2026, 11, 30, 12));
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(Object.keys(result.bySport).sort()).toEqual(['cycling', 'running']);
    expect(result.bySport.running).toHaveLength(30);
    expect(result.bySport.running.find((p) => p.date === '2026-12-20')?.value).toBe(50);
  });

  it('returns the error name only when the read fails', async () => {
    failOpen.on = true;
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = await loadVo2maxSeries(30, new Date(2026, 11, 30, 12));
    expect(result).toEqual({ status: 'error', errorName: 'Error' });
    expect(JSON.stringify(spy.mock.calls)).not.toContain('open failed');
  });
});
