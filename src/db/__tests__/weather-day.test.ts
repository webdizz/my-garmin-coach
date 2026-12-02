/** @jest-environment node */
import { createTestDb } from '../testing';
import { weatherDayRepo } from '../repos/weather-day';

const day = (date: string, fetchedAt: Date, precipMm = 0) => ({
  date,
  tempMinC: 4,
  tempMaxC: 14,
  precipMm,
  precipProbPct: 20,
  windMaxKph: 18,
  fetchedAt,
});

describe('weatherDayRepo', () => {
  it('upsert replaces the same day and range returns days in order', async () => {
    const repo = weatherDayRepo(await createTestDb());
    const t1 = new Date('2030-03-10T08:00:00Z');
    await repo.upsert([day('2030-03-11', t1), day('2030-03-10', t1)]);
    await repo.upsert([day('2030-03-10', new Date('2030-03-10T17:00:00Z'), 6)]);
    const rows = await repo.range('2030-03-10', '2030-03-11');
    expect(rows.map((r) => r.date)).toEqual(['2030-03-10', '2030-03-11']);
    expect(rows[0].precipMm).toBe(6);
  });

  it('range excludes days outside the window', async () => {
    const repo = weatherDayRepo(await createTestDb());
    await repo.upsert([day('2030-03-09', new Date()), day('2030-03-12', new Date())]);
    expect(await repo.range('2030-03-10', '2030-03-11')).toEqual([]);
  });

  it('latestFetchedAt is undefined when empty, else the newest fetch', async () => {
    const repo = weatherDayRepo(await createTestDb());
    expect(await repo.latestFetchedAt()).toBeUndefined();
    await repo.upsert([
      day('2030-03-10', new Date('2030-03-10T08:00:00Z')),
      day('2030-03-11', new Date('2030-03-10T17:00:00Z')),
    ]);
    expect((await repo.latestFetchedAt())?.toISOString()).toBe('2030-03-10T17:00:00.000Z');
  });

  it('rejects an invalid day key', async () => {
    const repo = weatherDayRepo(await createTestDb());
    await expect(repo.upsert([day('2030-02-30', new Date())])).rejects.toThrow();
  });
});
